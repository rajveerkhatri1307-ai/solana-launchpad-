import fs from "fs";
import os from "os";
import path from "path";
import { Connection, VersionedTransaction } from "@solana/web3.js";
import { getQuote, tryOut, sellRoute, jupDecimals, SOL_MINT } from "../jupiterSwap";
import { buildLimitOrder } from "../jupiterLimit";
import { readReceipt } from "../tradeGuard";
import { quotesFor, recentQuote } from "./priceBot";
import { checkCoins, doubtSell } from "./coinSafety";
import { getSolUsd } from "./solUsd";
import { rpcUrls, rpcTrouble, isPaid, spendPaid } from "./solanaRpc";
import { registerRobot, beat, easeLevel } from "./robots";

// The trade robot. It never holds money and can't trade: every buy and sell is signed by the visitor's own wallet.
// What it does, all day and for every trade:
//   1. Keeps the way open: buys and sells coins people look at, for test: real prices from Jupiter, the finished
//      transaction test-run on Solana (with a stand-in wallet that has no key; nothing is signed or sent), limit orders,
//      cross-chain routes, Solana's servers. Something that stops working is known before a visitor meets it.
//   2. Stands beside the visitor: while a review is open, its checked live price, the scam check and the "can it be sold
//      again" test are asked for every 2 seconds (tradeDesk), up to the last confirmation.
//   3. Follows every trade that was sent to its end on the chain and reads back what really moved (followTrade):
//      exact coins, exact SOL, network fee, and the price paid against the market at that moment.
// It keeps counts and prices of trades, never wallet addresses. State on globalThis, counts in a temp file.
const FILE = path.join(os.tmpdir(), "createcrypto-trade-bot-v1.json");
const S = (globalThis.__prTrade ||= { timer: null, startedAt: 0, busy: false, paths: {}, coin: 0, watch: new Map(), follow: new Map(), desk: new Map(), stats: null, recent: [], notes: [], dirty: false });
S.stats ||= { trades: 0, buys: 0, sells: 0, orders: 0, failed: 0, never: 0, tries: 0, since: Date.now() };
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIG = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;
const EVM = "0x000000000000000000000000000000000000dEaD"; // a public address no one owns, only to ask cross-chain prices
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms, v = null) => Promise.race([p, wait(ms).then(() => v)]);

/* ---------- keeping ---------- */
function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (j.stats) S.stats = { ...S.stats, ...j.stats };
    S.recent = (j.recent || []).slice(0, 60);
    S.notes = (j.notes || []).slice(0, 40);
  } catch {}
}
function save() {
  if (!S.dirty) return;
  S.dirty = false;
  try {
    fs.writeFileSync(FILE, JSON.stringify({ stats: S.stats, recent: S.recent, notes: S.notes }));
  } catch {}
}
function note(text) {
  if (S.notes[0]?.text === text && Date.now() - S.notes[0].at < 3600000) return;
  S.notes = [{ at: Date.now(), text }, ...S.notes].slice(0, 40);
  S.dirty = true;
}

/* ---------- Solana, asked directly ---------- */
// The library can't read Solana's newer kind of transaction (version 1), so the answer is taken as it is
async function rpc(method, params, { every = false } = {}) {
  let last = null;
  let empty = null;
  for (const url of rpcUrls(["trade", 300])) {
    try {
      if (isPaid(url)) spendPaid(["trade", 300]);
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store", signal: AbortSignal.timeout(9000) });
      if (!r.ok) {
        const t = await r.text().catch(() => "");
        rpcTrouble(url, `${r.status} ${t}`);
        throw new Error(`${r.status} ${t.slice(0, 80)}`);
      }
      const j = await r.json();
      if (j.error) {
        rpcTrouble(url, j.error.message);
        throw new Error(j.error.message);
      }
      // `every`: one server not knowing a trade isn't enough to say it never happened
      if (every && (j.result == null || (Array.isArray(j.result?.value) && j.result.value.every((v) => v == null)))) {
        empty = j.result;
        continue;
      }
      return j.result;
    } catch (e) {
      last = e;
    }
  }
  if (empty !== null || (every && !last)) return empty;
  throw last || new Error("Solana isn't answering");
}
const conn = () => new Connection(rpcUrls()[0], { commitment: "confirmed", disableRetryOnRateLimit: true });

/* ---------- 1. the way is open ---------- */
// A real wallet with some SOL and a coin, found by the tools robot; only its public address is used, for test runs
const standIn = () => globalThis.__prTools?.ex?.trader || null;
function coinToTry() {
  const now = Date.now();
  // coins on open coin pages first, then the ones on people's screens, each in turn
  const seen = [...(globalThis.__prPriceBot?.seen || [])].reverse();
  const pages = seen.filter(([, s]) => now - (s.pageAt || 0) < 90000).map(([m]) => m);
  const list = [...new Set([...pages, ...seen.slice(0, 60).map(([m]) => m)])].filter((m) => m !== SOL_MINT && MINT.test(m));
  list.sort((a, b) => (S.watch.get(a)?.at || 0) - (S.watch.get(b)?.at || 0) || pages.includes(b) - pages.includes(a));
  return list[0] || "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // nobody is here: BONK
}
const busyWords = /429|too many|busy|timeout|aborted|fetch failed/i;

const JOBS = {
  // a coin someone looks at: bought and sold back on paper at Jupiter's real prices, against the price the site shows
  price: {
    name: "Jupiter's prices for buying and selling",
    every: 25000,
    run: async () => {
      const mint = coinToTry();
      const q = (await quotesFor([mint], { waitMs: 2500 }))[mint];
      const sol = Number(await getSolUsd().catch(() => 0));
      const w = { at: Date.now(), off: null, sell: null };
      S.watch.set(mint, w);
      while (S.watch.size > 800) S.watch.delete(S.watch.keys().next().value);
      const buy = await getQuote({ inputMint: SOL_MINT, outputMint: mint, amount: "50000000" }).catch((e) => ({ err: String(e?.message || e) }));
      if (buy.err) {
        if (busyWords.test(buy.err)) throw new Error("Jupiter is busy");
        w.sell = "none";
        doubtSell(mint).catch(() => {}); // no route at all: the scam check looks at it again
        return `${mint.slice(0, 4)}…: no route right now, sent to the scam check`;
      }
      const back = await getQuote({ inputMint: mint, outputMint: SOL_MINT, amount: buy.outAmount }).catch(() => null);
      w.sell = back ? "yes" : await sellRoute(mint, buy.outAmount);
      if (w.sell === "no") {
        doubtSell(mint).catch(() => {});
        note(`A coin (${mint.slice(0, 6)}…) could be bought but not sold: sent to the scam check again`);
        return `${mint.slice(0, 4)}…: can't be sold back, sent to the scam check`;
      }
      if (!back) return "asked again later";
      // what 0.05 SOL loses on the way there and back; half of it is the cost of one trade
      w.cost = (1 - Number(back.outAmount) / 5e7) * 50;
      // and the price the site shows against the middle of the two real trade prices
      const dec = (S.dec ||= new Map());
      if (!dec.has(mint)) dec.set(mint, await jupDecimals(mint).catch(() => null));
      if (dec.size > 2000) dec.clear();
      const d = dec.get(mint);
      if (d != null && sol > 0 && q?.price > 0 && w.cost < 3) {
        const mid = (Math.sqrt((5e7 / Number(buy.outAmount)) * (Number(back.outAmount) / Number(buy.outAmount))) / 1e9) * 10 ** d * sol;
        w.off = Number(((q.price / mid - 1) * 100).toFixed(2));
        if (Math.abs(w.off) > 5) note(`The shown price of ${mint.slice(0, 6)}… was ${Math.abs(w.off).toFixed(1)}% ${w.off > 0 ? "above" : "below"} what it really trades at`);
      }
      return `0.05 SOL there and back costs ${(w.cost * 2).toFixed(2)}%${w.off != null ? `; shown price ${Math.abs(w.off).toFixed(2)}% from the real trade price` : ""}`;
    },
  },
  // a whole buy, exactly as a visitor's: built for a wallet, then run by Solana without being sent
  buy: {
    name: "A buy, test-run on Solana",
    every: 240000,
    run: async () => {
      const w = standIn();
      if (!w) return null;
      const mint = (!S.paths.buy?.fails && S.lastGood) || w.mint; // a failure is tried again with a coin known to work
      const connection = conn();
      const q = await getQuote({ inputMint: SOL_MINT, outputMint: mint, amount: "10000000", taker: w.wallet, connection });
      const run = await tryOut({ tx: q.transaction, owner: w.wallet, connection, expect: { side: "buy", mint, inRaw: "10000000", minOut: q.minOut } });
      return run ? `${run.coin === BigInt(q.outAmount) ? "Received exactly the quoted coins" : `Received ${((Number(run.coin) / Number(q.outAmount) - 1) * 100).toFixed(2)}% against the quote`} in the test run` : "Built; this Solana server can't test-run";
    },
  },
  sell: {
    name: "A sell, test-run on Solana",
    every: 300000,
    run: async () => {
      const w = standIn();
      if (!w) return null;
      const connection = conn();
      const buy = await getQuote({ inputMint: SOL_MINT, outputMint: w.mint, amount: "5000000" });
      const have = await rpc("getTokenAccountsByOwner", [w.wallet, { mint: w.mint }, { encoding: "jsonParsed" }]).catch(() => null);
      // no answer about the stand-in's coins (the public servers refuse this read now and then): not tried this time, rather
      // than selling coins it may not hold (a false "sell broken": Custom 6024, not enough coins)
      if (!have?.value) return null;
      const held = have.value.reduce((n, a) => n + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n);
      if (held <= 0n) return null;
      const amount = held < BigInt(buy.outAmount) ? held : BigInt(buy.outAmount);
      const q = await getQuote({ inputMint: w.mint, outputMint: SOL_MINT, amount: String(amount), taker: w.wallet, connection });
      const run = await tryOut({ tx: q.transaction, owner: w.wallet, connection, expect: { side: "sell", mint: w.mint, inRaw: String(amount), minOut: q.minOut } });
      return run ? "The SOL arrived as quoted in the test run" : "Built; this Solana server can't test-run";
    },
  },
  limit: {
    name: "A limit order, test-run on Solana",
    every: 420000,
    run: async () => {
      const w = standIn();
      if (!w) return null;
      const sol = Number(await getSolUsd());
      const lamports = BigInt(Math.ceil((5.5 / sol) * 1e9)); // Jupiter's smallest order is $5
      if (!(w.sol * 1e9 > Number(lamports) + 2e7)) return "The stand-in wallet is too small to try one";
      const connection = conn();
      const q = await getQuote({ inputMint: SOL_MINT, outputMint: w.mint, amount: String(lamports) });
      const { PublicKey } = await import("@solana/web3.js");
      const b = await buildLimitOrder({ inputMint: SOL_MINT, outputMint: w.mint, makingAmount: lamports, takingAmount: (BigInt(q.outAmount) * 12n) / 10n, expiredAt: null, maker: w.wallet, payerKey: new PublicKey(w.wallet), connection });
      await tryOut({ tx: b.tx, owner: w.wallet, connection, expect: { side: "buy", mint: null, inRaw: lamports } });
      return "Order built and test-run";
    },
  },
  cross: {
    name: "Cross-chain trades (LI.FI)",
    every: 900000,
    run: async () => {
      const from = standIn()?.wallet;
      const u = new URLSearchParams({ fromChain: "1151111081099710", toChain: "1", fromToken: "11111111111111111111111111111111", toToken: "0x0000000000000000000000000000000000000000", fromAmount: "100000000", ...(from ? { fromAddress: from } : {}), toAddress: EVM });
      if (!from) return null;
      const r = await fetch(`https://li.quest/v1/quote?${u}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => null);
      if (r.status === 429) throw new Error("LI.FI is busy");
      if (!j?.estimate?.toAmount) throw new Error(j?.message?.slice(0, 100) || `answered ${r.status}`);
      const say = `0.1 SOL → ${(Number(j.estimate.toAmount) / 1e18).toFixed(5)} ETH through ${j.toolDetails?.name || j.tool}`;
      if (!(standIn().sol > 0.2) || !j.transactionRequest?.data) return say;
      await tryOut({ tx: VersionedTransaction.deserialize(Buffer.from(j.transactionRequest.data, "base64")), owner: from, connection: conn() });
      return `${say}, test run passed`;
    },
  },
  solana: {
    name: "Solana's servers",
    every: 60000,
    run: async () => {
      const [b, slot] = await Promise.all([rpc("getLatestBlockhash", [{ commitment: "confirmed" }]), rpc("getSlot", [{ commitment: "confirmed" }])]);
      if (!b?.value?.blockhash || !(slot > 0)) throw new Error("no answer");
      const time = await rpc("getBlockTime", [slot - 3]).catch(() => null);
      const late = time ? Math.round(Date.now() / 1000 - time) : null;
      if (late > 90) throw new Error(`the newest block is ${late} seconds old`);
      return late != null ? `Newest block ${Math.max(0, late)} s old` : "Answering";
    },
  },
};

async function job(id) {
  const J = JOBS[id];
  const p = (S.paths[id] ||= { ok: null, fails: 0, at: 0, tries: 0, good: 0 });
  const t0 = Date.now();
  p.last = t0;
  try {
    const say = await within(J.run(), 40000, "slow");
    if (say === null) return; // nothing to try it with yet
    if (say === "slow") throw new Error("no answer within 40 seconds");
    if (p.ok === false) note(`${J.name}: working again`);
    Object.assign(p, { ok: true, fails: 0, say, err: null });
    p.good++;
  } catch (e) {
    const err = String(e?.message || e).slice(0, 140);
    p.err = err;
    p.fails++;
    // one refusal is no failure: it is tried again after 30 seconds, and only the second one in a row counts
    if (p.fails >= 2) {
      if (p.ok !== false) note(`${J.name}: ${err}`);
      p.ok = false;
    }
  }
  p.tries++;
  S.stats.tries++;
  p.ms = Date.now() - t0;
  p.at = Date.now();
}
const due = (id, now) => {
  const p = S.paths[id];
  if (!p?.last) return true;
  return now - p.last > (p.fails ? 30000 : JOBS[id].every * (easeLevel() ? 3 : 1));
};

/* ---------- 2. beside the visitor ---------- */
/** Everything a review screen needs right now for one coin */
export async function tradeDesk(mint) {
  if (!MINT.test(String(mint || ""))) return null;
  const now = Date.now();
  const held = S.desk.get(mint) || {};
  S.desk.set(mint, held);
  while (S.desk.size > 500) S.desk.delete(S.desk.keys().next().value);
  if (!held.safe || now - held.safeAt > 20000) {
    const v = await within(checkCoins([{ mint, price: held.price || 0 }]).catch(() => null), held.safe ? 300 : 2500);
    if (v?.[mint]) Object.assign(held, { safe: v[mint], safeAt: now });
  }
  const [qs, sol] = await Promise.all([quotesFor([mint], { page: true, waitMs: 1500 }), within(getSolUsd().catch(() => 0), 1500, 0)]);
  const q = qs[mint];
  if (q?.price > 0) held.price = q.price;
  const down = ["price", "buy", "solana"].filter((id) => S.paths[id]?.ok === false);
  return {
    price: q?.price > 0 ? q.price : null,
    status: q?.status || null, // exact (read from its curve) | verified (sources agree) | single | conflict
    sources: Object.keys(q?.sources || {}).length,
    ageMs: q?.priceAt ? Math.max(0, Date.now() - q.priceAt) : null,
    solUsd: Number(sol) || null,
    safe: held.safe ? { ok: held.safe.ok !== false, why: held.safe.why || null, sell: held.safe.sell || null } : null,
    trouble: down.length ? (down.includes("solana") ? "Solana's servers answer slowly right now, so a trade can take longer." : "Jupiter answers slowly right now, so a price can take a moment.") : null,
    at: Date.now(),
  };
}

/* ---------- 3. every trade to its end ---------- */
/** Starts following a trade that was just sent (signature only: everything else is read from the chain) */
export function followTrade(sig) {
  load();
  if (!SIG.test(String(sig || ""))) return null;
  const f = S.follow.get(sig);
  if (f) return answer(f);
  if ([...S.follow.values()].filter((x) => x.state === "waiting").length >= 300) return null;
  const n = { sig, at: Date.now(), state: "waiting", tries: 0 };
  S.follow.set(sig, n);
  chase();
  return answer(n);
}
export const tradeState = (sig) => (S.follow.has(sig) ? answer(S.follow.get(sig)) : followTrade(sig));
const answer = (f) => ({ state: f.state, receipt: f.receipt || null, why: f.why || null, seconds: f.seconds ?? null });

async function chase() {
  if (S.chasing) return;
  S.chasing = true;
  try {
    for (;;) {
      const now = Date.now();
      for (const [k, f] of S.follow) if (f.state !== "waiting" && now - f.done > 3600000) S.follow.delete(k);
      const open = [...S.follow.values()].filter((f) => f.state === "waiting").slice(0, 200);
      if (!open.length) break;
      // a trade just sent is looked for on the first server; one that stays unknown on all of them, its past included
      const old = open.some((f) => now - f.at > 20000);
      const st = await rpc("getSignatureStatuses", [open.map((f) => f.sig), { searchTransactionHistory: old }], { every: old && open.length === 1 }).catch(() => null);
      for (let i = 0; i < open.length; i++) {
        const f = open[i];
        const s = st?.value?.[i];
        if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" || s.err)) await settle(f, s);
        // Solana forgets a transaction it hasn't taken after about 90 seconds: after 150 it can never happen any more
        else if (!s && st && now - f.at > 150000) {
          const sure = await rpc("getSignatureStatuses", [[f.sig], { searchTransactionHistory: true }], { every: true }).catch(() => undefined);
          if (sure === undefined) continue;
          if (sure?.value?.[0]) await settle(f, sure.value[0]);
          else {
            Object.assign(f, { state: "never", done: Date.now(), why: "It never reached Solana. Nothing was spent." });
            S.stats.never++;
            S.dirty = true;
          }
        }
      }
      await wait(open.some((f) => Date.now() - f.at < 30000) ? 1200 : 4000);
    }
  } catch {
  } finally {
    S.chasing = false;
  }
}
async function settle(f, s) {
  const tx = await rpc("getTransaction", [f.sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 1 }], { every: true }).catch(() => null);
  if (!tx && f.tries++ < 25) return; // confirmed, its record follows in a moment
  const r = tx ? readReceipt(tx) : null;
  const seconds = Math.max(0, Math.round((Date.now() - f.at) / 1000));
  if (s.err || (r && !r.ok)) {
    Object.assign(f, { state: "failed", done: Date.now(), seconds, receipt: r ? { netFee: r.netFee } : null, why: "Solana refused it, so nothing was traded. Only the tiny network fee was used." });
    S.stats.failed++;
  } else {
    if (r?.mint && r.price > 0 && Date.now() - (r.at || 0) < 60000) {
      const [q, sol] = await Promise.all([quotesFor([r.mint], { waitMs: 2000 }).then((x) => x[r.mint] || recentQuote(r.mint, 20000)).catch(() => null), getSolUsd().catch(() => 0)]);
      if (Number(sol) > 0) {
        r.solUsd = Number(sol);
        r.priceUsd = r.price * r.solUsd;
        // against the price the site showed when it landed: + = dearer than it for a buy, cheaper for a sell
        if (q?.price > 0 && q.status !== "conflict") r.off = Number(((r.priceUsd / q.price - 1) * 100).toFixed(2));
      }
    }
    Object.assign(f, { state: "landed", done: Date.now(), seconds, receipt: r });
    if (r && r.kind !== "other") {
      S.stats.trades++;
      if (r.kind === "buy") S.stats.buys++;
      if (r.kind === "sell") S.stats.sells++;
      if (r.kind === "order") S.stats.orders++;
      if (r.mint) S.lastGood = r.mint;
      const bad = r.off != null && (r.kind === "buy" ? r.off : -r.off) > 8;
      if (bad) note(`A ${r.kind} of ${r.mint.slice(0, 6)}… went through ${Math.abs(r.off).toFixed(1)}% away from the shown price`);
      S.recent = [{ at: Date.now(), kind: r.kind, mint: r.mint || null, sol: r.sol != null ? Number(r.sol.toPrecision(4)) : null, off: r.off ?? null, seconds }, ...S.recent].slice(0, 60);
    }
  }
  S.dirty = true;
}

/* ---------- running ---------- */
async function turn() {
  if (S.busy) return;
  S.busy = true;
  let err = null;
  try {
    const now = Date.now();
    const id = Object.keys(JOBS).filter((k) => due(k, now)).sort((a, b) => (S.paths[a]?.last || 0) - (S.paths[b]?.last || 0))[0];
    if (id && easeLevel() < 2) await job(id);
    if ([...S.follow.values()].some((f) => f.state === "waiting")) chase();
    save();
  } catch (e) {
    err = e;
  } finally {
    S.busy = false;
    beat("trade", err);
  }
}
export function startTradeBot() {
  if (S.timer) clearInterval(S.timer);
  load();
  S.startedAt = Date.now();
  S.busy = false;
  S.chasing = false;
  registerRobot({ id: "trade", name: "Trade robot", job: "Stands beside every buy and sell: live price up to the last tap, test run before signing, and the exact result read back from Solana", everyMs: 5000, restart: startTradeBot });
  S.timer = setInterval(turn, 5000);
  S.timer.unref?.();
}
export function tradeBotStatus() {
  load();
  const offs = S.recent.filter((r) => r.off != null).map((r) => Math.abs(r.off)).sort((a, b) => a - b);
  const shown = [...S.watch.values()].map((w) => w.off).filter((c) => c != null).map(Math.abs).sort((a, b) => a - b);
  const costs = [...S.watch.values()].map((w) => w.cost).filter((c) => c != null).sort((a, b) => a - b);
  const paths = Object.entries(JOBS).map(([id, j]) => {
    const p = S.paths[id] || {};
    return { id, name: j.name, ok: p.ok ?? null, say: p.say || null, err: p.ok === false || p.fails ? p.err : null, ms: p.ms ?? null, checkedSecondsAgo: p.at ? Math.round((Date.now() - p.at) / 1000) : null, worked: p.tries ? Math.round((p.good / p.tries) * 100) : null };
  });
  return {
    on: Boolean(S.timer),
    ok: paths.every((p) => p.ok !== false),
    down: paths.filter((p) => p.ok === false).map((p) => p.name),
    paths,
    stats: S.stats,
    following: [...S.follow.values()].filter((f) => f.state === "waiting").length,
    typicalDifference: offs.length ? offs[Math.floor(offs.length / 2)] : null,
    typicalCost: costs.length ? Number(costs[Math.floor(costs.length / 2)].toFixed(2)) : null,
    coinsTried: S.watch.size,
    shownPriceDifference: shown.length ? shown[Math.floor(shown.length / 2)] : null,
    recent: S.recent.slice(0, 15),
    notes: S.notes.slice(0, 10),
  };
}
