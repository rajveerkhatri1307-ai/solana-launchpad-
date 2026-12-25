import fs from "fs";
import os from "os";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import {
  unpackMint,
  getExtensionTypes,
  ExtensionType,
  getTransferFeeConfig,
  getPermanentDelegate,
  getTransferHook,
  getDefaultAccountState,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  AccountState,
} from "@solana/spl-token";
import { withRpc } from "./solanaRpc";
import { readCurves, curveUnsellable } from "./curveState";
import { getSolUsd } from "./solUsd";

// Coin safety: a Solana coin is shown on the site only when nothing about it lets someone stop
// holders from selling or take their coins. Checks (all real data, nothing guessed):
//   on-chain mint: mint authority still on (more coins can be printed), freeze authority on (holders'
//   coins can be frozen = classic honeypot), Token-2022 traps (permanent delegate, transfer hook,
//   non-transferable, frozen-by-default, pausable, transfer fee over 5%);
//   Jupiter's token data: flagged suspicious (audit.isSus), top holders owning over 60%;
//   Jupiter's router: no route to sell the coin back for SOL (can be bought but not sold);
//   pump.fun coins still on their bonding curve: the curve read on-chain holds no SOL to pay sellers
//   (Mayhem mode, or coins bought out of it with no SOL left): decided at once, without the queue.
// Coins Jupiter marks "verified" (USDC, JUP, big established coins) keep authorities and holder
// concentration that are normal for them; a suspicious flag, a broken sell route, a non-transferable
// coin or a big transfer tax hide any coin.
const FILE = path.join(os.tmpdir(), "createcrypto-coin-safety-v1.json");
const RULES = 3; // raised when decide() gets a new rule: kept passing verdicts are then checked again at once
const OK_TTL = 30 * 60e3; // static checks of a passing coin
const OK_TTL_YOUNG = 5 * 60e3; // a coin under a day old: rugs happen in its first hours (Jupiter flags it, its pool is drained)
const BAD_TTL = 6 * 3600e3; // a failing coin is re-checked after 6 h
const SELL_OK_TTL = 2 * 3600e3;
const SELL_BAD_TTL = 20 * 60e3; // a pool can come back: re-check unsellable coins sooner
const CURVE_NO_TTL = 2 * 60e3; // a bonding curve with no SOL to pay sellers: its curve is read again after 2 min
const JUP = "https://lite-api.jup.ag";
const SOL_MINT = "So11111111111111111111111111111111111111112";

const g = globalThis;
const S = (g.__ccSafety = g.__ccSafety || { map: new Map(), loaded: false, sellQ: new Map(), sellBusy: false, saveT: null });

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const now = Date.now();
    for (const [k, v] of Object.entries(j || {})) if (v && now - (v.at || 0) < BAD_TTL) S.map.set(k, v.ok && j.__rules !== RULES ? { ...v, at: 0 } : v);
  } catch {}
}
function save() {
  if (S.saveT) return;
  S.saveT = setTimeout(() => {
    S.saveT = null;
    try {
      const out = { __rules: RULES };
      let n = 0;
      for (const [k, v] of S.map) {
        out[k] = v;
        if (++n > 60000) break;
      }
      fs.writeFileSync(FILE, JSON.stringify(out));
    } catch {}
  }, 5000);
}

const isMint = (a) => typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);

// --- on-chain mint checks (100 accounts per RPC call) ---
function mintVerdict(addr, info) {
  if (!info) return { gone: true };
  const prog = info.owner?.equals?.(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : info.owner?.equals?.(TOKEN_PROGRAM_ID) ? TOKEN_PROGRAM_ID : null;
  if (!prog) return { notToken: true };
  let mint;
  try {
    mint = unpackMint(new PublicKey(addr), info, prog);
  } catch {
    return { notToken: true };
  }
  const r = { decimals: mint.decimals, mintAuth: !!mint.mintAuthority, freezeAuth: !!mint.freezeAuthority, t22: [] };
  if (prog === TOKEN_2022_PROGRAM_ID && mint.tlvData?.length) {
    let types = [];
    try {
      types = getExtensionTypes(mint.tlvData);
    } catch {}
    if (types.includes(ExtensionType.NonTransferable)) r.t22.push({ hard: true, why: "can't be transferred or sold (non-transferable token)" });
    const fee = types.includes(ExtensionType.TransferFeeConfig) ? getTransferFeeConfig(mint) : null;
    if (fee) {
      const bps = Math.max(Number(fee.newerTransferFee?.transferFeeBasisPoints || 0), Number(fee.olderTransferFee?.transferFeeBasisPoints || 0));
      if (bps > 1000) r.t22.push({ hard: true, why: `takes a ${(bps / 100).toFixed(1)}% tax on every transfer` });
      else if (bps > 500) r.t22.push({ why: `takes a ${(bps / 100).toFixed(1)}% tax on every transfer` });
    }
    const del = types.includes(ExtensionType.PermanentDelegate) ? getPermanentDelegate(mint) : null;
    if (del?.delegate && !del.delegate.equals(PublicKey.default)) r.t22.push({ why: "its creator can move or burn anyone's coins (permanent delegate)" });
    const hook = types.includes(ExtensionType.TransferHook) ? getTransferHook(mint) : null;
    if (hook?.programId && !hook.programId.equals(PublicKey.default)) r.t22.push({ why: "every transfer runs the creator's own program, which can block sells (transfer hook)" });
    const das = types.includes(ExtensionType.DefaultAccountState) ? getDefaultAccountState(mint) : null;
    if (das && das.state === AccountState.Frozen) r.t22.push({ why: "new holders' coins start frozen" });
    if (types.includes(26)) r.t22.push({ why: "its creator can pause all transfers (pausable)" });
  }
  return r;
}

async function readMints(addrs) {
  const out = new Map();
  for (let i = 0; i < addrs.length; i += 100) {
    const part = addrs.slice(i, i + 100);
    const infos = await withRpc((c) => c.getMultipleAccountsInfo(part.map((a) => new PublicKey(a))));
    part.forEach((a, j) => out.set(a, mintVerdict(a, infos[j])));
  }
  return out;
}

// --- Jupiter's token data (100 mints per call) ---
async function readJup(addrs) {
  const out = new Map();
  for (let i = 0; i < addrs.length; i += 100) {
    const part = addrs.slice(i, i + 100);
    try {
      const r = await fetch(`${JUP}/tokens/v2/search?query=${part.join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
      if (!r.ok) continue;
      const list = await r.json();
      for (const t of Array.isArray(list) ? list : []) {
        const id = t?.id;
        if (!id) continue;
        const tags = Array.isArray(t.tags) ? t.tags : [];
        out.set(id, {
          verified: tags.includes("verified") || tags.includes("strict"),
          sus: !!t.audit?.isSus,
          top: Number(t.audit?.topHoldersPercentage),
          price: Number(t.usdPrice) || 0,
          // the real money side of its pools against its market cap (not for a coin still on a launch curve)
          backed: t.liquidity != null && Number(t.mcap) >= 100000 && !(t.launchpad && !t.graduatedPool) ? Number(t.liquidity) / Number(t.mcap) : null,
          // money left in all its pools (not for a coin still on a launch curve, whose SOL is read on-chain)
          liq: t.liquidity != null && !(t.launchpad && !t.graduatedPool) ? Number(t.liquidity) : null,
          born: Date.parse(t.firstPool?.createdAt || t.createdAt || "") || 0,
        });
      }
    } catch {}
  }
  return out;
}

function decide(addr, mv, jv) {
  if (mv?.notToken) return { ok: false, why: "not a Solana token" };
  if (mv?.gone) return { ok: false, why: "the token no longer exists on Solana" };
  const v = jv?.verified;
  if (jv?.sus) return { ok: false, why: "flagged as suspicious by Jupiter's token checks" };
  for (const t of mv?.t22 || []) if (t.hard || !v) return { ok: false, why: t.why };
  if (!v && mv?.freezeAuth) return { ok: false, why: "its creator can freeze holders' coins so they can't sell (freeze authority on)" };
  if (!v && mv?.mintAuth) return { ok: false, why: "its creator can still print unlimited new coins (mint authority on)" };
  if (!v && Number.isFinite(jv?.top) && jv.top > 60) return { ok: false, why: `the top holders own ${Math.round(jv.top)}% of the supply` };
  // same limits as coinQuality.js: under 1.5% in its first week, 0.1% later
  if (!v && jv?.liq != null && jv.liq < 300) return { ok: false, why: "its pools hold almost no money: it can't really be sold" };
  if (!v && jv?.backed != null && jv.backed < (jv.born && Date.now() - jv.born > 7 * 86400000 ? 0.001 : 0.015)) return { ok: false, why: "its market cap is only on paper: there is almost no real money in its pools" };
  return { ok: true };
}

// --- sell route: can Jupiter sell about $2 of the coin for SOL? (background, ~1 check a second) ---
async function sellCheck(addr) {
  const v = S.map.get(addr);
  if (!v || !v.ok) return;
  const price = Number(v.price) || 0;
  const dec = Number(v.decimals);
  if (!(price > 0) || !Number.isFinite(dec)) return;
  // "yes" | "no" (Jupiter answered: no route / not tradable) | null (busy or any other error: ask again later)
  const quote = async (usdAmt) => {
    const raw = BigInt(Math.max(1, Math.round((usdAmt / price) * 10 ** Math.min(dec, 12))));
    const r = await fetch(`${JUP}/swap/v1/quote?inputMint=${addr}&outputMint=${SOL_MINT}&amount=${raw}&slippageBps=500`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    if (Number(j?.outAmount) > 0) return "yes";
    return ["NO_ROUTES_FOUND", "COULD_NOT_FIND_ANY_ROUTE", "TOKEN_NOT_TRADABLE"].includes(j?.errorCode) ? "no" : null;
  };
  try {
    const at2 = await quote(2);
    if (at2 === null) return;
    const cur = S.map.get(addr) || v;
    if (at2 === "yes") {
      S.map.set(addr, { ...cur, sell: "yes", sellAt: Date.now() });
    } else {
      // can't sell $2: is there any market at all, or just almost no money in it?
      await new Promise((r) => setTimeout(r, 1100));
      const small = await quote(0.2).catch(() => null);
      const why = small === "yes" ? "its pools hold so little money that even $2 of it can't be sold" : "no market can buy it back right now, so it can't be sold";
      S.map.set(addr, { ...cur, ok: false, why, sell: "no", sellAt: Date.now(), at: Date.now() });
    }
    save();
  } catch {}
}
/** The trade robot found no way to sell this coin: its "can be sold" is taken back and tested again right now */
export async function doubtSell(mint) {
  load();
  const v = S.map.get(mint);
  if (!v?.ok) return;
  S.map.set(mint, { ...v, sell: "pending", sellAt: 0 });
  await sellCheck(mint);
}
function queueSell(addrs) {
  for (const a of addrs) if (!S.sellQ.has(a)) S.sellQ.set(a, Date.now());
  if (S.sellBusy) return;
  S.sellBusy = true;
  S.sellDone = Date.now();
  (async () => {
    while (S.sellQ.size) {
      // newest requests first: coins people are looking at now
      const a = [...S.sellQ.entries()].sort((x, y) => y[1] - x[1])[0][0];
      S.sellQ.delete(a);
      await sellCheck(a);
      S.sellDone = Date.now(); // the site doctor: a long queue is work, one that doesn't move is trouble
      await new Promise((r) => setTimeout(r, 1100));
    }
    S.sellBusy = false;
  })();
}

// items: [{ mint, price }] -> { mint: { ok, why?, sell } }
export async function checkCoins(items) {
  load();
  const now = Date.now();
  const want = new Map();
  for (const it of items || []) if (isMint(it?.mint) && !want.has(it.mint)) want.set(it.mint, Number(it.price) || 0);
  const need = [];
  for (const [a] of want) {
    const v = S.map.get(a);
    if (!v || now - (v.at || 0) > (v.ok ? (v.born && now - v.born < 86400000 ? OK_TTL_YOUNG : OK_TTL) : BAD_TTL)) need.push(a);
  }
  if (need.length) {
    const [mv, jv] = await Promise.all([readMints(need).catch(() => null), readJup(need)]);
    if (mv) {
      for (const a of need) {
        const d = decide(a, mv.get(a), jv.get(a));
        const prev = S.map.get(a);
        S.map.set(a, {
          ...d,
          at: now,
          decimals: mv.get(a)?.decimals,
          born: jv.get(a)?.born || prev?.born || 0,
          price: jv.get(a)?.price || want.get(a) || prev?.price || 0,
          sell: d.ok ? (prev?.sell === "yes" && now - (prev.sellAt || 0) < SELL_OK_TTL ? "yes" : "pending") : undefined,
          sellAt: prev?.sellAt,
        });
      }
      save();
    }
  }
  // Bonding curves that can't pay sellers (read on-chain, shared with the coin lists' curve reads;
  // a curve's state up to a minute old is fine here): failed at once instead of waiting in the sell
  // queue, and read again after 2 min (a curve that gets real buyers is shown again)
  // (every passing coin: an earlier "sellable" answer can be out of date; and unsellable coins whose
  // second chance is due, so they don't show for a moment before the queue fails them again)
  const maybe = [...want.keys()].filter((a) => {
    const v = S.map.get(a);
    return v && (v.ok || (v.sell === "no" && now - (v.sellAt || 0) > (v.curveNo ? CURVE_NO_TTL : SELL_BAD_TTL)));
  });
  if (maybe.length) {
    const [st, sol] = await Promise.all([readCurves(maybe, { ttl: 60000 }).catch(() => null), getSolUsd().catch(() => 0)]);
    for (const a of maybe) {
      const v = S.map.get(a);
      const cs = st?.get(a);
      if (curveUnsellable(cs, Number(sol) || 0)) {
        S.map.set(a, { ...v, ok: false, why: "its bonding curve holds almost no SOL to pay sellers, so it can be bought but not sold", sell: "no", sellAt: now, at: now, curveNo: true });
      } else if (v.curveNo && cs) {
        S.map.set(a, { ...v, ok: true, why: undefined, sell: "pending", curveNo: false });
      }
    }
  }
  const out = {};
  const toSell = [];
  for (const [a, price] of want) {
    const v = S.map.get(a);
    if (!v) continue; // the chain couldn't be read: unknown, the browser asks again
    if (v.ok && price > 0 && !(v.price > 0)) v.price = price;
    if (v.ok && (v.sell !== "yes" || now - (v.sellAt || 0) > SELL_OK_TTL)) toSell.push(a);
    if (!v.ok && v.sell === "no" && !v.curveNo && now - (v.sellAt || 0) > SELL_BAD_TTL) {
      // an unsellable coin gets another chance once its time is up
      S.map.set(a, { ...v, ok: true, why: undefined, sell: "pending" });
      toSell.push(a);
    }
    const cur = S.map.get(a);
    out[a] = cur.ok ? { ok: true, sell: cur.sell || "pending" } : { ok: false, why: cur.why };
  }
  if (toSell.length) queueSell(toSell);
  return out;
}

// One coin, waiting for the sell check too (used before taking a King of the Hill payment)
export async function checkCoinNow(mint, price = 0) {
  const r = (await checkCoins([{ mint, price }]))[mint];
  if (!r || !r.ok || r.sell === "yes") return r || null;
  await sellCheck(mint);
  const v = S.map.get(mint);
  return v ? (v.ok ? { ok: true, sell: v.sell || "pending" } : { ok: false, why: v.why }) : r;
}
