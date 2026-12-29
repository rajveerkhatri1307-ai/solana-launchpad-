// pump.fun bonding curves read on-chain (curve account: 8-byte discriminator, u64 virtual token
// reserves @8, u64 virtual quote reserves @16, u64 real token @24, u64 real quote @32, u64 supply @40,
// bool complete @48, creator @49..81, Mayhem flag @81, quote mint @83..115 (all zeros = SOL; byte 82 is another flag)).
// Up to 100 coins per RPC call.
// - finishedCurves(): coins that graduated. DexScreener/GeckoTerminal keep listing a finished curve
//   at its frozen pre-graduation price, so such a coin is priced from its real pool instead.
// - applyCurveTruth(): coin-list rows of coins still on a SOL curve get the curve's exact spot price
//   (pool lists can lag minutes behind); rows quoting a finished curve are dropped.
// Graduation is permanent and remembered; open curves are re-read after 5 s.
import { PublicKey } from "@solana/web3.js";
import { withRpc } from "./solanaRpc";
import { getSolUsd } from "./solUsd";
import { pickTradingPool } from "../pickPool";

// Every pool of one coin (DexScreener token-pairs), cached 2 min
const POOLS = new Map();
export async function poolsOf(mint) {
  const hit = POOLS.get(mint);
  if (hit && Date.now() - hit.at < 120000) return hit.pairs;
  let pairs = [];
  try {
    const r = await fetch(`https://${["api", "dexscreener", "com"].join(".")}/token-pairs/v1/solana/${mint}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (r.ok) pairs = (await r.json()) || [];
  } catch {}
  if (!Array.isArray(pairs)) pairs = hit?.pairs || [];
  if (POOLS.size > 3000) POOLS.clear();
  POOLS.set(mint, { at: Date.now(), pairs });
  return pairs;
}

const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const STATE = new Map(); // mint -> { at, complete, priceSol|null, supply, pda, solQuote, vSol, vTok, realSol, slot }
const NONE = new Map(); // mint -> time it had no curve account (not a pump.fun coin)
const OPEN_TTL = 5000;
// RPC calls in the last minute, in two budgets: "live" = prices of coins on visitors' screens (the price
// robot, the per-second feed), "list" = coin lists and safety checks. Past 2/3 of its budget a kind
// re-reads open curves at most every 5 s; past the budget it serves cached states (live: up to 15 s,
// list: up to 60 s old). Each call reads up to 100 curves; the site's Helius RPC answers first.
const CALLS = { live: [], list: [] };
const MAX_CALLS = { live: 60, list: 30 };
const PENDING = new Map(); // mint -> the read in flight (a second caller waits for it)
const callsLastMinute = (kind) => {
  const t = Date.now() - 60000;
  const a = CALLS[kind] || CALLS.list;
  while (a.length && a[0] < t) a.shift();
  return a.length;
};

const u64 = (b, o) => Number(b.readBigUInt64LE(o));

export function curvePda(mint) {
  try {
    return PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"), new PublicKey(mint).toBuffer()], PUMP_PROGRAM_ID)[0];
  } catch {
    return null;
  }
}

// mint -> curve state for the given mints (only those with a curve account). An RPC failure
// leaves them out (unknown), never invents an answer. ttl: how old an open curve's state may be
// (the price robot asks 2.5 s for coins on screen); over the call budget, states up to 30 s old serve.
export async function readCurves(mints, { ttl = OPEN_TTL, prio = "list" } = {}) {
  const kind = prio === "live" ? "live" : "list";
  const now = Date.now();
  const ask = [];
  const waits = new Set();
  const used = callsLastMinute(kind);
  const max = MAX_CALLS[kind];
  const maxAge = used >= max ? Math.max(ttl, kind === "live" ? 15000 : 60000) : used >= (max * 2) / 3 ? Math.max(ttl, 5000) : ttl;
  for (const m of new Set(mints)) {
    const s = STATE.get(m);
    if (s && (s.complete || now - s.at < maxAge)) continue;
    if (now - (NONE.get(m) || 0) < 600000) continue;
    if (PENDING.has(m)) {
      waits.add(PENDING.get(m));
      continue;
    }
    const pda = curvePda(m);
    if (pda) ask.push([m, pda]);
  }
  const parts = [];
  for (let i = 0; i < ask.length; i += 100) parts.push(ask.slice(i, i + 100));
  const job = Promise.all(
    parts.map(async (part) => {
      try {
        CALLS[kind].push(Date.now());
        // with the slot it was read at: the visitor's browser follows the same accounts live and never lets
        // an older state replace a newer one
        const res = await withRpc((c) => c.getMultipleAccountsInfoAndContext(part.map(([, p]) => p)));
        const slot = Number(res?.context?.slot) || 0;
        const infos = Array.isArray(res?.value) ? res.value : [];
        infos.forEach((info, k) => {
          const m = part[k][0];
          const d = info?.data ? Buffer.from(info.data) : null;
          if (!d || d.length < 49 || !info.owner?.equals?.(PUMP_PROGRAM_ID)) return NONE.set(m, now);
          const complete = d[48] === 1;
          const solQuote = d.length < 115 || d.subarray(83, 115).every((x) => x === 0);
          const vTok = u64(d, 8) / 1e6;
          const vSol = u64(d, 16) / 1e9;
          // real SOL the curve holds (what sellers can get out): liquidity = real SOL x 2, like pools
          const realSol = solQuote ? u64(d, 32) / 1e9 : null;
          const realTok = u64(d, 24) / 1e6;
          // byte 81 (after the creator key): pump.fun's Mayhem mode, whose curves keep no real SOL
          const mayhem = d.length > 81 && d[81] === 1;
          STATE.set(m, { at: Date.now(), complete, solQuote, vSol, vTok, realSol, realTok, mayhem, priceSol: !complete && solQuote && vTok > 0 && vSol > 0 ? vSol / vTok : null, supply: u64(d, 40) / 1e6 || 1e9, pda: part[k][1].toBase58(), slot });
        });
      } catch {}
    })
  );
  for (const [m] of ask) PENDING.set(m, job);
  try {
    await Promise.all([job, ...waits]);
  } finally {
    for (const [m] of ask) if (PENDING.get(m) === job) PENDING.delete(m);
  }
  if (STATE.size > 30000) for (const [m, s] of STATE) if (!s.complete) STATE.delete(m);
  if (NONE.size > 30000) NONE.clear();
  const out = new Map();
  for (const m of mints) if (STATE.has(m)) out.set(m, STATE.get(m));
  return out;
}

// The last state read for a coin's curve (no RPC call), or null
export const peekCurve = (mint) => STATE.get(mint) || null;

/** A curve state read from the chain's own launch record (the new-coin robot hears pump.fun's launch and first
 *  trades in the transaction's logs): kept like a read, unless a newer one (by slot) is already here. */
export function seedCurve(mint, st) {
  const old = STATE.get(mint);
  if (!st || !(st.vTok > 0) || !(st.vSol > 0)) return;
  if (old && (old.complete || Number(old.slot || 0) >= Number(st.slot || 0))) return;
  STATE.set(mint, {
    at: Date.now(),
    complete: false,
    solQuote: true,
    vSol: st.vSol,
    vTok: st.vTok,
    realSol: st.realSol,
    realTok: st.realTok,
    mayhem: Boolean(st.mayhem),
    priceSol: st.vSol / st.vTok,
    supply: st.supply || 1e9,
    pda: st.pda || null,
    slot: Number(st.slot) || 0,
  });
}

// A live SOL curve that can't pay sellers: coins have been bought out of it (or it is a Mayhem-mode
// curve) but the real SOL it holds can't pay for a $2 sell (the site's sell test), so sells fail
// (Jupiter finds no route). Buy-only = honeypot. A new curve nobody bought from yet is left alone.
const INIT_REAL_TOK = 793100000; // a new pump.fun curve's real coin reserve
const INIT_V_TOK = 1073000000;
export function curveUnsellable(st, solUsd = 0) {
  if (!st || st.complete || !st.solQuote || st.realSol == null) return false;
  const bought = Boolean(st.mayhem) || (st.realTok > 0 && st.realTok < INIT_REAL_TOK - 0.5) || (st.vTok > 0 && st.vTok < INIT_V_TOK - 0.5);
  if (!bought) return false;
  return st.realSol < (solUsd > 0 ? 2 / solUsd : 0.01);
}
// True when the coin is known to have no pump.fun curve (checked in the last 10 min)
export const noCurve = (mint) => Date.now() - (NONE.get(mint) || 0) < 600000;
export const curveReads = () => {
  const live = callsLastMinute("live");
  const list = callsLastMinute("list");
  return { callsLastMinute: live + list, live, list, maxPerMinute: MAX_CALLS.live + MAX_CALLS.list, known: STATE.size };
};

export async function finishedCurves(mints) {
  const st = await readCurves(mints);
  return new Set(mints.filter((m) => st.get(m)?.complete));
}

const rebase = (h, oldP, newP) => (h == null || !(h > -100) || !(oldP > 0) ? h ?? null : Number(((newP / (oldP / (1 + h / 100)) - 1) * 100).toFixed(2)));

// A % change over a window longer than the coin's life is its change since its first trade: the coin
// had no price before, so that IS its real change over the window (pump.fun, Jupiter and DexScreener
// all report it that way, and the table tags it with the coin's age). It is kept only when the row's
// figures start at the coin's first trading: a coin-level source (`lifeStart`: pump.fun's or
// Jupiter's own figures) or a bonding curve (opened with the coin). A pool that opened after the coin
// was already trading (e.g. its post-graduation pool) measures from its own opening, which is not the
// coin's change: that figure is "—" (null), like every missing figure.
const WINDOWS = [["m5", 5 * 60000], ["h1", 3600000], ["h6", 6 * 3600000], ["h24", 24 * 3600000]];
export function gateByAge(c) {
  const t = c?.createdAt == null ? NaN : typeof c.createdAt === "number" ? (c.createdAt < 1e12 ? c.createdAt * 1000 : c.createdAt) : Date.parse(c.createdAt);
  if (!Number.isFinite(t) || !c.priceChange) return c;
  const age = Date.now() - t;
  if (age >= 24 * 3600000 || c.lifeStart || c.onCurve) return c;
  const pc = { ...c.priceChange };
  let changed = false;
  for (const [k, ms] of WINDOWS) if (age < ms && pc[k] != null) (pc[k] = null), (changed = true);
  return changed ? { ...c, priceChange: pc } : c;
}

// rows: coin-list rows (DexScreener shape). Returns the rows to serve.
export async function applyCurveTruth(rows) {
  rows = rows.map(gateByAge);
  const sol = rows.filter((c) => (c.chainId || "solana") === "solana" && c.baseToken?.address);
  const st = await readCurves(sol.map((c) => c.baseToken.address));
  if (!st.size) return rows;
  let solUsd = 0;
  try {
    solUsd = Number(await getSolUsd()) || 0;
  } catch {}
  // Graduated coins: the row is priced from the coin's most-traded real pool (pickPool.js rule), so a
  // stale or empty pool a list picked up never sets the price. Up to 200 coins, 20 lookups at a time
  // (each coin's pools are cached 2 min, shared by both coin-list routes).
  const grads = rows
    .filter((c) => st.get(c.baseToken?.address)?.complete)
    .sort((a, b) => Number(b.marketCap || 0) - Number(a.marketCap || 0))
    .map((c) => c.baseToken.address);
  const real = new Map();
  const todo = [...new Set(grads)].slice(0, 200);
  for (let i = 0; i < todo.length; i += 20) {
    await Promise.all(todo.slice(i, i + 20).map(async (m) => {
      const p = pickTradingPool((await poolsOf(m)).filter((x) => x.dexId !== "pumpfun"), m);
      if (p && Number(p.priceUsd) > 0) real.set(m, p);
    }));
  }
  const fromPool = (c, p) => {
    const t = (x) => (x == null ? NaN : typeof x === "number" ? (x < 1e12 ? x * 1000 : x) : Date.parse(x));
    const opened = Number(p.pairCreatedAt || 0);
    const first = Math.min(t(c.createdAt), opened || Infinity);
    const age = Date.now() - opened;
    // a pool opened well after the coin (at graduation) doesn't give the coin's change over a longer window
    const late = opened > 0 && Number.isFinite(first) && opened - first > 10 * 60000;
    const pc = p.priceChange || {};
    const g = (k, ms) => (late && age < ms ? null : pc[k] ?? null);
    return {
      ...c,
      dexId: p.dexId || c.dexId,
      onCurve: false,
      pairAddress: p.pairAddress,
      priceUsd: Number(p.priceUsd),
      priceChange: { m5: g("m5", 5 * 60000), h1: g("h1", 3600000), h6: g("h6", 6 * 3600000), h24: g("h24", 24 * 3600000) },
      liquidity: { usd: p.liquidity?.usd ?? null },
      volume: { ...(c.volume || {}), h24: p.volume?.h24 ?? c.volume?.h24 ?? null },
      txns: p.txns || c.txns,
      marketCap: Number(p.marketCap || p.fdv || 0) || c.marketCap,
      createdAt: Number.isFinite(first) ? first : c.createdAt,
    };
  };
  const out = [];
  for (const c of rows) {
    const s = st.get(c.baseToken?.address);
    if (!s) {
      out.push(c);
      continue;
    }
    // DexScreener's pair address for a pump.fun curve is the curve account itself
    const curveRow = c.onCurve || c.dexId === "pumpfun" || c.dexId === "pump-fun" || c.pairAddress === s.pda;
    if (s.complete) {
      const p = real.get(c.baseToken.address);
      // The list's own figures are fresher (pools are cached 2 min): they stay unless they come from a
      // finished curve, a pool under $500, or are >20% away from the coin's most-traded pool
      const off = p ? Math.abs(Number(c.priceUsd) / Number(p.priceUsd) - 1) : 0;
      const weak = c.pairAddress !== p?.pairAddress && Number(c.liquidity?.usd ?? 0) < 500;
      if (p && (curveRow || weak || off > 0.2)) out.push(gateByAge(fromPool(c, p)));
      else if (p) out.push(c);
      else if (!curveRow) out.push(c); // a real pool's figures; a finished curve's frozen ones are dropped
      continue;
    }
    if (!(s.priceSol > 0) || !(solUsd > 0)) {
      out.push(c);
      continue;
    }
    const p = s.priceSol * solUsd;
    const old = Number(c.priceUsd) || 0;
    const pc = c.priceChange || {};
    out.push({
      ...c,
      onCurve: true,
      dexId: "pumpfun",
      priceUsd: p,
      marketCap: Math.round(p * s.supply),
      ...(s.realSol != null ? { liquidity: { usd: Math.round(s.realSol * solUsd * 2) } } : {}),
      priceChange: { m5: rebase(pc.m5, old, p), h1: rebase(pc.h1, old, p), h6: rebase(pc.h6, old, p), h24: rebase(pc.h24, old, p) },
      curveSeenAt: Date.now(),
    });
  }
  return out;
}
