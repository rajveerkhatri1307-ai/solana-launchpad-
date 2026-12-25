// Real candles for the coin charts (/api/chart-candles) and the chart robot (chartBot.js).
// The cache lives on globalThis: each API route and instrumentation.js get their own copy of this
// module, and the robot fills the same cache the charts read.
//
// Sources, all real: Binance (exchange coins, only when its price agrees with the coin's), GeckoTerminal
// candles of the coin's pool on its own chain (through the server's GeckoTerminal gate) and pump.fun's
// own trades of that pool (the shared trade store, through the pump.fun gate). Nothing is estimated,
// filled in or smoothed.
import { BINANCE_SOLANA_MINTS } from "../genuineMints";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pickTradingPool } from "../pickPool";
import { sound, doubtful, badPool } from "../feedTruth";
import { binanceJson } from "../binance";
import { cexCandles } from "./cexCoins";
import { noteFeedCoin } from "./feedCoins";
import { freshTrades, deepenTrades, storeCandles, tradeCoin, tradesFor, inPumpFeed, hasWholeLife, ageFor } from "./tradeStore";

export const TF_CONFIG = {
  "15s": { gtType: "minute", gtAgg: 1, bnInt: "1m", sec: 15 },
  "30s": { gtType: "minute", gtAgg: 1, bnInt: "1m", sec: 30 },
  "1m": { gtType: "minute", gtAgg: 1, bnInt: "1m", sec: 60 },
  "5m": { gtType: "minute", gtAgg: 5, bnInt: "5m", sec: 300 },
  "15m": { gtType: "minute", gtAgg: 15, bnInt: "15m", sec: 900 },
  "1h": { gtType: "hour", gtAgg: 1, bnInt: "1h", sec: 3600 },
  "4h": { gtType: "hour", gtAgg: 4, bnInt: "4h", sec: 14400 },
  "1d": { gtType: "day", gtAgg: 1, bnInt: "1d", sec: 86400 },
};

// Answers at once from the last real candles (up to 20 minutes old) and refreshes them in the
// background; a fresh answer is reused for 20 s.
export const FRESH_MS = 20000;
export const STALE_MS = 20 * 60000;
const RANK = { spot_ohlcv: 3, exchange_ohlcv: 3, geckoterminal: 3, pumpfun_trades: 1, none: 0 };
const G = (globalThis.__prChartData ||= { cache: new Map(), inflight: new Map(), pools: new Map() });
const GT_ROOT = "https://api.geckoterminal.com/api/v2/networks";
const GT = `${GT_ROOT}/solana`;
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
// A GeckoTerminal network id ("eth", "bsc", "polygon_pos"…); "" and "solana" mean Solana
const NET = /^[a-z0-9_-]{2,30}$/;
export const cleanNet = (net) => (NET.test(String(net || "")) && net !== "solana" ? String(net) : "");
const sleep = (ms) => new Promise((r) => setTimeout(() => r(null), ms));

export function sanitizeCandles(rawCandles) {
  const dedup = new Map();
  for (const c of rawCandles || []) {
    const t = Math.floor(Number(c?.time || 0));
    const o = Number(c?.open || 0);
    const h = Number(c?.high || 0);
    const l = Number(c?.low || 0);
    const cl = Number(c?.close || 0);
    const v = Math.max(0, Number(c?.volume || 0));
    if (t > 0 && o > 0 && h > 0 && l > 0 && cl > 0 && Number.isFinite(o) && Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(cl)) {
      dedup.set(t, { time: t, open: o, high: Math.max(o, h, l, cl), low: Math.min(o, h, l, cl), close: cl, volume: v });
    }
  }
  return [...dedup.values()].sort((a, b) => a.time - b.time);
}

// `net`: another chain's coin (its address alone could exist on several chains); `cg`: an exchange coin
export const cacheKey = (mint, pair, symbol, tf, net = "", cg = "") =>
  cg ? `cg:${cg}_${tf}` : `${net ? `${net}:` : ""}${mint || symbol}_${net ? String(pair || "").toLowerCase() : pair || ""}_${tf}`;
export const cacheEntry = (key) => G.cache.get(key) || null;
export const cacheEntries = () => G.cache;
export function dropCached(key) {
  G.cache.delete(key);
}

// The pool a coin's chart uses when the page didn't name one: its most-traded pool (pickPool.js),
// looked up once per 2 minutes
export async function bestPool(mint) {
  const hit = G.pools.get(mint);
  // a coin with no pool yet is looked up again after 30 s (a new coin is listed within a minute)
  if (hit && Date.now() - hit.at < (hit.pool ? 120000 : 30000)) return hit.pool;
  let pool = "";
  try {
    const r = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${encodeURIComponent(mint)}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const best = pickTradingPool(await r.json(), mint);
      noteFeedCoin(mint, best?.dexId);
      pool = best?.pairAddress || "";
    }
  } catch {}
  if (!pool) {
    // DexScreener has no pool we'd chart (none listed yet, or all under $500): GeckoTerminal's top
    // pool for the coin, like /api/pool-resolver, so the page and the server chart the same pool
    try {
      const r = await fetch(`${GT}/tokens/${encodeURIComponent(mint)}/pools?page=1`, { headers: { Accept: "application/json", "x-pr-prio": "chart" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (r.ok) pool = (await r.json())?.data?.[0]?.attributes?.address || "";
    } catch {}
  }
  G.pools.set(mint, { pool, at: Date.now() });
  if (G.pools.size > 2000) G.pools.delete(G.pools.keys().next().value);
  return pool;
}

// GeckoTerminal's last candle can be minutes old (its candles are cached up to 4 minutes): the same
// pool's newer real trades continue it. Only when the trades agree with GeckoTerminal's close.
// pfAll: every trade candle (the one shared with GeckoTerminal's last may be partial, it is merged);
// pfFull: only candles the kept trades fully cover (those are added after GeckoTerminal's last).
function withTradeTail(gt, pfAll, pfFull) {
  if (!gt.length || !pfAll.length) return gt;
  const last = gt[gt.length - 1];
  const same = pfAll.find((c) => c.time === last.time) || null;
  const after = pfFull.filter((c) => c.time > last.time);
  if (!same && !after.length) return gt;
  const ref = same ? same.close : after[0].open;
  if (Math.abs(ref / last.close - 1) > 0.25) return gt;
  const out = gt.slice(0, -1);
  // both saw part of that candle: its open from GeckoTerminal, the newest trade closes it
  if (same) out.push({ time: last.time, open: last.open, high: Math.max(last.high, same.high), low: Math.min(last.low, same.low), close: same.close, volume: Math.max(last.volume, same.volume) });
  else out.push(last);
  out.push(...after);
  return out;
}

async function gtCandles(pool, mint, cfg, prio = "chart", net = "") {
  if (!pool || pool === mint || cfg.sec < 60 || badPool(pool)) return [];
  // GeckoTerminal keys EVM pools in lowercase (DexScreener writes them mixed-case)
  if (net && String(pool).startsWith("0x")) pool = String(pool).toLowerCase();
  try {
    const r = await fetch(`${net ? `${GT_ROOT}/${net}` : GT}/pools/${encodeURIComponent(pool)}/ohlcv/${cfg.gtType}?aggregate=${cfg.gtAgg}&limit=1000&token=${encodeURIComponent(mint)}`, {
      headers: { Accept: "application/json", "x-pr-prio": prio },
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) return [];
    const j = await r.json();
    const rows = j?.data?.attributes?.ohlcv_list || [];
    // a feed that jumps between two prices isn't this coin's chart (feedTruth.js)
    if (doubtful(rows, pool, cfg.sec)) await gtCandles(pool, mint, TF_CONFIG["15m"], prio, net);
    if (!sound(rows, pool, cfg.sec).length) return [];
    return sanitizeCandles(rows.map((x) => ({ time: Number(x[0]), open: Number(x[1]), high: Number(x[2]), low: Number(x[3]), close: Number(x[4]), volume: Number(x[5] || 0) })));
  } catch {
    return [];
  }
}

// Binance's candles of an exchange coin. A ticker alone proves nothing (Binance's LIT or 4 may be another
// coin): the newest close must be within 10% of the coin's known price, and the pair must still trade.
async function binanceCandles(symbol, cfg, price, sure = false) {
  if (!/^[A-Z0-9]{1,15}$/.test(symbol) || !(price > 0 || sure)) return [];
  try {
    const rows = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(`${symbol}USDT`)}&interval=${cfg.bnInt}&limit=500`);
    if (!Array.isArray(rows) || !rows.length) return [];
    const last = rows[rows.length - 1];
    if (!sure && Math.abs(Number(last[4]) / price - 1) > 0.1) return [];
    const step = TF_CONFIG[cfg.bnInt]?.sec * 1000 || 60000;
    if (Date.now() - Number(last[0]) > step * 3 + 120000) return [];
    return sanitizeCandles(rows.map((r) => ({ time: Math.floor(Number(r[0]) / 1000), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[7] || 0) })));
  } catch {
    return [];
  }
}

// A coin on another chain: only its own pool's candles, from GeckoTerminal. A young coin's daily chart
// has few bars, so the same pool's 5-minute candles go along (`alt`).
async function otherChain({ mint, pair, tf, prio, net }) {
  const cfg = TF_CONFIG[tf];
  if (!pair) return { candles: [], source: "none", alt: null, pool: "" };
  const candles = await gtCandles(pair, mint, cfg, prio, net);
  let alt = null;
  if (candles.length < 8 && cfg.sec > 300) {
    const five = await gtCandles(pair, mint, TF_CONFIG["5m"], prio, net);
    if (five.length >= 2) alt = { tf: "5m", candles: five, source: "geckoterminal" };
  }
  return { candles, source: candles.length ? "geckoterminal" : "none", alt, pool: pair };
}

const NOT_IN_FEED = new Map(); // mint -> when pump.fun's trade feed had nothing for it

// prio: "chart" when a visitor asked (GeckoTerminal gate lets it wait for a slot), "warm" for the robot
async function compute({ mint, pair, symbol, tf, born = 0, prio = "chart", net = "", cg = "", price = 0 }) {
  const cfg = TF_CONFIG[tf];
  if (cg) {
    const candles = await binanceCandles(symbol, cfg, Number(price) || 0);
    if (candles.length) return { candles, source: "spot_ohlcv", alt: null, pool: "" };
    // not on Binance: the exchange it trades on most (OKX, KuCoin, Gate…), its own pair's candles
    const got = await cexCandles(cg, cfg.bnInt).catch(() => null);
    const own = sanitizeCandles(got?.candles || []);
    return { candles: own, source: own.length ? "exchange_ohlcv" : "none", via: got?.name || "", alt: null, pool: "" };
  }
  if (net) return otherChain({ mint, pair, tf, prio, net });
  if (!SOL.test(mint)) return { candles: [], source: "none", alt: null, pool: "" };
  // the genuine SOL, BONK, WIF… by their real mint: Binance's candles, as the coin page draws them
  if (BINANCE_SOLANA_MINTS[mint]) {
    const candles = await binanceCandles(BINANCE_SOLANA_MINTS[mint], cfg, 0, true);
    if (candles.length) return { candles, source: "spot_ohlcv", alt: null, pool: "" };
  }

  const pool = pair && pair !== mint ? pair : await bestPool(mint);
  const pumpish = inPumpFeed(mint);
  // A coin whose whole life is already in the trade store (a young pump.fun coin) needs nothing from
  // GeckoTerminal: it can't have earlier candles, and the trades are newer. That saves the server's
  // small GeckoTerminal allowance for the coins that need it.
  const kept = pumpish ? tradeCoin(mint) : null;
  const wholeLife = Boolean(kept && hasWholeLife(kept, born) && Date.now() - kept.ts < 60000 && tradesFor(kept, pool).length);
  // otherwise GeckoTerminal and pump.fun's trades are asked at the same time
  const gtP = wholeLife ? Promise.resolve([]) : gtCandles(pool, mint, cfg, prio);
  const pumpP = pumpish
    ? freshTrades(mint, { prio: prio === "warm" ? "warm" : "chart", maxAgeMs: ageFor(6000) })
        .then((c) => {
          // longer timeframes want more history: read earlier trades in the background
          if (cfg.sec >= 300) deepenTrades(mint, 4, "warm").catch(() => {});
          return c;
        })
        .catch(() => null)
    : Promise.resolve(null);
  const fromStore = (c, sec, partialOk = false) => (c ? sanitizeCandles(storeCandles(c, sec, pool, { born, partialOk })) : []);

  const first = await Promise.race([gtP.then((c) => ({ k: "gt", c })), pumpP.then((c) => ({ k: "pf", c }))]);
  let store = first.k === "pf" ? first.c : null;
  let gt = first.k === "gt" ? first.c : null;
  if (!store && pumpish && first.k === "gt") store = await Promise.race([pumpP, sleep(gt?.length >= 2 ? 1500 : 6000)]); // with nothing else to show, the trades are waited for
  let pf = fromStore(store, cfg.sec);
  const finer = store ? fromStore(store, Math.min(cfg.sec, 300)) : [];
  if (gt === null) {
    // the trades already make a chart (this timeframe, or a finer one): GeckoTerminal gets 1.2 s
    // more to add its longer history; with nothing else to show it gets up to 7 s
    gt = pf.length >= 8 || finer.length >= 8 ? (await Promise.race([gtP, sleep(1200)])) || [] : (await Promise.race([gtP, sleep(7000)])) || [];
  }

  // GeckoTerminal has nothing and nobody said yet that this coin is on PumpSwap: the trade feed is asked
  // (a coin it doesn't know is remembered for ten minutes)
  if (!pumpish && gt.length < 2 && Date.now() - (NOT_IN_FEED.get(mint) || 0) > 600000) {
    store = await freshTrades(mint, { prio: prio === "warm" ? "warm" : "chart", maxAgeMs: 6000 }).catch(() => null);
    pf = fromStore(store, cfg.sec);
    if (!store?.trades?.length) {
      NOT_IN_FEED.set(mint, Date.now());
      if (NOT_IN_FEED.size > 3000) NOT_IN_FEED.delete(NOT_IN_FEED.keys().next().value);
    }
  }
  // GeckoTerminal has nothing (busy, or the coin is minutes old) and the newest trades don't fill one candle
  // (a very busy coin does 100 trades in half a minute): its earlier trades are read before answering
  if (gt.length < 2 && !pf.length && fromStore(store, 60).length < 2 && store?.trades?.length && prio !== "warm") {
    await Promise.race([deepenTrades(mint, 4, "chart").catch(() => null), sleep(3000)]);
    store = tradeCoin(mint) || store;
    pf = fromStore(store, cfg.sec);
  }

  let candles = [];
  let source = "none";
  if (gt.length >= 8 || (gt.length >= 2 && gt.length >= pf.length)) {
    candles = withTradeTail(gt, fromStore(store, cfg.sec, true), pf);
    source = "geckoterminal";
  } else if (pf.length) {
    candles = pf;
    source = "pumpfun_trades";
  } else if (gt.length >= 2) {
    candles = gt;
    source = "geckoterminal";
  }

  // A young coin has few candles on a long timeframe: the same real trades in 5m or 1m candles go
  // along, so the page can draw a full chart from this one answer
  let alt = null;
  if (candles.length < 8 && store) {
    for (const t of ["5m", "1m"]) {
      if (TF_CONFIG[t].sec >= cfg.sec) continue;
      const a = fromStore(store, TF_CONFIG[t].sec);
      if (a.length >= 2 && (!alt || a.length > alt.candles.length)) alt = { tf: t, candles: a, source: "pumpfun_trades" };
      if (a.length >= 8) break;
    }
  }
  return { candles, source, alt, pool };
}

// Builds the series again (in the background when the cache still has a copy). A worse answer
// never replaces a better one that is still recent.
export function refreshCandles(key, args) {
  if (G.inflight.has(key)) return G.inflight.get(key);
  const p = compute(args)
    .then((r) => {
      const old = G.cache.get(key);
      const keepOld = old && old.data.length && !(old.source === "geckoterminal" && badPool(old.pool || r.pool)) && (!r.candles.length || ((RANK[old.source] || 0) > (RANK[r.source] || 0) && Date.now() - old.ts < STALE_MS));
      if (keepOld) {
        old.ts = Date.now() - FRESH_MS / 2; // try the better source again soon
        if (r.alt) old.alt = r.alt;
        return { candles: old.data, source: old.source, via: old.via || "", alt: old.alt || null, pool: old.pool || r.pool };
      }
      if (r.candles.length || r.alt) {
        // kept without the priority, so a later refresh from this entry uses its own caller's
        const { prio, ...plain } = args;
        const entry = { data: r.candles, source: r.source, via: r.via || "", alt: r.alt, pool: r.pool, ts: Date.now(), args: plain };
        G.cache.set(key, entry);
        // the page often asks next with the pool it learns from this answer: same series
        if (!args.pair && r.pool && !args.net && !args.cg) G.cache.set(cacheKey(args.mint, r.pool, args.symbol, args.tf), entry);
        while (G.cache.size > 700) G.cache.delete(G.cache.keys().next().value);
      }
      return r;
    })
    .catch(() => ({ candles: [], source: "none", alt: null, pool: "" }))
    .finally(() => G.inflight.delete(key));
  G.inflight.set(key, p);
  return p;
}

export async function serveCandles(args) {
  const key = cacheKey(args.mint, args.pair, args.symbol, args.tf, args.net, args.cg);
  const hit = G.cache.get(key);
  const age = hit ? Date.now() - hit.ts : Infinity;
  const pack = (e) => ({ candles: e.data, source: e.source, via: e.via || "", alt: e.alt || null, pool: e.pool || "", ...(badPool(e.pool) ? { bad: true } : {}) });
  if (hit && age < FRESH_MS) return { ...pack(hit), hit: "fresh" };
  if (hit && age < STALE_MS) {
    refreshCandles(key, args);
    return { ...pack(hit), stale: true, hit: "stale" };
  }
  return { ...(await refreshCandles(key, args)), hit: "miss" };
}

export const storeOf = (mint) => tradeCoin(mint);

// ---- charts sent ahead of the click (/api/chart-pack) ----
// The last real candles this server already holds for a coin, or null: it never fetches. Rows on a
// visitor's screen get them right after the table, so a tapped coin's chart is drawn at once; the page
// then loads the newest candles as always.
const PACK_MS = 8 * 60000;
const PACK_BARS = 240;
const short = (v) => Number(Number(v).toPrecision(7));
export function packed({ mint, pair = "", tf = "1d", net = "", cg = "" }) {
  const e = G.cache.get(cacheKey(mint, pair, "", tf, net, cg));
  if (!e || Date.now() - e.ts > PACK_MS) return null;
  const main = e.data?.length >= 8 ? { tf, c: e.data } : e.alt?.candles?.length >= 2 ? { tf: e.alt.tf, c: e.alt.candles } : e.data?.length >= 2 ? { tf, c: e.data } : null;
  if (!main) return null;
  return { at: e.ts, tf: main.tf, src: e.source, c: main.c.slice(-PACK_BARS).map((x) => [x.time, short(x.open), short(x.high), short(x.low), short(x.close), Math.round(x.volume)]) };
}

// The cache survives a restart (every deploy restarts the site): the newest charts are written to a temp
// file every few minutes and loaded at the start with their age, so an old one is still rebuilt first.
const FILE = path.join(os.tmpdir(), "createcrypto-charts-v1.json");
export function saveCharts() {
  const now = Date.now();
  if (now - (G.savedAt || 0) < 3 * 60000) return;
  G.savedAt = now;
  const rows = [...G.cache].filter(([, e]) => now - e.ts < STALE_MS && (e.data?.length || e.alt?.candles?.length)).slice(-160);
  const slim = (list) => (list || []).slice(-500).map((x) => [x.time, x.open, x.high, x.low, x.close, Math.round(x.volume)]);
  const out = rows.map(([k, e]) => [k, e.ts, e.source, e.pool || "", e.args || null, slim(e.data), e.alt ? [e.alt.tf, e.alt.source, slim(e.alt.candles)] : null]);
  fs.promises.writeFile(FILE, JSON.stringify({ ts: now, out })).catch(() => {});
}
export function loadCharts() {
  if (G.loaded) return;
  G.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const wide = (list) => sanitizeCandles((list || []).map((x) => ({ time: x[0], open: x[1], high: x[2], low: x[3], close: x[4], volume: x[5] })));
    for (const [k, ts, source, pool, args, data, alt] of Array.isArray(j?.out) ? j.out : []) {
      if (Date.now() - ts > STALE_MS || G.cache.has(k)) continue;
      G.cache.set(k, { data: wide(data), source, pool, ts, args, alt: alt ? { tf: alt[0], source: alt[1], candles: wide(alt[2]) } : null });
    }
  } catch {}
}
