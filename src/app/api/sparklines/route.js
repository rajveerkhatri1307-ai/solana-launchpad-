import { binanceJson } from "../../binance";
import { drainPrices } from "../priceObs";
import { NextResponse } from "next/server";
import { pickTradingPool, eligiblePool } from "../../pickPool";
import { peekCurve } from "../curveState";
import { robotPool, robotPrice } from "../priceBot";
import fs from "fs";
import os from "os";
import path from "path";
import { last24h, combine, finish, gtTradeRows, fillHoles, DAY_SEC } from "../../sparkMath";
import { sound, badPool } from "../../feedTruth";
import { noteTop } from "../chartBot";
import { noteFeedCoin, inTradeFeed } from "../feedCoins";
import { tradeCoin } from "../tradeStore";
import { chainSpark, noteWanted } from "../chainCoins";
import { bodyJson } from "../reqBody";

export const dynamic = "force-dynamic";

// Real "Last 24h" lines for the coin table.
//
// 1. RECORDER (main source, every coin): once a minute the server reads the live price of
//    every coin visitors are viewing from DexScreener (30 coins per request, ~300
//    requests/min allowed) and stores it. Lines are built from these real observed prices,
//    so every coin gets a line within a minute or two and it grows as time passes.
// 2. BACKFILL (earlier part of the day): GeckoTerminal 5m candles / recent trades, fetched
//    once per coin in a slow background queue. GeckoTerminal's free API is shared with the
//    rest of the site and rate-limited, so it only fills history, it is not relied on.
// 3. Binance klines for global coins.
//
// Everything survives restarts (saved to disk). GET ?status=1 shows what is happening.

const BACKFILL_TTL = 40 * 60000; // also fills holes in the recorded prices (restarts, quiet viewing)
const BACKFILL_EMPTY_TTL = 30 * 60000;
const BINANCE_TTL = 5 * 60000;
const RECORD_EVERY_MS = 55000;
const ASKED_WINDOW = 20 * 60000;
const MAX_HISTORY = 1500;

const BACKFILL = new Map(); // addr -> { pts: [[t,c]], ts }
const HISTORY = new Map(); // addr -> [[t,c]] recorded live prices
const BINANCE = new Map(); // addr -> { pts, ts }
// pump.fun coins: real executed trades from pump.fun's own feed, for the line pool only.
// GeckoTerminal refuses most of the server's requests, so this fills young and quiet
// pump.fun coins (often their whole life) and recent hours of busier ones.
const TRADES = new Map(); // addr -> { pts: [[t, priceUsd]], ts }
const TRADE_QUEUE = new Map(); // addr -> order
const TRADES_TTL = 6 * 60000;
// a coin under an hour old on a visitor's screen: its newest trades are read again this often, so its
// line keeps up with it (pump.fun-style live lines)
const YOUNG_TRADES_TTL = 30000;
// One real price per bucket (the bucket's last trade): every second for the last 15 minutes (a young coin
// shows every move), every 10 s for the rest of the last hour, every minute before that
const bucketOf = (t, now) => (t >= now - 900 ? `f${t}` : t >= now - 3600 ? `s${Math.floor(t / 10)}` : `m${Math.floor(t / 60)}`);
const PUMP_TRADES = "https://frontend-api-v3.pump.fun/trades/solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/";
const PUMP_HEADERS = { Accept: "application/json", Origin: "https://pump.fun", Referer: "https://pump.fun/", "User-Agent": "Mozilla/5.0" };
// mint -> the ONE pool its line is drawn from. Every recorded price, every backfilled candle
// and the browser's fill come from this pool, so a line never jumps between two pools that
// trade at different prices. "*" = not on any DEX yet (pump.fun bonding curve only).
const POOLS = new Map();
const POOL_CHECKED = new Map(); // mint -> when its pool choice was last checked
const ROBOT_DIFF = new Map(); // mint -> since when the price robot's pool (the one the table's row shows) differs from the line's
const DROP = new Map(); // mint -> when its line was withdrawn (moved to another pool, or found off its coin's price): browsers drop their copy
const POOL_DEX = new Map(); // mint -> DexScreener dexId of its line pool (pumpfun, pumpswap, meteora...)
const ASKED = new Map(); // addr -> { pair, at }
// coins the first screen robot keeps ready before anyone opens their tab (the newest coins, the biggest movers):
// addr -> when it last asked. They come first in ?recent=1, so a visitor's browser holds their lines from the start
const WARM = new Map();
// Which coins pump.fun's trade feed carries: feedCoins.js knows "pump" addresses and PumpSwap coins; a coin the chain
// shows with a pump.fun curve (live or finished) is a pump.fun coin too, whatever its address ends in
const inFeed = (m) => inTradeFeed(m) || Boolean(peekCurve(m));
const WARM_TRADES_TTL = 120000; // young coins the robot keeps warm: newest trades every 2 min (on a visitor's screen: 30 s), so they leave pump.fun's allowance to visitors
const QUEUE = new Map(); // addr -> { addr, pair, order }
const PAUSED = new Map(); // origin -> until
const HOST_LOG = new Map(); // origin -> { status, at }
let workerRunning = false;
let lastRecord = 0;
let recording = false;
let lastSave = 0;
const stats = { recorderRuns: 0, recorderPrices: 0, backfillDone: 0, backfillEmpty: 0, listPrices: 0, tradeFills: 0, poolMoves: 0, withheld: 0, catchUps: 0 };

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const DEX = "https://api.dexscreener.com/latest/dex/tokens";
// "back": the GeckoTerminal gate (src/gtGate.js) lets this backfill use only spare room, so charts people open come first
const GT_HEADERS = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0", "x-pr-prio": "back" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowSec = () => Math.floor(Date.now() / 1000);
const isSolana = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);

// ---------- persistence ----------
// v3: older files mixed prices from several pools of one coin
const DISK_FILE = path.join(os.tmpdir(), "pumproyal-sparklines-v3.json");
try {
  const saved = JSON.parse(fs.readFileSync(DISK_FILE, "utf8"));
  const cutoff = nowSec() - DAY_SEC;
  for (const [a, e] of Object.entries(saved.backfill || {})) if (e?.pts?.length) BACKFILL.set(a, e);
  for (const [a, h] of Object.entries(saved.history || {})) {
    const kept = (h || []).filter((p) => p[0] >= cutoff);
    if (kept.length) HISTORY.set(a, kept);
  }
  for (const [m, p] of Object.entries(saved.pools || {})) POOLS.set(m, p);
  for (const [a, e] of Object.entries(saved.trades || {})) if (e?.pts?.length) TRADES.set(a, { pts: e.pts.filter((q) => q[0] >= cutoff), ts: 0 });
} catch {}

function saveToDisk() {
  if (Date.now() - lastSave < 60000) return;
  lastSave = Date.now();
  const backfill = {};
  for (const [a, e] of BACKFILL) if (e.pts.length) backfill[a] = e;
  fs.promises
    .writeFile(
      DISK_FILE,
      JSON.stringify({ backfill, history: Object.fromEntries(HISTORY), pools: Object.fromEntries(POOLS), trades: Object.fromEntries(TRADES) })
    )
    .catch(() => {});
}

// ---------- http ----------
async function getJson(url, headers, onStatus) {
  const origin = new URL(url).origin;
  if (Date.now() < (PAUSED.get(origin) || 0)) return null;
  try {
    const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
    HOST_LOG.set(origin, { status: r.status, at: new Date().toISOString() });
    if (onStatus) onStatus(r.status);
    if (r.status === 429) PAUSED.set(origin, Date.now() + 20000);
    if (r.status === 403) PAUSED.set(origin, Date.now() + 300000);
    return r.ok ? await r.json() : null;
  } catch (e) {
    HOST_LOG.set(origin, { status: String(e?.name || "error"), at: new Date().toISOString() });
    return null;
  }
}

// ---------- 1. recorder ----------
function record(addr, price, t = nowSec()) {
  const p = Number(price);
  if (!(p > 0) || !Number.isFinite(p)) return;
  let h = HISTORY.get(addr);
  if (!h) HISTORY.set(addr, (h = []));
  const last = h[h.length - 1];
  if (last && t < last[0]) return; // never insert out of order
  if (last && t - last[0] < 30) {
    last[1] = p; // same minute: keep the latest real price
    return;
  }
  h.push([t, p]);
  const cutoff = t - DAY_SEC;
  while (h.length && (h[0][0] < cutoff || h.length > MAX_HISTORY)) h.shift();
}

// A price from a coin's own line pool (or any price while the coin is only on its curve)
const fromLinePool = (addr, pool) => {
  const mine = POOLS.get(addr);
  return Boolean(mine) && (mine === "*" || mine === pool);
};

function drainListPrices() {
  for (const [addr, [t, p, pool]] of drainPrices()) {
    if (!fromLinePool(addr, pool)) continue;
    record(addr, p, t);
    stats.listPrices++;
  }
}

// Pick (or re-check every 30 min) each coin's line pool from all its DexScreener pools. The
// choice is sticky: it only moves when the old pool stopped trading or another pool trades
// over 3x more, and then the coin's line restarts from the new pool. It moves at once when the
// old pool is no longer one the coin trades in (its curve finished on-chain, the pool fell under
// $500), and when the table's row has been priced from another pool for 5 minutes (the price
// robot's pick, checked again within 3 minutes of a difference), so a row's line and price are one market.
async function choosePools(mints) {
  const now = Date.now();
  const due = mints.filter((m) => !POOLS.has(m) || now - (POOL_CHECKED.get(m) || 0) > 30 * 60000)
    .sort((a, b) => Number(POOLS.has(a)) - Number(POOLS.has(b))) // coins with no pool yet first
    .slice(0, 120);
  await Promise.all(
    due.map(async (m) => {
      const pairs = await getJson(`https://api.dexscreener.com/token-pairs/v1/solana/${m}`);
      if (!Array.isArray(pairs)) return; // DexScreener busy: try again next minute
      POOL_CHECKED.set(m, Date.now());
      const done = Boolean(peekCurve(m)?.complete);
      const best = pickTradingPool(pairs, m, "solana", { done });
      const cur = POOLS.get(m);
      const dexOf = (addr) => pairs.find((p) => p.pairAddress === addr)?.dexId || "";
      const curPair = pairs.find((p) => p.pairAddress === cur);
      // the line's pool is not where the coin trades any more (finished curve, drained or gone)
      const curGone = Boolean(cur) && cur !== "*" && (!curPair || !eligiblePool(curPair, pairs, m, "solana", { done }));
      if (!best) {
        if (!cur || curGone) setPool(m, "*", "", cur);
        return;
      }
      if (cur === best.pairAddress) {
        POOL_DEX.set(m, best.dexId || "");
        noteFeedCoin(m, best.dexId);
        ROBOT_DIFF.delete(m);
        return;
      }
      const vol = (p) => Number(p?.volume?.h24 || 0);
      const since = ROBOT_DIFF.get(m);
      const rowElsewhere = since > 0 && now - since > 5 * 60000 && robotPool(m)?.pool === best.pairAddress;
      const keep = cur && cur !== "*" && !curGone && vol(curPair) > 0 && vol(best) < vol(curPair) * 3 && !rowElsewhere;
      if (keep) {
        POOL_DEX.set(m, dexOf(cur));
        noteFeedCoin(m, dexOf(cur));
        return;
      }
      setPool(m, best.pairAddress, best.dexId || "", cur);
    })
  );
}

// A pump.fun coin minutes old is often not on DexScreener yet (or DexScreener refused this server for a moment):
// while the chain says its curve is live, its line is the curve's own trades ("*"). Not marked as checked, so the
// next pool check (DexScreener) confirms or moves it; moving to its curve pair keeps the line (the same market).
function provisionalCurve(m) {
  if (POOLS.has(m)) return;
  const st = peekCurve(m);
  if (st && !st.complete) {
    POOLS.set(m, "*");
    stats.provisional = (stats.provisional || 0) + 1;
  }
}

// Moves a coin's line to another pool. The old pool's recorded prices, candles and trades go (two
// pools of one coin trade at different prices) and browsers drop their copy; a curve coin moving
// from "*" to its own curve pair keeps them (the same market)
function setPool(m, pool, dexId, cur) {
  POOLS.set(m, pool);
  POOL_DEX.set(m, dexId);
  noteFeedCoin(m, dexId);
  ROBOT_DIFF.delete(m);
  if (!cur || (cur === "*" && dexId === "pumpfun")) return;
  stats.poolMoves++;
  HISTORY.delete(m);
  BACKFILL.delete(m);
  TRADES.delete(m);
  DROP.set(m, Date.now());
  if (ASKED.has(m)) {
    if (pool !== "*") QUEUE.set(m, { addr: m, pair: pool, order: 0 });
    if (inFeed(m)) TRADE_QUEUE.set(m, 0);
  }
}

// Pools due for a check now: a line still on a curve the chain says is finished, and a line whose pool
// isn't the one the table's row is priced from (the price robot's fresh pick), at most every 3 minutes
function flagPoolChecks(mints) {
  const now = Date.now();
  for (const m of mints) {
    const cur = POOLS.get(m);
    if (!cur) continue;
    const checked = POOL_CHECKED.get(m) || 0;
    if (peekCurve(m)?.complete && (cur === "*" || POOL_DEX.get(m) === "pumpfun") && now - checked > 60000) POOL_CHECKED.delete(m);
    const rp = robotPool(m);
    const same = !rp || rp.pool === cur || (cur === "*" && rp.dexId === "pumpfun");
    if (same) ROBOT_DIFF.delete(m);
    else {
      if (!ROBOT_DIFF.has(m)) ROBOT_DIFF.set(m, now);
      if (now - checked > 180000) POOL_CHECKED.delete(m);
    }
  }
  if (DROP.size > 2000) for (const [m, t] of DROP) if (now - t > 30 * 60000) DROP.delete(m);
}

// A line that ends far (1.8x either way) from the price robot's checked price for the coin isn't the
// coin's market right now (a finished curve, a drained or odd pool): it is withheld, browsers drop their
// copy, and the coin's pool is checked again
// A pump.fun coin whose line ends more than 8% away from the robot's fresh price has moved since its trades
// were read: its newest page is read now (at most every 20 s per coin), whatever its read back through the day
// is doing (those passes read older pages only), so the line catches up within seconds of a big move
const CATCHUP = new Map(); // addr -> last catch-up read
async function catchUpTrades(addr) {
  const now = Date.now();
  if (!inFeed(addr) || !POOLS.has(addr) || now - (CATCHUP.get(addr) || 0) < 20000) return;
  CATCHUP.set(addr, now);
  if (CATCHUP.size > 3000) CATCHUP.delete(CATCHUP.keys().next().value);
  const rows = await pumpTrades(addr, 1).catch(() => []);
  if (!rows.length) return;
  const entry = TRADES.get(addr);
  const nowS = nowSec();
  const byBucket = new Map();
  for (const r of last24h([...(entry?.pts || []).map(([t, c]) => ({ t, c })), ...rows])) byBucket.set(bucketOf(r.t, nowS), r);
  TRADES.set(addr, {
    back: rows.cursor || "",
    backDone: Boolean(rows.reachedStart),
    ...(entry || {}),
    pts: [...byBucket.values()].sort((a, b) => a.t - b.t).slice(-2000).map((r) => [r.t, r.c]),
    ts: entry?.ts || now,
  });
  stats.catchUps++;
}

function servable(addr, line) {
  const q = robotPrice(addr);
  const end = line?.[line.length - 1]?.[1];
  if (!q || !(end > 0)) return true;
  const r = end / q.price;
  if (r > 1.08 || r < 1 / 1.08) catchUpTrades(addr).catch(() => {});
  if (r < 1.8 && r > 1 / 1.8) return true;
  const now = Date.now();
  if (!(now - (DROP.get(addr) || 0) < 10 * 60000)) DROP.set(addr, now);
  if (now - (POOL_CHECKED.get(addr) || 0) > 120000) POOL_CHECKED.delete(addr);
  stats.withheld++;
  return false;
}
const servedLine = (addr) => {
  const l = solanaLine(addr);
  return l && servable(addr, l) ? l : null;
};

async function recordPrices() {
  if (recording || Date.now() - lastRecord < RECORD_EVERY_MS) return;
  recording = true;
  lastRecord = Date.now();
  try {
    const now = Date.now();
    const mints = [];
    for (const [addr, { at }] of ASKED) {
      if (now - at > ASKED_WINDOW) ASKED.delete(addr);
      else if (isSolana(addr)) mints.push(addr);
    }
    flagPoolChecks(mints);
    await choosePools(mints);
    // Each coin's price from its own line pool (DexScreener pairs endpoint, 30 pools per request)
    const byPool = new Map();
    for (const m of mints.slice(0, 450)) {
      const pool = POOLS.get(m);
      if (pool && pool !== "*") byPool.set(pool, m);
    }
    const pools = [...byPool.keys()];
    const chunks = [];
    for (let i = 0; i < pools.length; i += 30) chunks.push(pools.slice(i, i + 30));
    const t = nowSec();
    await Promise.all(
      chunks.map(async (chunk) => {
        const dj = await getJson(`https://api.dexscreener.com/latest/dex/pairs/solana/${chunk.join(",")}`);
        for (const p of dj?.pairs || []) {
          const m = byPool.get(p.pairAddress);
          if (!m || p.baseToken?.address !== m) continue;
          record(m, p.priceUsd, t);
          stats.recorderPrices++;
        }
      })
    );
    // Coins DexScreener does not list yet (new pump.fun coins): use the prices inside the
    // GeckoTerminal coin-list pages the site already downloaded (no extra requests)
    if (typeof globalThis.__gtGateEach === "function") {
      const wanted = new Set(mints);
      globalThis.__gtGateEach((url, body, ts) => {
        if (!/trending_pools|new_pools|\/dexes\/|\/pools\?/.test(url) || Date.now() - ts > 300000) return;
        let j;
        try {
          j = JSON.parse(body);
        } catch {
          return;
        }
        for (const pool of j?.data || []) {
          const id = pool?.relationships?.base_token?.data?.id || "";
          const mint = id.startsWith("solana_") ? id.slice(7) : "";
          if (!wanted.has(mint) || !fromLinePool(mint, pool?.attributes?.address || "")) continue;
          const h = HISTORY.get(mint);
          const t = Math.floor(ts / 1000);
          if (h && h.length && t - h[h.length - 1][0] < 30) continue; // DexScreener already covered this minute
          record(mint, pool?.attributes?.base_token_price_usd, t);
          stats.listPrices = (stats.listPrices || 0) + 1;
        }
      });
    }
    stats.recorderRuns++;
    saveToDisk();
  } finally {
    recording = false;
  }
}

// ---------- 2. backfill ----------
const gtRows = (j, pool) => {
  const list = sound(j?.data?.attributes?.ohlcv_list, pool, 300); // none when the feed jumps between two prices
  return Array.isArray(list) ? list.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
};

async function backfillFromPool(pool, addr) {
  // token= makes GeckoTerminal price the coin itself even when it is the pool's quote side
  if (badPool(pool)) return [];
  const m5 = gtRows(await getJson(`${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=5&limit=288&token=${encodeURIComponent(addr)}`, GT_HEADERS), pool);
  if (badPool(pool)) return []; // its trades are priced the same way
  const day = last24h(m5);
  if (day.length >= 40) return day;
  const trades = gtTradeRows(await getJson(`${GT}/pools/${encodeURIComponent(pool)}/trades`, GT_HEADERS), addr);
  const merged = combine(trades, m5);
  return merged.length >= day.length ? merged : day;
}

async function backfill(addr) {
  const pool = POOLS.get(addr);
  if (pool && pool !== "*") return backfillFromPool(pool, addr);
  if (pool !== "*") return []; // pool not chosen yet: the next run tries again
  // Only on its bonding curve: GeckoTerminal's pool for it is that curve
  const j = await getJson(`${GT}/tokens/${encodeURIComponent(addr)}/pools?page=1`, GT_HEADERS);
  const gtPool = j?.data?.[0]?.attributes?.address || "";
  return gtPool ? backfillFromPool(gtPool, addr) : [];
}

async function runBackfill() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    while (QUEUE.size > 0) {
      const next = [...QUEUE.values()].sort((a, b) => a.order - b.order)[0];
      QUEUE.delete(next.addr);
      if (Date.now() - (ASKED.get(next.addr)?.at || 0) > ASKED_WINDOW) continue;
      if (!POOLS.has(next.addr)) {
        await choosePools([next.addr]);
        if (!POOLS.has(next.addr)) continue;
      }
      const rows = await backfill(next.addr).catch(() => []);
      const gtPaused = Date.now() < (PAUSED.get(new URL(GT).origin) || 0);
      if (rows.length >= 2) {
        BACKFILL.set(next.addr, { pts: rows.map((r) => [r.t, r.c]), ts: Date.now() });
        stats.backfillDone++;
      } else if (!gtPaused) {
        BACKFILL.set(next.addr, { pts: BACKFILL.get(next.addr)?.pts || [], ts: Date.now() - BACKFILL_TTL + BACKFILL_EMPTY_TTL });
        stats.backfillEmpty++;
      }
      await sleep(gtPaused ? 20000 : 2500);
    }
  } finally {
    workerRunning = false;
  }
}

// ---------- 3. pump.fun trades ----------
// The shared trade store (tradeStore.js) often holds a coin's newest trades already (the chart robot reads the
// tables' top rows and open charts, the trade tape reads more): a coin with no line yet takes them from there
// instead of asking pump.fun again, the same way pumpTrades picks the line pool's trades
function fromStore(addr) {
  if (TRADES.get(addr)?.pts?.length) return false;
  const c = tradeCoin(addr);
  if (!c?.trades?.length || !(Date.now() - (c.ts || 0) < 5 * 60000)) return false;
  const pool = POOLS.get(addr);
  const dex = POOL_DEX.get(addr) || "";
  const venue = pool === "*" || dex === "pumpfun" ? "pump" : dex === "pumpswap" ? "pump_amm" : "";
  if (!venue) return false;
  const nowS = nowSec();
  const cutoff = nowS - DAY_SEC;
  const rows = c.trades
    .filter((t) => (venue === "pump_amm" && t.pool ? t.pool === pool : t.venue === venue) && t.time >= cutoff)
    .map((t) => ({ t: t.time, c: t.price }));
  if (!rows.length) return false;
  const byBucket = new Map();
  for (const r of last24h(rows)) byBucket.set(bucketOf(r.t, nowS), r);
  const covered = Boolean(c.done) || c.trades[0].time < cutoff; // the store's trades reach back a whole day (or the coin's birth)
  TRADES.set(addr, {
    pts: [...byBucket.values()].sort((a, b) => a.t - b.t).map((r) => [r.t, r.c]),
    ts: c.ts,
    back: covered ? "" : c.back || "", // pump.fun's own cursor: the read back through the day carries on from the store's
    backDone: covered,
  });
  stats.fromStore = (stats.fromStore || 0) + 1;
  return true;
}

// first: the priority of the first page. A coin's very first read (no line yet, a waiting row on someone's screen) goes
// "warm", like the chart robot's reads: as "line" it waited behind them when pump.fun's allowance was busy
async function pumpTrades(addr, maxPages = 3, startCursor = "", first = "line") {
  const pool = POOLS.get(addr);
  // pump.fun's feed names its venues, not DexScreener's pool ids: "pump" is the bonding curve,
  // "pump_amm" is PumpSwap. Other DEX pools (Meteora, Raydium...) are not in this feed.
  const dex = POOL_DEX.get(addr) || "";
  const venue = pool === "*" || dex === "pumpfun" ? "pump" : dex === "pumpswap" ? "pump_amm" : "";
  if (!venue) return [];
  const out = [];
  const cutoff = nowSec() - DAY_SEC;
  let cursor = startCursor;
  let reachedStart = false;
  for (let page = 0; page < maxPages; page++) {
    // the pump.fun gate (src/pumpGate.js) serves open charts first: newest pages are "line",
    // reading back through the day is "back"
    const prio = cursor || maxPages > 3 ? "back" : page === 0 ? first : "line";
    let status = 0;
    const j = await getJson(`${PUMP_TRADES}${encodeURIComponent(addr)}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ...PUMP_HEADERS, "x-pr-prio": prio }, (st) => (status = st));
    // pump.fun serves only the newest 5 pages without a login (page 6 answers 401): the read back
    // ends here, instead of asking for that page again every few minutes
    if (status === 401) {
      reachedStart = true;
      cursor = "";
      break;
    }
    const rows = Array.isArray(j?.trades) ? j.trades : [];
    let oldest = Infinity;
    for (const t of rows) {
      const time = Math.floor(Number(t?.blockTimeMs || 0) / 1000);
      const price = Number(t?.priceUsd);
      oldest = Math.min(oldest, time || Infinity);
      // only the coin's line pool: a PumpSwap pool by its address (its venue can say "unspecified"), a curve by
      // its venue (the feed names curves by another id)
      const own = venue === "pump_amm" && t?.pool?.address ? t.pool.address === pool : t?.venue === venue;
      if (own && time >= cutoff && price > 0 && Number.isFinite(price)) out.push({ t: time, c: price });
    }
    if (!j) {
      if (page === 0) out.refused = true; // refused (gate or pump.fun busy): nothing was read
      break; // keep the cursor so the next pass carries on from here
    }
    cursor = j?.cursor || "";
    if (!cursor || rows.length < 100 || oldest < cutoff) {
      reachedStart = true;
      cursor = "";
      break;
    }
    if (maxPages > 3) await sleep(150);
  }
  out.cursor = cursor;
  out.reachedStart = reachedStart;
  return out;
}

// Three readers share one queue: coins with no trades yet get a quick pass (newest 300
// trades) first; the slow read back through the whole day comes after, 30 min apart per coin.
let tradeWorkers = 0;
async function tradeWorker() {
  tradeWorkers++;
  try {
    while (TRADE_QUEUE.size > 0) {
      const list = [...TRADE_QUEUE];
      const fresh = list.filter(([a]) => !TRADES.get(a)?.pts?.length);
      const [addr] = (fresh.length ? fresh : list).sort((a, b) => a[1] - b[1])[0];
      TRADE_QUEUE.delete(addr);
      if (Date.now() - (ASKED.get(addr)?.at || 0) > ASKED_WINDOW) continue;
      if (!POOLS.has(addr) || (POOLS.get(addr) !== "*" && !POOL_DEX.has(addr))) {
        POOL_CHECKED.delete(addr); // pool picked before this restart: look up its DEX again
        await choosePools([addr]);
        provisionalCurve(addr);
        if (!POOLS.has(addr)) continue;
      }
      // the shared trade store has this coin's newest trades already: no request
      if (!TRADES.get(addr)?.pts?.length && fromStore(addr)) {
        stats.tradeFills++;
        continue;
      }
      let entry = TRADES.get(addr);
      // Not looked at for 30+ min: the read back through the day starts again from now
      if (entry && Date.now() - entry.ts > 30 * 60000) entry = { ...entry, back: "", backDone: false };
      // Quick pass: the newest 300 trades. Back pass: 30 more pages back in time from where the
      // previous one stopped, repeated until the whole day is covered (busy coins: 10,000+ trades)
      const back = Boolean(entry?.pts?.length) && !entry.backDone;
      // a coin whose whole day is read already: its newest page (100 trades) brings it up to date
      const rows = await pumpTrades(addr, back ? 30 : entry?.backDone ? 1 : 3, back ? entry.back || "" : "", entry?.pts?.length ? "line" : "warm").catch(() => []);
      // refused before a single page came back: not a read (a new coin would wait a whole re-read time with no line);
      // asked again in a few seconds, the coins already holding trades first
      // (a coin that has a line already keeps it: its re-read or read back simply waits its usual time)
      if (rows.refused && !rows.length && !entry?.pts?.length) {
        if (!TRADE_QUEUE.has(addr)) TRADE_QUEUE.set(addr, Date.now() + 5000);
        await sleep(400);
        continue;
      }
      const quickDone = !back && rows.reachedStart; // a young or quiet coin: 300 trades were its whole day
      // keep earlier fetched trades too, so the line grows instead of shrinking to the last pages.
      // One real price per minute (that minute's last trade) for older hours, every 10 s for the
      // last hour and every second for the last 15 minutes (bucketOf), so a young coin shows its real moves
      const nowS = nowSec();
      const byBucket = new Map();
      for (const r of last24h([...(entry?.pts || []).map(([t, c]) => ({ t, c })), ...rows])) {
        byBucket.set(bucketOf(r.t, nowS), r);
      }
      const merged = [...byBucket.values()].sort((a, b) => a.t - b.t);
      TRADES.set(addr, {
        pts: merged.slice(-2000).map((r) => [r.t, r.c]),
        ts: Date.now(),
        // where the next back pass starts: after this pass, or after the first quick pass
        back: back ? rows.cursor || "" : entry?.back || (!entry?.pts?.length ? rows.cursor || "" : ""),
        backDone: quickDone || (back ? Boolean(rows.reachedStart) : Boolean(entry?.backDone)),
      });
      // more of the day still to read: come back soon
      if (rows.length && !TRADES.get(addr).backDone && !TRADE_QUEUE.has(addr)) TRADE_QUEUE.set(addr, Date.now() + 30000);
      if (rows.length) stats.tradeFills++;
      await sleep(Date.now() < (PAUSED.get(new URL(PUMP_TRADES).origin) || 0) ? 15000 : 200);
    }
  } finally {
    tradeWorkers--;
  }
}
// A pump.fun coin nobody has asked about yet: read its newest trades right away (one page,
// at most ~2.5 s), so its first answer already carries a line instead of waiting a poll
async function quickTrades(addrs) {
  if (!addrs.length) return;
  const todo = addrs.filter((a) => !POOLS.has(a));
  if (todo.length) await choosePools(todo).catch(() => {});
  todo.forEach(provisionalCurve);
  await Promise.all(
    addrs.map(async (addr) => {
      if (!POOLS.has(addr) || TRADES.get(addr)?.pts?.length || fromStore(addr)) return;
      const rows = await pumpTrades(addr, 1, "", "warm").catch(() => []);
      if (!rows.length || TRADES.get(addr)?.pts?.length) return;
      const nowS = nowSec();
      const byBucket = new Map();
      for (const r of last24h(rows)) byBucket.set(bucketOf(r.t, nowS), r);
      TRADES.set(addr, {
        pts: [...byBucket.values()].sort((a, b) => a.t - b.t).map((r) => [r.t, r.c]),
        ts: Date.now(),
        back: rows.cursor || "",
        backDone: Boolean(rows.reachedStart),
      });
      stats.tradeFills++;
      // the rest of its day is read by the background readers as before
      if (!rows.reachedStart && !TRADE_QUEUE.has(addr)) TRADE_QUEUE.set(addr, Date.now());
    })
  );
}

function runTrades() {
  while (tradeWorkers < 3 && TRADE_QUEUE.size > tradeWorkers) tradeWorker();
}

// ---------- lines shared by visitors' browsers ----------
// A visitor's browser fetches a coin's real GeckoTerminal 5m candles under its own allowance
// (the server's is often used up). It sends them here so every other visitor gets the full day
// too. Kept only when they come from the same pool the server draws this coin from, look like a
// real candle series, and end near the price the server itself recorded.
function acceptShared(x) {
  try {
    const addr = String(x?.addr || "").trim();
    const pool = String(x?.pool || "").trim();
    if (!isSolana(addr) || !ASKED.has(addr) || !Array.isArray(x?.pts)) return;
    const sticky = POOLS.get(addr);
    if (sticky && sticky !== "*" && sticky !== pool) return;
    const now = Math.floor(Date.now() / 1000);
    const pts = [];
    for (const r of x.pts.slice(0, 600)) {
      const t = Number(r?.[0]);
      const c = Number(r?.[1]);
      if (!Number.isFinite(t) || !(c > 0) || t < now - 90000 || t > now + 120) return;
      if (pts.length && t <= pts[pts.length - 1][0]) return;
      pts.push([t, c]);
    }
    if (pts.length < 40) return;
    const rec = HISTORY.get(addr);
    const lastRec = rec?.length ? rec[rec.length - 1] : null;
    if (!lastRec || now - lastRec[0] > 1800) return; // nothing of our own to check it against
    const lastShared = pts[pts.length - 1][1];
    if (Math.abs(lastShared / lastRec[1] - 1) > 0.15) return;
    const bf = BACKFILL.get(addr);
    if (bf?.pts?.length >= pts.length && Date.now() - bf.ts < BACKFILL_TTL) return;
    BACKFILL.set(addr, { pts, ts: Date.now() });
    if (!sticky && pool) POOLS.set(addr, pool);
    QUEUE.delete(addr);
  } catch {}
}

// ---------- line assembly ----------
function solanaLine(addr) {
  const rec = (HISTORY.get(addr) || []).map(([t, c]) => ({ t, c }));
  const bf = (BACKFILL.get(addr)?.pts || []).map(([t, c]) => ({ t, c }));
  const tr = (TRADES.get(addr)?.pts || []).map(([t, c]) => ({ t, c }));
  // a coin on its bonding curve: the price robot's exact curve reads (one a second at most, last 30 min)
  const onCurve = POOLS.get(addr) === "*" || POOL_DEX.get(addr) === "pumpfun";
  const fine = onCurve ? (globalThis.__prFine?.get(addr) || []).map(([t, c]) => ({ t, c })) : [];
  // On a curve the price moves only with a trade, and pump.fun's trade prices are the curve's exact price
  // after each trade: where its trades reach, a quiet stretch is truly flat, so the once-a-minute recorded
  // prices (DexScreener / list copies of a curve, which can lag behind it) are used only before them
  const firstTr = onCurve && tr.length ? tr[0].t : Infinity;
  const recUsed = firstTr < Infinity ? rec.filter((r) => r.t < firstTr) : rec;
  // recorded prices, pump.fun's executed trades and curve reads (same pool), then candles in any hole left
  const rows = fillHoles(last24h([...tr, ...recUsed, ...fine]), last24h(bf));
  return rows.length >= 2 ? finish(rows) : null;
}

async function fromBinance(sym, pair) {
  const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
  const rows = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(bnSym)}&interval=5m&limit=288`);
  if (!Array.isArray(rows)) return [];
  return finish(last24h(rows.map((r) => ({ t: Math.floor(Number(r[0]) / 1000), c: Number(r[4]) }))));
}

export async function POST(request) {
  try {
    const body = await bodyJson(request, 512 * 1024);
    const items = Array.isArray(body?.items) ? body.items.slice(0, 170) : [];
    const sparks = {};
    const binance = [];
    const partial = [];
    const now = Date.now();
    drainListPrices(); // prices the coin-list routes just served
    if (Array.isArray(body?.share)) body.share.slice(0, 10).forEach(acceptShared);
    noteTop(items); // the chart robot gets the charts of the rows at the top of the screen ready
    const chainPools = {};

    items.forEach((item, idx) => {
      const addr = String(item?.addr || "").trim();
      if (!addr) return;
      const pair = String(item?.pair || "").trim();
      // A coin on another chain: the real prices the all-chains robot read from its main pool (every few
      // minutes); earlier hours missing (it was found or the site restarted later): the browser fills them in
      const chain = String(item?.chain || "");
      if (chain && chain !== "solana") {
        // on this visitor's screen: the all-chains robot reads its pool first (its line grows faster)
        if (Number(item?.vis) === 1) noteWanted(chain, addr);
        const L = chainSpark(chain, addr);
        if (!L) return;
        sparks[addr] = L.pts;
        chainPools[addr] = L.pool;
        const born = Number(item?.born) || 0;
        const want = Math.max(now / 1000 - 86400, born > 0 ? born / 1000 : 0);
        if (L.pts[0][0] - want > 45 * 60) partial.push(addr);
        return;
      }
      if (!isSolana(addr)) {
        const c = BINANCE.get(addr);
        if (c?.pts?.length) sparks[addr] = c.pts;
        if (!c || now - c.ts > BINANCE_TTL) binance.push(item);
        return;
      }
      ASKED.set(addr, { pair, at: now });
      if (Number(item?.warm) === 1) WARM.set(addr, now);
      if (POOLS.has(addr)) fromStore(addr); // a new coin the trade store already read: its line at once
      const line = servedLine(addr);
      // a coin heard at its launch seconds ago: its real line from its launch trades and curve reads
      const launch = !line || line.length < 2 ? globalThis.__prNewCoins?.line?.(addr) : null;
      if (launch) sparks[addr] = launch;
      else if (line) sparks[addr] = line;
      // Earlier hours not filled in yet: the visitor's browser may fill them for rows on screen
      if (!BACKFILL.get(addr)?.pts?.length) partial.push(addr);
      const bf = BACKFILL.get(addr);
      if ((!bf || now - bf.ts > BACKFILL_TTL) && !QUEUE.has(addr)) QUEUE.set(addr, { addr, pair, order: now + idx });
      const tr = TRADES.get(addr);
      // vis: on the visitor's screen; warm: kept ready by the first screen robot; born: the coin's creation (ms)
      const young = Number(item?.born) > 0 && now - Number(item.born) < 3600000;
      const ttl = young && Number(item?.vis) === 1 ? YOUNG_TRADES_TTL : young && Number(item?.warm) === 1 ? WARM_TRADES_TTL : TRADES_TTL;
      if (inFeed(addr) && (!tr || now - tr.ts > ttl) && !TRADE_QUEUE.has(addr)) TRADE_QUEUE.set(addr, now + idx);
    });

    // New pump.fun coins with no line yet get their newest trades now (capped in time); only
    // in the browser's follow-up request (fill: true), so the first answer stays instant
    // (the first screen robot's "warm" pass waits longer: nobody is waiting for its answer)
    const robot = body?.fill === "warm";
    const missing = items
      .map((i) => String(i?.addr || "").trim())
      .filter((a) => inFeed(a) && isSolana(a) && !sparks[a] && !TRADES.get(a)?.pts?.length)
      .slice(0, robot ? 24 : 16);
    if (missing.length && body?.fill) {
      await Promise.race([quickTrades(missing), sleep(robot ? 9000 : 2500)]);
      for (const a of missing) {
        const line = servedLine(a);
        const launch = !line || line.length < 2 ? globalThis.__prNewCoins?.line?.(a) : null;
        if (launch || line) sparks[a] = launch || line;
      }
    }

    await Promise.all(
      binance.map(async (item) => {
        const addr = String(item.addr).trim();
        const pts = await fromBinance(String(item.sym || "").toUpperCase(), String(item.pair || "")).catch(() => []);
        BINANCE.set(addr, { pts, ts: Date.now() });
        if (pts.length) sparks[addr] = pts;
      })
    );

    recordPrices(); // at most once a minute, shared by all visitors
    runBackfill();
    runTrades();
    const pools = {};
    for (const k of Object.keys(sparks)) if (POOLS.get(k) && POOLS.get(k) !== "*") pools[k] = POOLS.get(k);
    Object.assign(pools, chainPools);
    // lines withdrawn in the last 30 min (moved pool, or off the coin's price): browsers drop older copies
    const drop = {};
    for (const item of items) {
      const a = String(item?.addr || "").trim();
      const t = DROP.get(a);
      if (t && now - t < 30 * 60000) drop[a] = t;
    }
    return NextResponse.json({ sparks, partial, pools, pending: QUEUE.size, ...(Object.keys(drop).length ? { drop } : {}) });
  } catch {
    return NextResponse.json({ sparks: {}, pending: 0 });
  }
}

// ?recent=1: the lines of the coins visitors looked at in the last 20 minutes, thinned to
// their own key points, so a new visitor's browser has them before its coin list arrives
let RECENT = { at: 0, body: null };
function thinLine(pts, max = 90) {
  if (pts.length <= max) return pts;
  let iMin = 0, iMax = 0;
  pts.forEach((p, i) => {
    if (p[1] < pts[iMin][1]) iMin = i;
    if (p[1] > pts[iMax][1]) iMax = i;
  });
  const keep = new Set([0, pts.length - 1, iMin, iMax]);
  const step = (pts.length - 1) / (max - 4);
  for (let k = 0; keep.size < max && k * step < pts.length; k++) keep.add(Math.round(k * step));
  return [...keep].sort((a, b) => a - b).map((i) => pts[i]);
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get("recent")) {
    if (!RECENT.body || Date.now() - RECENT.at > 30000) {
      const now = Date.now();
      for (const [a, t] of WARM) if (now - t > 5 * 60000) WARM.delete(a);
      // the coins kept ready for the other tabs first (newest, movers), then what visitors looked at last
      const warm = [...WARM.keys()].filter(isSolana);
      const recent = [...warm.map((a) => [a]), ...[...ASKED.entries()]
        .filter(([a, v]) => isSolana(a) && now - v.at < ASKED_WINDOW && !WARM.has(a))
        .sort((x, y) => y[1].at - x[1].at)]
        .slice(0, 300);
      const sparks = {};
      const pools = {};
      for (const [a] of recent) {
        const l = servedLine(a);
        if (!l) continue;
        sparks[a] = thinLine(l);
        if (POOLS.get(a) && POOLS.get(a) !== "*") pools[a] = POOLS.get(a);
      }
      RECENT = { at: now, body: { sparks, pools } };
    }
    return NextResponse.json(RECENT.body, { headers: { "Cache-Control": "no-store" } });
  }
  if (!searchParams.get("status")) return NextResponse.json({ ok: true });
  // ?status=1&jumpy=1: coins whose line swings back and forth by over 40% (a sign of mixed sources)
  if (searchParams.get("jumpy")) {
    const out = {};
    for (const a of ASKED.keys()) {
      const l = isSolana(a) && solanaLine(a);
      if (!l) continue;
      let swings = 0;
      for (let k = 2; k < l.length; k++) {
        const r1 = l[k - 1][1] / l[k - 2][1];
        const r2 = l[k][1] / l[k - 1][1];
        if ((r1 > 1.4 && r2 < 0.71) || (r1 < 0.71 && r2 > 1.4)) swings++;
      }
      if (swings) out[a] = { swings, pool: POOLS.get(a) || null, points: l.length };
    }
    return NextResponse.json(out);
  }
  // ?status=1&mint=a,b: why each coin has (or hasn't) a line yet
  if (searchParams.get("mint")) {
    const now = Date.now();
    const out = {};
    for (const a of searchParams.get("mint").split(",").slice(0, 40)) {
      const m = a.trim();
      if (!isSolana(m)) continue;
      const tr = TRADES.get(m);
      out[m] = {
        askedSecondsAgo: ASKED.has(m) ? Math.round((now - ASKED.get(m).at) / 1000) : null,
        warm: WARM.has(m),
        pool: POOLS.get(m) || null,
        dex: POOL_DEX.get(m) || null,
        tradeFeed: inFeed(m),
        curve: peekCurve(m) ? (peekCurve(m).complete ? "finished" : "live") : "not read",
        trades: tr?.pts?.length || 0,
        tradesSecondsAgo: tr ? Math.round((now - tr.ts) / 1000) : null,
        recorded: HISTORY.get(m)?.length || 0,
        candles: BACKFILL.get(m)?.pts?.length || 0,
        line: servedLine(m)?.length || 0,
        queued: TRADE_QUEUE.has(m),
      };
    }
    return NextResponse.json(out);
  }
  const withLine = [...ASKED.keys()].filter((a) => isSolana(a) && solanaLine(a)).length;
  return NextResponse.json({
    coinsBeingViewed: [...ASKED.keys()].filter(isSolana).length,
    coinsWithLine: withLine,
    recordedCoins: HISTORY.size,
    backfilledCoins: [...BACKFILL.values()].filter((b) => b.pts.length).length,
    backfillQueue: QUEUE.size,
    tradeQueue: TRADE_QUEUE.size,
    tradeCoins: [...TRADES.values()].filter((t) => t.pts.length).length,
    warmCoins: WARM.size, // kept ready for other tabs by the first screen robot
    warmWithLine: [...WARM.keys()].filter((a) => isSolana(a) && solanaLine(a)).length,
    workerRunning,
    stats,
    pausedHosts: Object.fromEntries(
      [...PAUSED].filter(([, until]) => until > Date.now()).map(([h, until]) => [h, new Date(until).toISOString()])
    ),
    lastReplyByHost: Object.fromEntries(HOST_LOG),
    geckoGate: typeof globalThis.__gtGateStats === "function" ? globalThis.__gtGateStats() : "not installed",
  });
}

// The chart robot (chartBot.js) checks the small charts through these: coins on screen in the last
// 5 minutes with no line yet get their newest real trades read first (pump.fun gate: "line")
globalThis.__sparkHooks = {
  missing(n = 10) {
    const now = Date.now();
    const out = [];
    for (const [a, v] of ASKED) {
      if (out.length >= n) break;
      if (isSolana(a) && inFeed(a) && now - v.at < 5 * 60000 && !TRADES.get(a)?.pts?.length && !solanaLine(a)) out.push(a);
    }
    return out;
  },
  fill: (addrs) => quickTrades(addrs),
  // the first screen robot (firstScreen.js): these coins' lines, thinned to their own key points
  lines(addrs) {
    const sparks = {};
    const pools = {};
    for (const a of addrs) {
      const l = servedLine(a);
      if (!l) continue;
      sparks[a] = thinLine(l, 70);
      if (POOLS.get(a) && POOLS.get(a) !== "*") pools[a] = POOLS.get(a);
    }
    return { sparks, pools };
  },
  status() {
    const now = Date.now();
    const viewed = [...ASKED].filter(([a, v]) => isSolana(a) && now - v.at < 5 * 60000).map(([a]) => a);
    return { onScreen5min: viewed.length, withLine: viewed.filter((a) => solanaLine(a)).length, tradeQueue: TRADE_QUEUE.size, backfillQueue: QUEUE.size };
  },
};
