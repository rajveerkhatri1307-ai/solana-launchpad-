// Tools robot (started in instrumentation.js): uses every tool on the Tools page all day, the way a visitor would,
// so a broken one is seen before a visitor meets it.
//   - Each tool's own code (tools/*Engine.js) runs on this server with real, fresh examples: a big coin, a coin a
//     few hours old, a coin on its launch curve, a pool, a real trader's wallet, a recent transaction. The answer is
//     checked, and a short proof of it is kept ("BONK: 100 out of 100").
//   - Tools that write to Solana (burn, airdrop, revoke, send…) are taken up to the point where a wallet would be
//     asked to sign: Solana's own test run of the finished transaction must pass. The stand-in wallet has no key,
//     so nothing is ever signed or sent.
//   - Calculators work out examples whose answers are known (tools/calc.js).
//   - A failure is tried again after 90 seconds with new examples; twice in a row = the tool is marked as being
//     repaired on the page and reported on /admin.
//   - It also keeps the page alive: fresh examples for the "Try it with" buttons and the most used tools first.
// No wallet address, key or visitor is ever part of a result. Status: /api/tools-bot, card on /admin.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PublicKey, Keypair } from "@solana/web3.js";
import { withRpc } from "./solanaRpc";
import { registerRobot, beat, easeLevel } from "./robots";
import { checkCoins } from "./coinSafety";
import { topTraders } from "./toolData";
import { isGenuine } from "../coinQuality";
import { TREASURY_ADDRESS } from "../treasury";
import { TOOLS, TOOL, STARTERS } from "../tools/catalog";
import { CALC_CHECKS } from "../tools/calc";
import { siteJson } from "../tools/siteJson";
import * as sol from "../tools/solanaTools";
import * as adv from "../tools/advancedEngine";
import * as pro from "../tools/proEngine";
import * as more from "../tools/moreEngine";
import * as nx from "../tools/nextEngine";
import { makeCurve, FEE_SHARE_EACH } from "../curveSim";
import { getSolUsd } from "./solUsd";
import { START_MCAP_USD, GRADUATION_MCAP_USD, TRADE_FEE_PCT as TRADE_FEE_PCT_SIM } from "../curveFacts";

const FILE = path.join(os.tmpdir(), "createcrypto-tools-v1.json");
const TICK = 15000;
const FIRST_GAP = 6000; // the first round after a start is quicker
const EX_MS = 25 * 60000;
const MIN = 60000;

const S = (globalThis.__prTools ||= {
  started: false,
  res: new Map(), // tool -> { s: "ok" | "slow" | "down" | "wait" | "local", at, ms, proof, err, bad, next }
  use: {}, // tool -> { c: opens (halved every week), t }
  seen: new Map(), // visitor + tool -> time, so one visitor counts once
  ex: null,
  exAt: 0,
  exBusy: null,
  busy: null, // the tool being tried now
  busyAt: 0,
  checks: 0,
  savedAt: 0,
});

const n0 = (x, d = 0) => Number(x).toLocaleString("en-US", { maximumFractionDigits: d });
const usd = (x) => (!(x > 0) ? "$0" : x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `$${(x / 1e3).toFixed(0)}K` : x >= 1 ? `$${n0(x, 2)}` : `$${Number(x).toPrecision(3)}`);
const pct = (x) => `${x >= 0 ? "+" : ""}${Number(x).toFixed(1)}%`;
const need = (ok, why) => {
  if (!ok) throw new Error(why);
};
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const hours = (t) => (Date.now() - t) / 3600000;

/* ---------- the stand-in wallet ---------- */

const STOP = "tools-robot: stop before signing";
// A real address without its key: the tool builds and test-runs its transaction, then asks for a signature
const standIn = (addr) => ({
  publicKey: new PublicKey(addr),
  signAllTransactions: async () => {
    throw new Error(STOP);
  },
});
/** Runs an action until the wallet would be asked to sign. "tested" = Solana's test run of it passed. */
async function trial(fn) {
  try {
    const r = await fn();
    return { tested: false, text: r?.text || "" };
  } catch (e) {
    if (e?.message === STOP) return { tested: true, text: "" };
    throw e;
  }
}
const TESTED = "Test run on Solana passed (nothing signed or sent)";

/* ---------- examples ---------- */

const isMint = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || "");
const onCurve = (a) => {
  try {
    return PublicKey.isOnCurve(new PublicKey(a).toBytes());
  } catch {
    return false;
  }
};
const STEADY = /^(w?sol|usd|.*usd.?$|usdt|usdc|.*sol|w?btc|cbbtc|w?eth)$/i; // stablecoins, staked and wrapped majors aren't "a coin to look at"

// Coins of the site's own lists, one row each
function listed() {
  const seen = new Map();
  for (const name of ["exact", "live", "jup"]) {
    for (const c of globalThis.__prFirst?.lists?.get(name)?.coins || []) {
      const a = c?.baseToken?.address;
      if (isMint(a) && !seen.has(a) && Number(c.priceUsd) > 0) seen.set(a, c);
    }
  }
  return [...seen.values()];
}
const bornOf = (c) => Number(c.createdAt || c.pairCreatedAt) || 0;
const volOf = (c) => Number(c.volume?.h24) || 0;
const ex = (c) => ({ mint: c.baseToken.address, sym: String(c.baseToken.symbol || "").slice(0, 14), pool: c.pairAddress || "" });

async function safeOnes(rows, n) {
  const list = rows.slice(0, 40);
  const v = await checkCoins(list.map((c) => ({ mint: c.baseToken.address, price: Number(c.priceUsd) }))).catch(() => ({}));
  return list.filter((c) => v[c.baseToken.address]?.ok).slice(0, n);
}

/** Coins whose mint or freeze authority is a normal wallet with a little SOL: what the creator tools work on. */
async function ownedCoins(con) {
  const seen = new Map();
  for (const u of ["toporganicscore/24h?limit=100", "toptraded/1h?limit=100"]) {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/${u}`, { cache: "no-store", signal: AbortSignal.timeout(9000) }).catch(() => null);
    for (const t of (r?.ok ? await r.json().catch(() => null) : null) || []) if (t?.id && (t.mintAuthority || t.freezeAuthority)) seen.set(t.id, t);
  }
  const auths = [...new Set([...seen.values()].flatMap((t) => [t.mintAuthority, t.freezeAuthority]))].filter((a) => a && onCurve(a)).slice(0, 100);
  if (!auths.length) return {};
  const infos = await con.getMultipleAccountsInfo(auths.map((a) => new PublicKey(a)));
  const wallet = new Set(auths.filter((_, i) => infos[i]?.owner?.toBase58() === "11111111111111111111111111111111" && infos[i].lamports > 6000000 && !infos[i].data?.length));
  const mk = (t, w) => ({ mint: t.id, sym: String(t.symbol || "").slice(0, 14), wallet: w });
  const all = [...seen.values()];
  const minter = all.find((t) => wallet.has(t.mintAuthority));
  const freezer = all.find((t) => wallet.has(t.freezeAuthority));
  return { minter: minter && mk(minter, minter.mintAuthority), freezer: freezer && mk(freezer, freezer.freezeAuthority) };
}

/** A coin whose name and logo aren't locked, and the wallet that may change them. */
async function openDetails(con, mints) {
  for (const mint of mints.filter(Boolean).slice(0, 14)) {
    const m = await sol.readMetadata(con, new PublicKey(mint)).catch(() => null);
    if (!m?.isMutable || !onCurve(m.updateAuthority)) continue;
    const a = await con.getAccountInfo(new PublicKey(m.updateAuthority)).catch(() => null);
    if (a?.lamports > 6000000 && a.owner.toBase58() === "11111111111111111111111111111111") return { mint, sym: m.symbol, wallet: m.updateAuthority };
  }
  return null;
}

/** A real trader's wallet holding this coin, with some SOL: the wallet tools are tried on it (its address is never shown). */
async function traderWallet(con, mint) {
  // its biggest holders, or (when Solana's server refuses that list) the wallets that traded it last
  const m = await sol.getMintMeta(con, mint);
  let owners = (await sol.topHolders(con, m).catch(() => [])).filter((h) => h.owner && !h.program).map((h) => h.owner);
  if (!owners.length) {
    const t = await topTraders(mint).catch(() => null);
    owners = [...new Set([...(t?.buyers || []), ...(t?.winners || [])].map((w) => w.wallet))].filter((a) => isMint(a) && onCurve(a));
  }
  if (!owners.length) return null;
  owners = owners.slice(0, 20);
  const infos = await con.getMultipleAccountsInfo(owners.map((a) => new PublicKey(a)));
  let best = null;
  for (let i = 0; i < owners.length; i++) {
    if (!(infos[i]?.lamports > 40000000)) continue;
    const w = await sol.walletHoldings(con, owners[i]).catch(() => null);
    if (!w || w.totalAccounts > 400 || !w.tokens.some((t) => t.mint === mint && Number(t.amount) >= 0.01)) continue;
    const one = { wallet: owners[i], mint, sol: w.sol, tokens: w.tokens.length, empty: w.emptyCount };
    if (!best || (!best.empty && one.empty)) best = one;
    if (best.empty) break;
  }
  return best;
}

async function findExamples() {
  const all = listed().filter((c) => isGenuine(c) || c.onCurve);
  const old = S.ex || {};
  const out = { ...old };
  // a coin people know: big, with real money in its pools
  const big = await safeOnes(all.filter((c) => Number(c.marketCap) > 3e7 && Number(c.liquidity?.usd) > 7e5 && !c.onCurve && c.priceChange?.h24 != null && !STEADY.test(c.baseToken.symbol)).sort((a, b) => volOf(b) - volOf(a)), 3);
  if (big[0]) out.coin = ex(big[0]);
  // young enough for its whole history to be read, old enough to have one
  // over $6K market cap: spam batches of coins nobody bought sit at the launch price (~$1.7K) with only the curve holding
  // them, which made the holder tools look broken ("Baby": 25 trades, the curve held 100%)
  const youngs = await safeOnes(all.filter((c) => bornOf(c) && hours(bornOf(c)) > 0.7 && hours(bornOf(c)) < 20 && volOf(c) > 3000 && Number(c.marketCap || 0) > 6000 && !STEADY.test(c.baseToken.symbol)).sort((a, b) => Number(a.marketCap || 0) - Number(b.marketCap || 0)), 24);
  const curves = await safeOnes(all.filter((c) => c.onCurve && c.baseToken.address.endsWith("pump")).sort((a, b) => volOf(b) - volOf(a)), 3);
  if (curves[0]) out.curve = ex(curves[0]);
  if (!out.coin) out.coin = { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", sym: "BONK", pool: "" };
  let found = false;
  let missing = false; // a part Solana's servers refused: asked again in 3 minutes, what was found serves until then
  await withRpc(
    async (con) => {
      for (const c of youngs.slice(0, 16)) {
        if (found) break; // kept from the server asked before this one
        const sigs = await con.getSignaturesForAddress(new PublicKey(c.baseToken.address), { limit: 1000 });
        if (sigs.length > 30 && sigs.length < 1000) {
          out.young = ex(c);
          found = true;
          break;
        }
      }
      const w = out.young ? await traderWallet(con, out.young.mint).catch(() => null) : null;
      out.trader = w || (out.curve ? await traderWallet(con, out.curve.mint).catch(() => null) : null) || old.trader || null;
      const own = await ownedCoins(con).catch(() => ({}));
      out.minter = own.minter || old.minter || null;
      out.freezer = own.freezer || old.freezer || null;
      out.details = (await openDetails(con, [out.minter?.mint, out.freezer?.mint, ...big.slice(1).map((c) => c.baseToken.address)]).catch(() => null)) || old.details || null;
      const last = (await con.getSignaturesForAddress(new PublicKey(out.coin.mint), { limit: 25 })).find((s) => !s.err);
      if (last) out.tx = last.signature;
    },
    { skip: ["publicnode"], budget: ["tools", 300] }
  ).catch(() => (missing = true));
  // an old example that no longer qualifies (a coin nobody holds, a dead one) is dropped, not kept for ever
  if (!found && out.young && !youngs.some((c) => c.baseToken.address === out.young.mint)) out.young = null;
  // the holder tools need a young coin people hold, not a short history: the smallest real one
  out.holders = youngs[0] ? ex(youngs[0]) : out.young || null;
  out.missing = missing || !out.trader || !out.young;
  // The "Try it with" buttons: a big coin and a lively new one
  const show = youngs.filter((c) => volOf(c) > 20000).sort((a, b) => volOf(b) - volOf(a))[0];
  out.show = { coin: out.coin && { mint: out.coin.mint, sym: out.coin.sym }, young: show ? { mint: show.baseToken.address, sym: String(show.baseToken.symbol).slice(0, 14) } : out.young && { mint: out.young.mint, sym: out.young.sym } };
  return out;
}
async function examples() {
  if (S.ex && Date.now() - S.exAt < EX_MS) return S.ex;
  S.exBusy ||= findExamples()
    .then((x) => {
      S.ex = x;
      S.exAt = x.missing ? Date.now() - EX_MS + 3 * MIN : Date.now();
    })
    .catch(() => {
      S.exAt = Date.now() - EX_MS + 3 * MIN; // asked again in 3 minutes; the old examples serve until then
    })
    .finally(() => (S.exBusy = null));
  await S.exBusy;
  if (!S.ex) throw new Error("no example coins yet");
  return S.ex;
}

/* ---------- how each tool is tried ---------- */

const rate = async () => {
  const j = await (await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store", signal: AbortSignal.timeout(8000) })).json();
  need(Number(j?.rates?.INR) > 0, "no rupee rate");
  return Number(j.rates.INR);
};
const has = (x, name) => {
  need(x, `no example ${name} right now`);
  return x;
};
const LOCAL = "Works on your own device: nothing leaves it.";

// The launch simulators (119-123) work out the curve real launches use at the live SOL price: the robot builds it the
// same way and checks it starts and graduates at the launch rules' market caps
const simCurve = async () => {
  const s = await getSolUsd();
  need(s > 0, "no SOL price");
  const c = makeCurve(s);
  need(c && Math.abs(c.startMcap / START_MCAP_USD - 1) < 0.03 && Math.abs(c.gradMcap / GRADUATION_MCAP_USD - 1) < 0.03, "the curve's market caps don't match the launch rules");
  return c;
};

// The full holder list is the one read a server may answer with an empty list or refuse: when every server
// fails, the robot's note says which server answered what (only the last server's error reached it before).
const HTS = {};
async function holderRead(c, fn, key) {
  const HT = (HTS[key] ||= { at: 0, l: [] });
  if (Date.now() - HT.at > 120000) HT.l = [];
  HT.at = Date.now();
  let host = "a server";
  try {
    host = new URL(c.rpcEndpoint).hostname.split(".").slice(-2).join(".");
  } catch {}
  try {
    const out = await fn();
    HT.l = [];
    return out;
  } catch (e) {
    HT.l.push(`${host}: ${String(e?.message || e).replace(/https?:\/\/\S+/g, "").slice(0, 70)}`);
    throw new Error(HT.l.slice(-3).join(" · "));
  }
}

// tool -> [minutes between tries, (Solana connection, examples) => proof in words]
const TRY = {
  119: [60, async () => {
    const c = await simCurve();
    return `Starts at ${usd(c.startMcap)}, graduates at ${usd(c.gradMcap)} after ${c.raise.toFixed(2)} SOL`;
  }],
  120: [60, async () => {
    const c = await simCurve();
    const b = c.buy(c.raise * 0.2, 0.5);
    need(b.tokens > 0 && b.after.mcap > b.before.mcap, "a buy moved nothing");
    return `0.5 SOL at 20% full gets ${Math.round(b.tokens).toLocaleString("en-US")} coins`;
  }],
  121: [60, async () => {
    const c = await simCurve();
    const x = c.poolSolFor(c.gradMcap * 4);
    need(Math.abs(x / c.poolSol - 2) < 1e-6, "the pool sums came out wrong");
    return `A ${usd(c.gradMcap * 4)} market cap needs the pool at ${x.toFixed(2)} SOL`;
  }],
  122: [60, async () => {
    const c = await simCurve();
    const day = 5000 * FEE_SHARE_EACH;
    need(day > 0 && day < 50, "the fee share came out wrong");
    return `$5,000 traded a day earns the creator ${usd(day)} a day (${(day / c.solUsd).toFixed(4)} SOL)`;
  }],
  123: [60, async () => {
    const c = await simCurve();
    const fee = TRADE_FEE_PCT_SIM / 100;
    const back = c.solUsd * (1 - fee) * 10 * (1 - fee);
    need(back > c.solUsd * 9 && back < c.solUsd * 10, "the fee sums came out wrong");
    return `1 SOL from a $5K to a $50K market cap comes back as ${usd(back)} after both fees`;
  }],
  // creator actions
  1: [150, async (c, e) => {
    const t = await trial(() => sol.revokeAuthority(c, standIn(e.minter?.wallet || TREASURY_ADDRESS), e.minter?.mint || e.coin.mint, "mint"));
    return t.tested ? `${TESTED}, on ${e.minter.sym}` : t.text;
  }],
  2: [150, async (c, e) => {
    const t = await trial(() => sol.revokeAuthority(c, standIn(e.freezer?.wallet || TREASURY_ADDRESS), e.freezer?.mint || e.coin.mint, "freeze"));
    return t.tested ? `${TESTED}, on ${e.freezer.sym}` : t.text;
  }],
  3: [150, async (c, e) => {
    const t = await trial(() => sol.lockMetadata(c, standIn(e.details?.wallet || TREASURY_ADDRESS), e.details?.mint || e.coin.mint));
    return t.tested ? `${TESTED}, on ${e.details.sym}` : t.text;
  }],
  4: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    need((await trial(() => sol.burnTokens(c, standIn(w.wallet), w.mint, "0.001"))).tested, "the burn wasn't test-run");
    return TESTED;
  }],
  5: [150, async (c, e) => {
    const m = has(e.minter, "coin with a mint authority");
    need((await trial(() => sol.mintMore(c, standIn(m.wallet), m.mint, "1"))).tested, "minting wasn't test-run");
    return `${TESTED}, on ${m.sym}`;
  }],
  6: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    need((await trial(() => sol.airdropTokens(c, standIn(w.wallet), w.mint, `${TREASURY_ADDRESS}, 0.001\n${w.wallet}, 0.001`))).tested, "the airdrop wasn't test-run");
    return `${TESTED}, 2 wallets`;
  }],
  7: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    need((await trial(() => sol.multiSendSol(c, standIn(w.wallet), `${TREASURY_ADDRESS}, 0.001\n${w.wallet}, 0.001`))).tested, "the send wasn't test-run");
    return `${TESTED}, 2 wallets`;
  }],
  8: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    const p = await sol.previewReclaim(c, new PublicKey(w.wallet));
    if (!p.count) return "Read a trader's wallet: no empty accounts to close";
    need((await trial(() => sol.reclaimRent(c, standIn(w.wallet)))).tested, "closing accounts wasn't test-run");
    return `A trader's wallet: ${p.count} empty accounts, ${n0(p.sol, 4)} SOL to get back. Test run passed`;
  }],
  28: [150, async (c, e) => {
    const d = has(e.details, "coin with open details");
    const meta = await sol.readMetadata(c, new PublicKey(d.mint));
    const owner = new PublicKey(d.wallet);
    const ix = adv.metadataUpdateIx(meta, owner, { name: meta.name, symbol: meta.symbol, uri: meta.uri });
    need((await trial(() => sol.sendAll(c, standIn(d.wallet), [sol.newTx(ix)]))).tested, "the change wasn't test-run");
    return `${TESTED}, on ${meta.symbol}`;
  }],
  29: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    const l = await adv.listDust(c, w.wallet);
    need(l.length, "no balances were read");
    need((await trial(() => adv.sweepDust(c, standIn(w.wallet), l.slice(0, 2)))).tested, "the sweep wasn't test-run");
    return `A trader's wallet: ${l.length} balances read and priced. Test run passed`;
  }],
  30: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    need((await trial(() => adv.wrapSol(c, standIn(w.wallet), "0.001"))).tested, "wrapping wasn't test-run");
    return TESTED;
  }],
  31: [120, async (c, e) => {
    const l = await adv.listApprovals(c, has(e.trader, "wallet").wallet);
    if (l.length) need((await trial(() => adv.revokeApprovals(c, standIn(e.trader.wallet)))).tested, "taking back permissions wasn't test-run");
    return `A trader's wallet: ${l.length ? `${l.length} permissions found, test run passed` : "read, no permission left open"}`;
  }],
  45: [150, async (c, e) => (need((await trial(() => pro.sendMemo(c, standIn(has(e.trader, "wallet").wallet), "Hello from CreateCrypto"))).tested, "the message wasn't test-run"), TESTED)],
  49: [120, async (c, e) => {
    const w = has(e.trader, "wallet");
    need((await trial(() => more.sendToken(c, standIn(w.wallet), w.mint, TREASURY_ADDRESS, "0.001"))).tested, "the send wasn't test-run");
    return TESTED;
  }],
  50: [120, async (c, e) => (need((await trial(() => more.sendSol(c, standIn(has(e.trader, "wallet").wallet), TREASURY_ADDRESS, "0.001", "thanks"))).tested, "the send wasn't test-run"), TESTED)],
  56: [150, async (c, e) => {
    const m = has(e.minter, "coin with a mint authority");
    need((await trial(() => more.transferMintAuthority(c, standIn(m.wallet), m.mint, TREASURY_ADDRESS, "mint"))).tested, "the hand-over wasn't test-run");
    return `${TESTED}, on ${m.sym}`;
  }],
  57: [150, async (c, e) => {
    const f = has(e.freezer, "coin with a freeze authority");
    const h = (await sol.topHolders(c, await sol.getMintMeta(c, f.mint))).find((x) => x.owner);
    has(h, "holder");
    need((await trial(() => more.freezeThaw(c, standIn(f.wallet), f.mint, h.owner, true))).tested, "freezing wasn't test-run");
    return `${TESTED}, on ${f.sym}`;
  }],
  // coins
  9: [90, async (c, e) => {
    const r = await sol.rugReport(c, e.coin.mint);
    need(r.market?.priceUsd > 0 && r.checks.length === 6, "the report is incomplete");
    return `${e.coin.sym}: ${r.score} out of 100, ${usd(r.market.liquidityUsd)} liquidity`;
  }],
  10: [90, async (c, e) => {
    const h = await sol.topHolders(c, await sol.getMintMeta(c, e.coin.mint));
    need(h.length >= 10 && h.some((x) => x.owner), "the holders weren't read");
    return `${e.coin.sym}: the 20 biggest accounts hold ${h.reduce((s, x) => s + x.pct, 0).toFixed(1)}%`;
  }],
  11: [180, async (c, e) => {
    const y = has(e.holders || e.young, "young coin");
    const r = await holderRead(c, async () => {
      const x = await sol.holderSnapshot(c, y.mint);
      need(x.rows.length > 1, `${x.rows.length} holder from ${x.accounts} accounts`);
      return x;
    }, 11);
    return `${y.sym}: ${n0(r.rows.length)} wallets listed`;
  }],
  12: [60, async (c, e) => {
    const m = await sol.marketInfo(e.coin.mint);
    need(m?.priceUsd > 0 && m.marketCap > 0, "no price");
    return `${e.coin.sym}: ${usd(m.priceUsd)}, market cap ${usd(m.marketCap)}`;
  }],
  33: [90, async (c, e) => {
    const p = await adv.allPools(e.coin.mint);
    need(p.length, "no pools");
    return `${e.coin.sym}: ${p.length} pools found`;
  }],
  34: [180, async (c, e) => {
    const y = has(e.young, "young coin");
    const d = await adv.devWallet(c, y.mint);
    need(d.creator && d.createdAt, "no creator found");
    return `${y.sym}: creator found, holds ${d.heldPct.toFixed(2)}%`;
  }],
  35: [90, async (c, e) => {
    const l = await adv.bulkCheck(c, [e.coin.mint, e.young?.mint, e.curve?.mint].filter(Boolean).join("\n"));
    need(l.length && l.every((x) => !x.error), "a coin couldn't be checked");
    return `${l.length} coins checked side by side`;
  }],
  39: [120, async (c, e) => {
    const l = await adv.launchChecklist(c, e.coin.mint);
    need(l.length === 8, "the checklist is incomplete");
    return `${e.coin.sym}: ${l.filter((x) => x.ok).length} of ${l.length} points in place`;
  }],
  40: [180, async (c, e) => {
    const y = has(e.holders || e.young, "young coin");
    const d = await holderRead(c, async () => {
      const x = await pro.holderDistribution(c, y.mint);
      need(x.holders > 0, `no wallets among ${x.programCount} holders`);
      return x;
    }, 40);
    return `${y.sym}: ${n0(d.holders)} wallets, the top 10 hold ${d.top10.toFixed(1)}%`;
  }],
  41: [180, async (c, e) => {
    const y = has(e.young, "young coin");
    const b = await pro.earlyBuyers(c, y.mint);
    need(b.buyers.length, "no first buyers found");
    return `${y.sym}: first ${b.buyers.length} buyers found, ${b.bundledCount} in the launch block`;
  }],
  44: [90, async (c, e) => {
    const m = await pro.metadataView(c, e.coin.mint);
    need(m.meta?.name || m.program === "Token-2022", "no details");
    return `${m.meta?.name || e.coin.sym}: ${m.program}, ${m.decimals} decimals`;
  }],
  82: [120, async (c, e) => {
    const b = await more.burnedSupply(c, e.coin.mint);
    need(b.supply > 0, "no supply");
    return `${e.coin.sym}: ${b.pct.toFixed(3)}% in the incinerator`;
  }],
  83: [60, async (c, e) => {
    const p = await more.curveProgress(c, has(e.curve, "coin on its curve").mint);
    need(p.pct >= 0 && p.totalSupply > 0, "the curve wasn't read");
    return `${e.curve.sym}: ${p.pct.toFixed(1)}% of the way to graduation`;
  }],
  81: [90, async (c, e) => {
    const { pairs } = await more.tokenPools(e.coin.mint);
    const t = Math.min(...pairs.map((p) => p.pairCreatedAt || Infinity));
    need(Number.isFinite(t), "no opening date");
    return `${e.coin.sym}: first pool opened ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  }],
  75: [120, async (c, e) => {
    const { pairs } = await more.tokenPools(e.coin.mint);
    const i = pairs.find((p) => p.info?.websites?.length || p.info?.socials?.length)?.info;
    return i ? `${e.coin.sym}: ${(i.websites || []).length + (i.socials || []).length} links found` : `${e.coin.sym}: read, no links listed`;
  }],
  // coin posts: the facts they are written from
  23: [120, (c, e) => coinFacts(c, e)],
  24: [120, (c, e) => coinFacts(c, e)],
  25: [120, (c, e) => coinFacts(c, e)],
  26: [120, (c, e) => coinFacts(c, e)],
  // wallets
  48: [90, async (c, e) => {
    const p = await more.portfolio(c, has(e.trader, "wallet").wallet, 0);
    need(p.rows.length, "no coins read");
    return `A trader's wallet: ${p.rows.length} coins worth ${usd(p.tokensValue)}`;
  }],
  13: [90, (c, e) => holdings(c, e)],
  65: [120, (c, e) => holdings(c, e)],
  42: [120, async (c, e) => {
    const r = await pro.multiBalance(c, `${TREASURY_ADDRESS}\n${has(e.trader, "wallet").wallet}`, e.trader.mint);
    need(r.rows.length === 2 && r.totalTokens > 0, "a balance is missing");
    return `2 wallets read: ${n0(r.totalSol, 3)} SOL together`;
  }],
  51: [90, async (c, e) => {
    const h = await more.txHistory(c, has(e.trader, "wallet").wallet);
    need(h.length, "no transactions");
    return `A trader's last ${h.length} transactions read`;
  }],
  63: [180, async (c, e) => {
    const f = await more.solFlow(c, has(e.trader, "wallet").wallet);
    need(f.rows.length, "no transactions");
    return `${f.rows.length} transactions read, ${f.net >= 0 ? "+" : ""}${n0(f.net, 3)} SOL in all`;
  }],
  64: [180, async (c, e) => {
    const r = await more.tokenTransfers(c, has(e.trader, "wallet").wallet);
    return `${r.length} coin moves found in a trader's last 25 transactions`;
  }],
  52: [180, async (c, e) => {
    const f = await more.feeSpend(c, has(e.trader, "wallet").wallet);
    need(f.checked > 0, "no transactions");
    return `${f.checked} transactions read: ${n0(f.feesSol, 6)} SOL of fees`;
  }],
  53: [180, async (c, e) => {
    const a = await more.walletAge(c, has(e.trader, "wallet").wallet);
    need(a.first, "no first transaction");
    return `A trader's wallet: ${a.complete ? "first used" : "older than"} ${new Date(a.first).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  }],
  54: [120, async (c, e) => {
    const b = await more.tokenBalance(c, has(e.trader, "wallet").wallet, e.trader.mint);
    need(b.amount > 0, "no balance");
    return `A holder's balance read: ${b.pctOfSupply.toFixed(3)}% of the supply`;
  }],
  55: [180, async (c) => {
    const l = await more.stakeAccounts(c, TREASURY_ADDRESS);
    return `Solana's stake program answered (${l.length} accounts for the test wallet)`;
  }],
  62: [150, async (c, e) => {
    const r = await more.compareWallets(c, has(e.trader, "wallet").wallet, TREASURY_ADDRESS);
    return `2 wallets compared: ${r.aTokens} and ${r.bTokens} coins, ${r.both.length} shared`;
  }],
  59: [240, async (c, e) => {
    const l = more.validateAddresses(`${TREASURY_ADDRESS}\n${TREASURY_ADDRESS}\nnot-an-address`);
    need(l[0].valid && l[0].kind === "wallet" && l[1].dup && !l[2].valid, "an address was judged wrongly");
    return "Found the repeated and the broken address in a test list";
  }],
  60: [240, () => signed()],
  61: [240, () => signed()],
  27: [240, async () => {
    const w = Keypair.generate().publicKey.toBase58(); // thrown away: only proves wallets can be made
    need(isMint(w), "no wallet was made");
    return "Makes valid wallets. Yours are made only in your browser";
  }],
  46: [240, async (c, e) => {
    const QR = (await import("qrcode")).default;
    const u = await QR.toDataURL(`solana:${TREASURY_ADDRESS}?amount=0.5`, { width: 200 });
    need(u.startsWith("data:image/png") && u.length > 500, "no picture");
    return "Drew a Solana Pay code for 0.5 SOL";
  }],
  // market
  77: [30, async () => {
    const m = await more.solMarket();
    need(m.price > 0, "no price");
    return `SOL ${usd(m.price)}, ${pct(m.change24)} today`;
  }],
  76: [60, async () => {
    const l = await more.bigCoinLookup("bitcoin");
    need(Number(l[0]?.current_price) > 0, "Bitcoin not found");
    return `Bitcoin: ${usd(Number(l[0].current_price))}`;
  }],
  66: [45, async () => {
    const l = await more.trendingTokens();
    need(l.length, "no boosted coins");
    return `${l.length} boosted coins, first: ${l[0].symbol}`;
  }],
  67: [45, async () => {
    const l = await more.newPools();
    need(l.length, "no new pools");
    return `${l.length} new pools, newest ${Math.max(1, Math.round(hours(Date.parse(l[0].createdAt)) * 60))} min old`;
  }],
  68: [60, async (c, e) => {
    const l = await more.priceCheck([e.coin.mint, e.curve?.mint, e.young?.mint].filter(Boolean).join("\n"));
    need(l.every((x) => x.price > 0), "a price is missing");
    return l.map((x) => `${x.symbol} ${usd(x.price)}`).join(", ");
  }],
  69: [90, async (c, e) => {
    const pool = (await more.tokenPools(e.coin.mint)).main.pairAddress;
    const p = await more.poolInspect(pool);
    need(Number(p.priceUsd) > 0, "no price");
    return `${p.baseToken.symbol}/${p.quoteToken.symbol}: ${usd(Number(p.liquidity?.usd))} liquidity`;
  }],
  70: [60, async (c, e) => {
    const { main } = await more.tokenPools(e.coin.mint);
    need(main.txns?.h24, "no trades counted");
    return `${e.coin.sym}: ${n0(main.txns.h24.buys)} buys, ${n0(main.txns.h24.sells)} sells in 24h`;
  }],
  71: [90, async (c, e) => {
    const { main } = await more.tokenPools(e.coin.mint);
    need(main.liquidity?.usd > 0 && (main.marketCap || main.fdv) > 0, "no figures");
    const share = main.liquidity.usd / (main.marketCap || main.fdv);
    // both sides of a pool can't be worth over twice the coin's whole supply: that market cap was counted wrongly
    if (share > 2) return `${e.coin.sym}: ${usd(main.liquidity.usd)} pool; its listed market cap doesn't fit, so no share is shown`;
    return `${e.coin.sym}: pool is ${(share * 100).toFixed(2)}% of its market cap`;
  }],
  72: [120, async (c, e) => {
    const [a, b] = await more.compareTokens(e.coin.mint, has(e.curve || e.young, "second coin").mint);
    need(Number(a.priceUsd) > 0 && Number(b.priceUsd) > 0, "a coin has no price");
    return `${a.baseToken.symbol} against ${b.baseToken.symbol} compared`;
  }],
  73: [60, async (c, e) => {
    const l = await more.recentTrades(e.coin.mint);
    need(l.length && l[0].usd >= 0, "no trades");
    return `${e.coin.sym}: last ${l.length} trades read`;
  }],
  74: [90, async (c, e) => {
    const { main } = await more.tokenPools(e.coin.mint);
    need(main.volume?.h24 >= 0, "no volume");
    const x = main.volume.h24 > 0 ? (Number(main.volume.h1 || 0) * 24) / main.volume.h24 : 0;
    return `${e.coin.sym}: the last hour ran at ${x.toFixed(1)}x its usual pace`;
  }],
  80: [120, async (c, e) => {
    const { pairs } = await more.tokenPools(e.coin.mint);
    return `${e.coin.sym}: trades on ${new Set(pairs.map((p) => p.dexId)).size} exchanges of Solana`;
  }],
  78: [60, () => movers("gainers")],
  79: [60, () => movers("losers")],
  95: [60, async () => {
    const r = await more.solInr();
    need(r.inr > 0, "no rate");
    return `1 SOL = ₹${r.inr.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  }],
  // network
  32: [120, async (c, e) => {
    const t = await adv.inspectTx(c, has(e.tx, "transaction"));
    need(t.signer && t.programs.length, "the transaction wasn't decoded");
    return `A real trade decoded: ${t.solChanges.length} SOL and ${t.tokenChanges.length} coin moves`;
  }],
  98: [120, async (c, e) => {
    const s = await more.sigStatus(c, has(e.tx, "transaction"));
    need(s.found, "not found");
    return `A recent trade: ${s.status}`;
  }],
  47: [120, async (c, e) => {
    const a = await pro.identifyAddress(c, e.coin.mint);
    need(a.kind === "Token mint", `called a coin "${a.kind}"`);
    return `Knew ${e.coin.sym} is a coin`;
  }],
  99: [150, async (c, e) => {
    const a = await more.accountInspect(c, e.coin.mint);
    need(a.exists && a.bytes > 0, "the account wasn't read");
    return `${e.coin.sym}'s account: ${a.bytes} bytes`;
  }],
  43: [60, async (c) => {
    const s = await pro.networkStatus(c);
    need(s.tps > 0, "no speed");
    return `Solana: ${n0(s.tps)} transactions a second`;
  }],
  101: [90, async (c) => {
    const s = await more.epochInfo(c);
    need(s.epoch > 0, "no epoch");
    return `Epoch ${s.epoch}, ${s.pct.toFixed(1)}% done`;
  }],
  97: [120, async (c) => {
    const s = await more.slotTime(c, "");
    need(s.slot > 0, "no slot");
    return `Slot ${n0(s.slot)} is now`;
  }],
  58: [240, async (c) => {
    const r = await more.rentFor(c, 165);
    need(r.sol > 0, "no rent");
    return `A token account needs ${n0(r.sol, 8)} SOL`;
  }],
  96: [240, async () => {
    const h = more.base58ToHex(TREASURY_ADDRESS);
    need(h.length === 64 && more.hexToBase58(h) === TREASURY_ADDRESS, "the way back gave another text");
    return "Converted an address to hex and back";
  }],
  // the new ones
  102: [90, async (c, e) => {
    const x = await nx.coinXray(c, (S.turn102 = !S.turn102) || !e.young ? e.coin.mint : e.young.mint);
    need(x.verdict?.level && x.rug.checks.length === 6, "the report is incomplete");
    return `${x.symbol}: ${{ good: "looks clean", ok: "no trap found", careful: "be careful", bad: "danger" }[x.verdict.level]}, ${count(x.verdict.good.length, "good sign")}, ${count(x.verdict.warn.length + x.verdict.bad.length, "warning")}`;
  }],
  103: [90, async (c, e) => {
    const [r] = await nx.honeypotTest(e.coin.mint);
    need(["yes", "wait"].includes(r?.sell), `a good coin came out as "${r?.sell}" (${r?.why || ""})`);
    const cake = await nx.honeypotTest("0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82").catch(() => null); // PancakeSwap's coin on BNB Chain
    return `${e.coin.sym} ${r.sell === "yes" ? "can be sold" : "is being tested"}${cake?.[0] ? `; CAKE on BNB Chain ${cake[0].sell === "yes" ? "can be sold" : "is being tested"}` : ""}`;
  }],
  104: [120, async () => {
    const r = await nx.realOrFake("bonk");
    need(r.real?.id === "bonk" && r.real.official.some((o) => o.address === "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), "the real BONK wasn't found");
    return `Found the real BONK and ${r.copies.length} other coins using its name`;
  }],
  105: [60, async (c, e) => {
    const t = await nx.topTraders(has(e.young || e.curve, "young coin").mint);
    need(t.trades > 0, "no trades");
    return `${(e.young || e.curve).sym}: ${n0(t.trades)} trades by ${n0(t.wallets)} wallets`;
  }],
  106: [60, async () => {
    const v = await nx.venuesOf("bitcoin");
    need(v.venues.length >= 3, "too few exchanges");
    return `Bitcoin on ${v.venues.length} exchanges, ${v.gap.toFixed(2)}% apart`;
  }],
  107: [60, async () => {
    const r = await nx.indiaPremium(await rate());
    return `${r.rows.length} rupee prices${r.avg != null ? `, ${pct(r.avg)} against the world` : ""}`;
  }],
  108: [180, async () => {
    const b = (await siteJson("/api/cex-coins?id=bitcoin")).coin;
    need(Number(b?.priceUsd) > 0, "no Bitcoin price");
    need(CALC_CHECKS[108][1](), "the sum came out wrong");
    const s = await nx.sipTest({ cgId: "bitcoin", baseToken: { symbol: "BTC", name: "Bitcoin" }, priceUsd: b.priceUsd }, { amount: 100, every: "month", years: 3, money: "usd" });
    const r = await nx.rupeeRates();
    return `$100 a month in Bitcoin for 3 years: $${n0(s.put)} in, worth $${n0(s.worth)} now${r ? "" : " (rupee history isn't answering, dollars only)"}`;
  }],
  109: [120, async () => {
    const pick = async (q, id) => (await nx.search(q)).find((c) => c.cgId === id);
    const [a, b] = await Promise.all([pick("ethereum", "ethereum"), pick("bitcoin", "bitcoin")]);
    need(a?.marketCap > 0 && b?.marketCap > 0, "a market cap is missing");
    return `Ethereum at Bitcoin's size: ${usd((a.priceUsd * b.marketCap) / a.marketCap)}`;
  }],
  110: [120, async () => {
    need(CALC_CHECKS[110][1](), "the sum came out wrong");
    const j = await (await fetch("https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails", { cache: "no-store", signal: AbortSignal.timeout(12000) })).json();
    const n = (j?.order_book_details || []).filter((m) => m.status === "active").length;
    need(n > 20, "no markets");
    return `Sums right; live rules of ${n} markets read`;
  }],
  111: [45, async () => {
    const f = await nx.fundingBoard();
    return `${f.highestFunding[0].coin} longs pay the most: ${f.highestFunding[0].funding.toFixed(4)}% a period`;
  }],
  112: [60, async () => {
    const l = await nx.newListings();
    need(l.followed?.length >= 3, "too few exchanges followed yet");
    return `${l.followed.length} exchanges followed: ${l.listed.length} new listings, ${l.young.length} young coins`;
  }],
  113: [45, async () => {
    const f = await nx.networkFees();
    need(f.rows.length >= 3, "too few networks answered");
    return `${f.rows.length} networks read`;
  }],
  114: [180, async () => {
    const t = await nx.tickerCheck("BONK");
    need(t.level === "taken", "BONK came out as free");
    return `BONK: taken, ${t.hits.length} coins use it`;
  }],
  115: [180, async () => {
    const b = await nx.busyHours(330);
    need(b.times > 1, "no busy hour found");
    const h = (x) => `${((x + 11) % 12) + 1}${x % 24 < 12 ? "am" : "pm"}`;
    return `Busiest in India: ${h(b.best)} to ${h((b.best + 3) % 24)}`;
  }],
  117: [480, async () => {
    const t = await nx.aiWrite(nx.writerPrompt({ kind: "about", lang: "en", name: "Moon Cat", ticker: "MOONCAT", idea: "a cat waiting for its first pump" }));
    need(t.length > 40, "the text is empty");
    return `Wrote a ${t.split(/\s+/).length}-word description`;
  }],
  118: [240, async () => {
    const m = TREASURY_ADDRESS;
    const r = nx.taxReport(
      [
        { mint: m, symbol: "TEST", side: "buy", kind: "market", spent: 1, got: 100, solUsd: 100, t: 1 },
        { mint: m, symbol: "TEST", side: "sell", kind: "market", spent: 50, got: 1, solUsd: 150, t: 2 },
      ],
      () => 90
    );
    const s = r.sales[0];
    need(s && Math.abs(s.sale - 13500) < 0.01 && Math.abs(s.cost - 4500) < 0.01 && Math.abs(s.tax - 2808) < 0.01, "the sum came out wrong");
    return "A known trade gives the right tax: ₹2,808 on a ₹9,000 gain";
  }],
};
async function coinFacts(c, e) {
  const m = await sol.getMintMeta(c, e.coin.mint);
  const meta = await sol.readMetadata(c, m.mint).catch(() => null);
  need(m.supply > 0, "no supply");
  return `${meta?.name || e.coin.sym}: supply, authorities and lock read`;
}
async function holdings(c, e) {
  const w = await sol.walletHoldings(c, has(e.trader, "wallet").wallet);
  need(w.totalAccounts > 0, "no accounts read");
  return `A trader's wallet: ${w.tokens.length} coins, ${n0(w.sol, 2)} SOL`;
}
async function movers(side) {
  const m = await more.bigMovers();
  const t = m[side][0];
  need(t && Number.isFinite(t.change24), "no coins");
  return `${t.symbol} ${pct(t.change24)}`;
}
async function signed() {
  const nacl = (await import("tweetnacl")).default;
  const k = Keypair.generate(); // made for this one check, never kept
  const s = await more.signMessage({ publicKey: k.publicKey, signMessage: async (m) => nacl.sign.detached(m, k.secretKey) }, "CreateCrypto test");
  need(await more.verifyMessage(s.signer, s.message, s.signature), "a real signature was refused");
  need(!(await more.verifyMessage(s.signer, "another text", s.signature)), "a wrong signature was accepted");
  return "A real signature passed, a changed text was refused";
}

/* ---------- the round ---------- */

const within = (ms, job) => {
  let t;
  return Promise.race([job, new Promise((_, no) => (t = setTimeout(() => no(new Error("no answer in time")), ms)))]).finally(() => clearTimeout(t));
};
// The reason in a visitor's words, never an address or a link
const plain = (e) => /jsonrpc|Too many requests|\b429\b/i.test(String(e?.message || "")) ? "A server was busy (too many requests)" : String(e?.message || e || "failed").replace(/https?:\/\/\S+/g, "").replace(/[1-9A-HJ-NP-Za-km-z]{32,90}/g, "…").slice(0, 140);

async function tryTool(n) {
  const r = S.res.get(n) || { bad: 0 };
  const t0 = Date.now();
  const calc = CALC_CHECKS[n];
  const job = TRY[n];
  const set = (x) => S.res.set(n, { ...r, at: Date.now(), ms: Date.now() - t0, ...x });
  if (!job && !calc) return set({ s: "local", proof: LOCAL, bad: 0, next: Date.now() + 24 * 60 * MIN });
  try {
    let proof;
    if (!job) {
      need(calc[1](), "the sum came out wrong");
      proof = `Worked out right: ${calc[0]}`;
    } else {
      const e = await within(90000, examples());
      proof = await within(75000, withRpc((c) => job[1](c, e), { skip: ["publicnode"], budget: ["tools", 300] }));
    }
    const ms = Date.now() - t0;
    set({ s: job && ms > 25000 ? "slow" : "ok", proof: String(proof).slice(0, 180), err: undefined, bad: 0, next: Date.now() + (job ? job[0] : 360) * MIN * (0.9 + Math.random() * 0.2) });
  } catch (e) {
    const err = plain(e);
    // no example coin or wallet for it right now says nothing about the tool
    if (/^no example/.test(err)) return set({ s: r.s || "wait", ms: r.ms, at: r.at || 0, err, next: Date.now() + 4 * MIN });
    const bad = (r.bad || 0) + 1;
    if (bad === 1) S.exAt = Math.min(S.exAt, Date.now() - EX_MS + 60000); // maybe the example died: new ones for the second try
    set({ s: bad > 1 ? "down" : r.s && r.s !== "down" ? r.s : "wait", err, bad, proof: bad > 1 ? undefined : r.proof, next: Date.now() + (bad === 1 ? 90000 : bad < 5 ? 5 * MIN : 20 * MIN), since: r.bad ? r.since : Date.now() });
  }
}

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [n, r] of j.res || []) if (TOOL.has(n) && Date.now() - (r.at || 0) < 8 * 3600000) S.res.set(n, { ...r, bad: 0, next: Math.max(Date.now() + 60000 + Math.random() * 20 * MIN, Math.min(r.next || 0, Date.now() + 120 * MIN)) });
    S.use = j.use || {};
    if (j.ex) S.ex = j.ex; // served to visitors at once, looked up again on the first try
  } catch {}
}
function save() {
  if (Date.now() - S.savedAt < 3 * MIN) return;
  S.savedAt = Date.now();
  fs.promises.writeFile(FILE, JSON.stringify({ res: [...S.res], use: S.use, ex: S.ex })).catch(() => {});
}

async function round() {
  if (S.busy != null && Date.now() - S.busyAt < 180000) return;
  if (easeLevel() >= 1) return; // visitors first
  const now = Date.now();
  // never tried first (in the page's order), then the one that has waited longest past its time
  const fresh = TOOLS.find((t) => !S.res.has(t.n));
  const n = fresh ? fresh.n : [...S.res].filter(([k, r]) => TOOL.has(k) && (r.next || 0) <= now).sort((a, b) => (a[1].next || 0) - (b[1].next || 0))[0]?.[0];
  if (n == null) return beat("tools");
  S.busy = n;
  S.busyAt = now;
  try {
    await tryTool(n);
    S.checks++;
  } finally {
    S.busy = null;
  }
  const r = S.res.get(n);
  beat("tools", r?.s === "down" ? `${TOOL.get(n).t}: ${r.err}` : null);
  save();
}

let timer = null;
function go() {
  clearTimeout(timer);
  S.busy = null;
  const next = () => {
    const quick = TOOLS.some((t) => !S.res.has(t.n));
    timer = setTimeout(() => round().catch((e) => beat("tools", e)).finally(next), quick ? FIRST_GAP : TICK);
    timer.unref?.();
  };
  next();
}
export function startToolsBot() {
  if (S.started) return;
  S.started = true;
  load();
  registerRobot({ id: "tools", name: "Tools robot", job: "Tries every tool on the Tools page all day with real coins and wallets, and finds fresh examples", everyMs: TICK, restart: go });
  setTimeout(go, 60000).unref?.(); // the coin lists fill first
}

/* ---------- for the page ---------- */

/** One visitor opened a tool: only the tool's number is kept, so the most used ones can be shown first. */
export function noteOpen(n, who) {
  if (!TOOL.has(n)) return false;
  const now = Date.now();
  const key = `${who}|${n}`;
  if (now - (S.seen.get(key) || 0) < 6 * 3600000) return true;
  if (S.seen.size > 20000) S.seen.clear();
  S.seen.set(key, now);
  const u = S.use[n] || { c: 0, t: now };
  S.use[n] = { c: u.c * Math.pow(0.5, (now - u.t) / (7 * 86400000)) + 1, t: now };
  return true;
}
function popular() {
  const now = Date.now();
  const by = Object.entries(S.use)
    .map(([n, u]) => [Number(n), u.c * Math.pow(0.5, (now - u.t) / (7 * 86400000))])
    .filter(([n, c]) => TOOL.has(n) && c >= 3)
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0]);
  return { list: [...new Set([...by, ...STARTERS])].slice(0, 8), known: by.length > 3 }; // known: from real use, not only our own picks
}

export function toolsBotStatus() {
  const tools = {};
  const down = [];
  let last = 0;
  let checked = 0;
  for (const t of TOOLS) {
    const r = S.res.get(t.n);
    if (!r) continue;
    tools[t.n] = { s: r.s, at: r.at || undefined, ms: r.ms, proof: r.proof, err: r.err };
    if (r.s === "down") down.push(t.t);
    if (r.at && r.s !== "wait") checked++;
    last = Math.max(last, r.at || 0);
  }
  const pop = popular();
  return { running: S.started, last, total: TOOLS.length, checked, down, tools, popular: pop.list, popularKnown: pop.known, examples: S.ex?.show || {} };
}
