// Real trades of pump.fun coins (bonding curve and PumpSwap), kept per coin and shared by the coin
// charts (/api/chart-candles) and the chart robot (chartBot.js). Kept on globalThis: each API route
// and instrumentation.js get their own copy of this module.
//
// A coin's newest trades are read again only when asked (at most every few seconds) and only until
// they meet the trades already kept (one page for a quiet coin); older pages are read back once, in
// the background. pump.fun serves only the newest 5 pages (500 trades) without a login (page 6
// answers 401), and keeps about two weeks of trades: a coin watched for a while collects more than
// 500 here, up to MAX_TRADES. Each trade keeps pump.fun's own USD price, its pool and its order on
// the chain. Reads go through the pump.fun gate (src/pumpGate.js) with a priority.
import { buildCandlesFromRealTrades } from "../tradeCandles";
import { curvePda } from "./curveState";
import { inTradeFeed } from "./feedCoins";

import { noteTraders } from "./walletNames";
const PF = "https://frontend-api-v3.pump.fun/trades/solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/";
const HEAD = { Accept: "application/json", Origin: "https://pump.fun", Referer: "https://pump.fun/", "User-Agent": "Mozilla/5.0" };
const MAX_TRADES = 3000;
const MAX_PAGES = 5; // deepest page pump.fun serves without a login
const MAX_COINS = 160;
const NOT_IN_FEED_MS = 30 * 60000;

const S = (globalThis.__prTradeStore ||= {
  coins: new Map(), // mint -> coin entry
  none: new Map(), // mint -> when pump.fun's feed had no trades for it
  stats: { newestReads: 0, olderReads: 0, added: 0, failed: 0, restarts: 0 },
});

// chain order: time, then block, then position in the block
const cmp = (a, b) => a.ms - b.ms || a.block - b.block || a.seq - b.seq;

function rowOf(t) {
  const ms = Number(t?.blockTimeMs || 0);
  const price = Number(t?.priceUsd);
  if (!(ms > 0) || !(price > 0) || !Number.isFinite(price)) return null;
  const ev = Number(t?.eventIndex || 0);
  return {
    k: `${t?.txId || ms}:${t?.legIndex ?? 0}:${ev}`,
    ms,
    block: Number(t?.blockId || 0),
    seq: Number(t?.txIndex || 0) * 10000 + Math.min(ev, 9999),
    time: Math.floor(ms / 1000),
    price,
    usd: Math.max(0, Number(t?.valueUsd) || 0),
    venue: String(t?.venue || ""),
    pool: String(t?.pool?.address || ""),
    // for the live trade tape: b = buy, s = sell, and the coin amount
    side: t?.side === "buy" ? "b" : "s",
    tokens: Number(t?.baseAmount?.raw || 0) / 10 ** Number(t?.baseAmount?.decimals ?? 6) || 0,
  };
}

async function readPage(mint, cursor, prio) {
  const url = `${PF}${encodeURIComponent(mint)}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  const r = await fetch(url, { headers: { ...HEAD, "x-pr-prio": prio }, cache: "no-store", signal: AbortSignal.timeout(7000) }).catch(() => null);
  if (!r || !r.ok) return r && r.status >= 400 && r.status < 500 && r.status !== 429 ? { refused: r.status } : null;
  const j = await r.json().catch(() => null);
  if (!j || !Array.isArray(j.trades)) return null;
  noteTraders(j.trades); // traders' own pump.fun names, for holder lists
  return { rows: j.trades.map(rowOf).filter(Boolean), cursor: String(j.cursor || ""), more: Boolean(j.cursor) && j.trades.length >= 100 };
}

function coinOf(mint) {
  let c = S.coins.get(mint);
  if (!c) {
    // pages: how deep the read back has gone (pump.fun stops at 5); limited: it refused to go further
    c = { mint, trades: [], keys: new Set(), back: "", pages: 0, done: false, limited: false, capped: false, ts: 0, used: Date.now(), busy: null, deep: null };
    S.coins.set(mint, c);
    if (S.coins.size > MAX_COINS) {
      // forget the coin nobody asked about for the longest
      let old = null;
      for (const x of S.coins.values()) if (!x.busy && !x.deep && (!old || x.used < old.used)) old = x;
      if (old) S.coins.delete(old.mint);
    }
  }
  return c;
}

function merge(c, rows) {
  let added = 0;
  for (const t of rows) {
    if (c.keys.has(t.k)) continue;
    c.keys.add(t.k);
    c.trades.push(t);
    added++;
  }
  if (added) {
    c.trades.sort(cmp);
    if (c.trades.length > MAX_TRADES) {
      for (const d of c.trades.splice(0, c.trades.length - MAX_TRADES)) c.keys.delete(d.k);
      c.capped = true;
    }
    S.stats.added += added;
  }
  return added;
}

async function readNewest(c, prio) {
  const known = c.trades.length ? c.trades[c.trades.length - 1] : null;
  const got = [];
  let cursor = "";
  let met = !known;
  let more = false;
  for (let page = 0; page < (known ? 5 : 1); page++) {
    const p = await readPage(c.mint, cursor, prio);
    if (!p || p.refused) {
      S.stats.failed++;
      if (!got.length) return false;
      break;
    }
    S.stats.newestReads++;
    got.push(...p.rows);
    more = p.more;
    cursor = p.cursor;
    if (!p.more || (known && p.rows.some((t) => cmp(t, known) <= 0))) {
      met = true;
      break;
    }
  }
  if (!known && !got.length) {
    S.none.set(c.mint, Date.now());
    while (S.none.size > 5000) S.none.delete(S.none.keys().next().value);
    c.ts = Date.now();
    return true;
  }
  if (!known) {
    // first read: one page now, earlier pages follow in the background
    c.back = more ? cursor : "";
    c.pages = 1;
    c.done = !more;
  } else if (!met) {
    // over 500 trades since the last read: start again from the newest, so no hole is hidden
    c.trades = [];
    c.keys = new Set();
    c.back = more ? cursor : "";
    c.pages = MAX_PAGES;
    c.done = !more;
    c.limited = more;
    c.capped = false;
    S.stats.restarts++;
  }
  merge(c, got);
  c.ts = Date.now();
  return true;
}

// The coin's newest trades, read again when the kept ones are older than maxAgeMs
const PRIO_RANK = { back: 0, line: 1, warm: 2, chart: 3 };

export async function freshTrades(mint, { prio = "chart", maxAgeMs = 5000 } = {}) {
  const c = coinOf(mint);
  c.used = Date.now();
  if (c.ts && Date.now() - c.ts < maxAgeMs) return c;
  if (!c.trades.length && Date.now() - (S.none.get(mint) || 0) < NOT_IN_FEED_MS) return c;
  for (let round = 0; round < 2; round++) {
    if (!c.busy) {
      c.busyPrio = prio;
      c.busy = readNewest(c, prio).finally(() => (c.busy = null));
    }
    const waited = c.busyPrio;
    await c.busy;
    // the read we waited for was a less urgent one the gate turned away: an urgent caller (an
    // opened chart) tries once more with its own priority
    if (Date.now() - c.ts < maxAgeMs || (PRIO_RANK[prio] ?? 0) <= (PRIO_RANK[waited] ?? 0)) break;
  }
  return c;
}

// Earlier trades, read back `pages` pages from where the last read stopped (background work)
export function deepenTrades(mint, pages = 5, prio = "warm") {
  const c = S.coins.get(mint);
  if (!c || c.done || c.capped || !c.back) return Promise.resolve(c || null);
  if (c.deep) return c.deep;
  c.deep = (async () => {
    for (let i = 0; i < pages && c.back && !c.capped; i++) {
      if (c.pages >= MAX_PAGES) {
        // pump.fun serves no deeper page without a login
        c.done = true;
        c.limited = true;
        break;
      }
      const p = await readPage(mint, c.back, prio);
      if (p?.refused) {
        c.done = true;
        c.limited = true;
        break;
      }
      if (!p) {
        S.stats.failed++;
        break;
      }
      S.stats.olderReads++;
      c.pages++;
      merge(c, p.rows);
      c.back = p.more ? p.cursor : "";
      if (!p.more) c.done = true;
    }
    return c;
  })().finally(() => (c.deep = null));
  return c.deep;
}

export const tradeCoin = (mint) => S.coins.get(mint) || null;

// True when the kept trades go back to the coin's birth (born: ms), so no other source can have
// earlier history. pump.fun's feed keeps about two weeks, so an older coin never counts.
export function hasWholeLife(c, born) {
  // (another launchpad's coin has a life before PumpSwap that this feed doesn't hold)
  if (!c?.done || c.limited || !c.trades.length || !(born > 0) || !c.mint?.endsWith("pump")) return false;
  const first = c.trades[0].ms;
  return Date.now() - born < 10 * 86400000 && first - born < 2 * 3600000;
}
// How busy the pump.fun gate is: 0 = idle, 1 = paused after a 429 or at its limit. Callers re-read less
// often when it is busy, so the reads that matter (an opened chart) still get through.
export function pumpPressure() {
  const g = globalThis.__pumpGateStats?.();
  if (!g) return 0;
  if (g.pausedForMs > 0) return 1;
  return Math.min(1, g.usedLastMinute / Math.max(1, g.limitPerMin));
}
// newest trades at most this old: base when the gate is quiet, longer as it fills up
export const ageFor = (base) => {
  const p = pumpPressure();
  return p < 0.5 ? base : p < 0.8 ? base * 2 : base * 4;
};

export const inPumpFeed = (mint) => inTradeFeed(mint) || Boolean(S.coins.get(mint)?.trades?.length);

// The trades of the pool a chart shows. A coin's bonding-curve trades count for its PumpSwap pool
// (the coin moved there at graduation); another DEX's pool isn't in pump.fun's feed, so none.
export function tradesFor(c, pool) {
  const all = c?.trades || [];
  if (!all.length || !pool) return all;
  const own = all.filter((t) => t.pool === pool);
  if (own.length) {
    if (own[0].venue === "pump") return all.filter((t) => t.venue === "pump");
    return all.filter((t) => t.pool === pool || t.venue === "pump");
  }
  // The coin's bonding curve account (DexScreener's "pumpfun" pair): pump.fun's feed names its curve
  // trades with another id, so the curve's trades are matched by venue, as in the sparkline route
  if (pool === curveOf(c.mint)) return all.filter((t) => t.venue === "pump");
  return [];
}

const CURVES = new Map(); // mint -> its pump.fun bonding curve account
function curveOf(mint) {
  if (!CURVES.has(mint)) {
    CURVES.set(mint, curvePda(mint)?.toBase58() || "");
    if (CURVES.size > 4000) CURVES.delete(CURVES.keys().next().value);
  }
  return CURVES.get(mint);
}

// Candles from the kept trades. The first candle may have begun before the oldest kept trade (pump.fun
// serves only its newest 500 trades): its open, high and low aren't known, so it is left out, unless
// the trades go back to the coin's birth (born, ms) or partialOk is set (the caller merges that
// candle with another source's copy of it).
export function storeCandles(c, sec, pool, { born = 0, partialOk = false } = {}) {
  const list = tradesFor(c, pool);
  const candles = buildCandlesFromRealTrades(
    list.map((t) => ({ time: t.time, price: t.price, usd: t.usd })),
    sec
  );
  if (partialOk || !candles.length || hasWholeLife(c, born)) return candles;
  const firstSec = list[0].time;
  return candles.filter((k) => k.time > firstSec);
}

export function tradeStoreStatus() {
  let trades = 0;
  let whole = 0;
  let limited = 0;
  for (const c of S.coins.values()) {
    trades += c.trades.length;
    if (c.done && !c.limited) whole++;
    if (c.limited) limited++;
  }
  // wholeFeed: every trade pump.fun keeps for the coin; atPageLimit: the 5 pages pump.fun serves without a login
  return { coins: S.coins.size, trades, wholeFeed: whole, atPageLimit: limited, notInFeed: S.none.size, ...S.stats };
}
