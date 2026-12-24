// pump.fun bonding curves read on-chain (curve account: 8-byte discriminator, u64 virtual token
// reserves @8, u64 virtual quote reserves @16, u64 real token @24, u64 real quote @32, u64 supply @40,
// bool complete @48, quote mint @82..114 (all zeros = SOL)). Up to 100 coins per RPC call.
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
const STATE = new Map(); // mint -> { at, complete, priceSol|null, supply, pda }
const NONE = new Map(); // mint -> time it had no curve account (not a pump.fun coin)
const OPEN_TTL = 5000;

const u64 = (b, o) => Number(b.readBigUInt64LE(o));

export function curvePda(mint) {
  try {
    return PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"), new PublicKey(mint).toBuffer()], PUMP_PROGRAM_ID)[0];
  } catch {
    return null;
  }
}

// mint -> curve state for the given mints (only those with a curve account). An RPC failure
// leaves them out (unknown), never invents an answer.
export async function readCurves(mints) {
  const now = Date.now();
  const ask = [];
  for (const m of new Set(mints)) {
    const s = STATE.get(m);
    if (s && (s.complete || now - s.at < OPEN_TTL)) continue;
    if (now - (NONE.get(m) || 0) < 600000) continue;
    const pda = curvePda(m);
    if (pda) ask.push([m, pda]);
  }
  const parts = [];
  for (let i = 0; i < ask.length; i += 100) parts.push(ask.slice(i, i + 100));
  await Promise.all(
    parts.map(async (part) => {
      try {
        const infos = await withRpc((c) => c.getMultipleAccountsInfo(part.map(([, p]) => p)));
        infos.forEach((info, k) => {
          const m = part[k][0];
          const d = info?.data ? Buffer.from(info.data) : null;
          if (!d || d.length < 49 || !info.owner?.equals?.(PUMP_PROGRAM_ID)) return NONE.set(m, now);
          const complete = d[48] === 1;
          const solQuote = d.length < 114 || d.subarray(82, 114).every((x) => x === 0);
          const vTok = u64(d, 8) / 1e6;
          const vSol = u64(d, 16) / 1e9;
          STATE.set(m, { at: now, complete, priceSol: !complete && solQuote && vTok > 0 && vSol > 0 ? vSol / vTok : null, supply: u64(d, 40) / 1e6 || 1e9, pda: part[k][1].toBase58() });
        });
      } catch {}
    })
  );
  if (STATE.size > 30000) for (const [m, s] of STATE) if (!s.complete) STATE.delete(m);
  if (NONE.size > 30000) NONE.clear();
  const out = new Map();
  for (const m of mints) if (STATE.has(m)) out.set(m, STATE.get(m));
  return out;
}

export async function finishedCurves(mints) {
  const st = await readCurves(mints);
  return new Set(mints.filter((m) => st.get(m)?.complete));
}

const rebase = (h, oldP, newP) => (h == null || !(h > -100) || !(oldP > 0) ? h ?? null : Number(((newP / (oldP / (1 + h / 100)) - 1) * 100).toFixed(2)));

// A % change over a window longer than the pool's life is the change since launch, not that
// window's change: it is shown as "—" (null), like every missing figure.
const WINDOWS = [["m5", 5 * 60000], ["h1", 3600000], ["h6", 6 * 3600000], ["h24", 24 * 3600000]];
export function gateByAge(c) {
  const t = c?.createdAt == null ? NaN : typeof c.createdAt === "number" ? (c.createdAt < 1e12 ? c.createdAt * 1000 : c.createdAt) : Date.parse(c.createdAt);
  if (!Number.isFinite(t) || !c.priceChange) return c;
  const age = Date.now() - t;
  if (age >= 24 * 3600000) return c;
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
      priceChange: { m5: rebase(pc.m5, old, p), h1: rebase(pc.h1, old, p), h6: rebase(pc.h6, old, p), h24: rebase(pc.h24, old, p) },
      curveSeenAt: Date.now(),
    });
  }
  return out;
}
