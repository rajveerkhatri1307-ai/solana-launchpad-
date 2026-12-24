import { NextResponse } from "next/server";
import { pickTradingPool } from "../../pickPool";
import { freshTrades, ageFor } from "../tradeStore";

export const dynamic = "force-dynamic";

// Checks the price and 24h gain the coin table shows against independent real sources:
//   1. DexScreener: every pool of the coin (token-pairs), the one trading most right now
//   2. pump.fun: the newest real trades in that same pool (execution prices)
//   3. GeckoTerminal: its own token price and 24h change (through the shared gtGate cache)
// A figure counts as verified when two sources agree. Nothing is estimated: a source with no
// answer is left out, and a coin no source can confirm is reported as such.

const DEX = "https://api.dexscreener.com";
const GT = "https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price";
const PRICE_TOL = 0.03; // two prices within 3% agree (sources refresh seconds apart)
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const cache = new Map(); // key -> { ts, value }
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < ttl) return hit.value;
  if (hit?.pending) return hit.pending;
  const pending = fn()
    .then((value) => {
      cache.set(key, { ts: Date.now(), value });
      return value;
    })
    .catch(() => {
      // Source refused or timed out: no answer (an older one would confirm an old price)
      cache.delete(key);
      return null;
    });
  cache.set(key, { ...(hit || { ts: 0 }), pending });
  if (cache.size > 4000) cache.delete(cache.keys().next().value);
  return pending;
}

const getJson = async (url, headers = {}, ms = 6000) => {
  const r = await fetch(url, { headers: { Accept: "application/json", ...headers }, cache: "no-store", signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

async function dexPool(mint) {
  return cached(`dex:${mint}`, 8000, async () => {
    const pairs = await getJson(`${DEX}/token-pairs/v1/solana/${mint}`);
    const list = Array.isArray(pairs) ? pairs : [];
    const p = pickTradingPool(list, mint);
    if (!p || !(num(p.priceUsd) > 0)) return null;
    // The coin's first pool (its bonding curve, for a pump.fun coin) dates the coin. A pool that
    // opened later and less than 24h ago (e.g. after graduation) measures its "24h" change from
    // its own opening price, which is not the coin's 24h change.
    const first = Math.min(...list.filter((x) => x.baseToken?.address === mint && x.pairCreatedAt).map((x) => Number(x.pairCreatedAt)));
    const opened = Number(p.pairCreatedAt || 0);
    const poolNot24h = opened > 0 && Date.now() - opened < 24 * 3600000 && Number.isFinite(first) && opened - first > 10 * 60000;
    return {
      poolNot24h,
      price: num(p.priceUsd),
      h24: num(p.priceChange?.h24),
      h1: num(p.priceChange?.h1),
      mcap: num(p.marketCap) || num(p.fdv),
      liq: num(p.liquidity?.usd),
      vol: num(p.volume?.h24),
      pool: p.pairAddress,
      dexId: p.dexId,
      onCurve: p.dexId === "pumpfun",
    };
  });
}

// pump.fun's feed of real on-chain trades (it covers pump.fun coins in every pool they trade in:
// curve, PumpSwap, Raydium, Meteora). Newest trade of at least $1 (dust trades can print odd
// prices); `samePool` says whether it happened in the pool DexScreener picked.
// Read from the server's shared trade store (api/tradeStore.js), the same trades the charts and the
// trade tape use, so this check costs pump.fun no extra reads; newest first, in pump.fun's own shape
async function pumpTrades(mint) {
  const c = await freshTrades(mint, { prio: "line", maxAgeMs: ageFor(8000) }).catch(() => null);
  const list = c?.trades || [];
  const out = [];
  for (let i = list.length - 1; i >= 0 && out.length < 30; i--) {
    const t = list[i];
    out.push({ priceUsd: t.price, valueUsd: t.usd, blockTimeMs: t.ms, pool: { address: t.pool }, venue: t.venue });
  }
  return out;
}
// The price real trades are setting now: the median of the newest trades (up to 3, of $1 or
// more, in one pool, within 10 seconds of the newest), so one big trade's slippage doesn't set
// it and a fast move isn't averaged with older prices
// DexScreener names a bonding curve by its own pair address and pump.fun by the curve account, so
// a curve is matched by venue ("pump"); PumpSwap, Raydium and Meteora pools by address
function lastTrade(trades, pool, dexId) {
  const ok = (x) => num(x.priceUsd) > 0 && num(x.valueUsd) >= 1;
  const mine = (x) => x.pool?.address === pool || (dexId === "pumpfun" && x.venue === "pump");
  const inPool = pool ? trades.filter((x) => ok(x) && mine(x)) : [];
  const samePool = inPool.length > 0;
  const src = samePool ? inPool : trades.filter(ok);
  if (!src.length) return null;
  const newest = Number(src[0].blockTimeMs || 0);
  const recent = src.filter((x) => (x.pool?.address === src[0].pool?.address || x.venue === src[0].venue && x.venue === "pump") && newest - Number(x.blockTimeMs || 0) <= 10000).slice(0, 3);
  const ps = recent.map((x) => num(x.priceUsd)).sort((a, b) => a - b);
  const mid = ps.length % 2 ? ps[(ps.length - 1) / 2] : (ps[ps.length / 2 - 1] + ps[ps.length / 2]) / 2;
  return { price: mid, n: ps.length, ageMs: Date.now() - newest, samePool, venue: src[0].venue };
}

async function gtPrices(mints) {
  const key = `gt:${[...mints].sort().join(",")}`;
  return cached(key, 30000, async () => {
    const d = await getJson(`${GT}/${mints.join(",")}?include_24hr_price_change=true`, {}, 5000);
    const a = d?.data?.attributes || {};
    const lower = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k.toLowerCase(), v]));
    return { prices: lower(a.token_prices), h24: lower(a.h24_price_change_percentage) };
  });
}

const near = (a, b) => a > 0 && b > 0 && Math.abs(a / b - 1) <= PRICE_TOL;
const gainsAgree = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(5, Math.abs(a) * 0.15);

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const shown = new Map();
  for (const c of Array.isArray(body?.coins) ? body.coins : []) {
    if (c && MINT_RE.test(String(c.mint)) && !shown.has(c.mint)) shown.set(c.mint, c);
    if (shown.size >= 30) break;
  }
  const mints = [...shown.keys()];
  if (!mints.length) return NextResponse.json({ results: {} });

  const gtP = gtPrices(mints).catch(() => null);
  const results = {};
  const queue = [...mints];
  const worker = async () => {
    while (queue.length) {
      const mint = queue.shift();
      const [dex, trades] = await Promise.all([dexPool(mint).catch(() => null), pumpTrades(mint).catch(() => [])]);
      results[mint] = { dex, pump: lastTrade(trades || [], dex?.pool, dex?.dexId) };
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const gt = await gtP;

  const out = {};
  for (const mint of mints) {
    const { dex, pump } = results[mint] || {};
    const gtPrice = num(gt?.prices?.[mint.toLowerCase()]);
    const gtH24 = num(gt?.h24?.[mint.toLowerCase()]);
    // A trade in the same pool within 30 min describes the price now; a trade in another pool
    // only within 2 min (the coin may trade at a different price elsewhere)
    const pumpPrice = pump && pump.ageMs < (pump.samePool ? 30 * 60000 : 2 * 60000) ? pump.price : null;
    // A real trade in DexScreener's own pool in the last 3 minutes outranks DexScreener's figure
    // (its pool price can lag the chain)
    const freshTrade = pump && pump.samePool && pump.n >= 2 && pump.ageMs < 3 * 60000 ? pump.price : null;

    const sources = {};
    if (dex) sources.dex = dex.price;
    if (pumpPrice) sources.pump = pumpPrice;
    if (gtPrice) sources.gt = gtPrice;

    let price = null;
    let status = "unverified";
    // On a bonding curve a trade's price is its average fill (slippage included) while the curve
    // quotes the spot price, so trades there agree within 5%
    const confirmers = [pumpPrice, gtPrice].filter((p) => near(p, dex?.price) || (dex?.onCurve && p > 0 && Math.abs(p / dex.price - 1) <= 0.05));
    if (dex && confirmers.length) {
      price = dex.price;
      status = "verified";
    } else if (dex && freshTrade && Math.abs(freshTrade / dex.price - 1) > (dex.onCurve ? 0.05 : PRICE_TOL) && (!gtPrice || near(gtPrice, freshTrade) || !near(gtPrice, dex.price))) {
      // DexScreener's pool price is behind the trades happening in that very pool
      price = freshTrade;
      status = "verified";
    } else if (pumpPrice && gtPrice && near(pumpPrice, gtPrice)) {
      // DexScreener disagrees with two sources that agree with each other: trust the real trades
      price = pumpPrice;
      status = "verified";
    } else if (dex && pumpPrice == null && gtPrice == null) {
      price = dex.price;
      status = "single";
    } else if (dex) {
      // Sources disagree (one pool refreshed later than another): DexScreener's pool, flagged
      price = dex.price;
      status = "conflict";
    } else if (pumpPrice) {
      price = pumpPrice;
      status = "single";
    }

    // DexScreener's 24h change is measured from its pool price 24h ago; when the price now comes
    // from fresher real trades, the change is measured from that same reference price
    const young = !!dex?.poolNot24h; // the pool's figures don't cover 24h of the coin
    // GeckoTerminal's 24h change alone can't be checked against the coin's age: not used alone
    let h24 = young ? null : dex?.h24 ?? null;
    if (!young && dex?.h24 != null && dex.h24 > -100 && price > 0 && dex.price > 0 && price !== dex.price) {
      h24 = Number(((price / (dex.price / (1 + dex.h24 / 100)) - 1) * 100).toFixed(2));
    }
    const h24Status = young ? "pool-under-24h" : dex?.h24 != null && gtH24 != null ? (gainsAgree(dex.h24, gtH24) ? "verified" : "conflict") : h24 != null ? "single" : "unknown";

    const s = shown.get(mint);
    const shownPrice = num(s?.price);
    const shownH24 = num(s?.h24);
    out[mint] = {
      price,
      h24,
      h1: dex?.h1 != null && dex.h1 > -100 && price > 0 && dex.price > 0 ? Number(((price / (dex.price / (1 + dex.h1 / 100)) - 1) * 100).toFixed(2)) : null,
      mcap: dex?.mcap && dex.price && price ? (dex.mcap * price) / dex.price : null,
      liq: dex?.liq ?? null,
      vol: dex?.vol ?? null,
      onCurve: dex?.onCurve ?? null,
      pool: dex?.pool || null,
      dexPrice: dex?.price ?? null,
      // the lowest and highest price any source reports right now
      low: Object.values(sources).length ? Math.min(...Object.values(sources)) : null,
      high: Object.values(sources).length ? Math.max(...Object.values(sources)) : null,
      status,
      h24Status,
      sources,
      gtH24,
      priceOffPct: shownPrice > 0 && price > 0 ? Number(((shownPrice / price - 1) * 100).toFixed(2)) : null,
      h24OffPts: shownH24 != null && h24 != null ? Number((shownH24 - h24).toFixed(2)) : null,
    };
  }
  return NextResponse.json({ checkedAt: Date.now(), results: out }, { headers: { "Cache-Control": "no-store" } });
}
