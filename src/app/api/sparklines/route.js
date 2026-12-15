import { binanceJson } from "../../binance";
import { drainPrices } from "../priceObs";
import { NextResponse } from "next/server";
import { pickTradingPool } from "../../pickPool";
import fs from "fs";
import os from "os";
import path from "path";
import { last24h, combine, finish, gtTradeRows, DAY_SEC } from "../../sparkMath";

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

const BACKFILL_TTL = 3 * 3600000; // the recorder covers recent hours, so backfill rarely
const BACKFILL_EMPTY_TTL = 30 * 60000;
const BINANCE_TTL = 5 * 60000;
const RECORD_EVERY_MS = 55000;
const ASKED_WINDOW = 20 * 60000;
const MAX_HISTORY = 1500;

const BACKFILL = new Map(); // addr -> { pts: [[t,c]], ts }
const HISTORY = new Map(); // addr -> [[t,c]] recorded live prices
const BINANCE = new Map(); // addr -> { pts, ts }
// mint -> the ONE pool its line is drawn from. Every recorded price, every backfilled candle
// and the browser's fill come from this pool, so a line never jumps between two pools that
// trade at different prices. "*" = not on any DEX yet (pump.fun bonding curve only).
const POOLS = new Map();
const POOL_CHECKED = new Map(); // mint -> when its pool choice was last checked
const ASKED = new Map(); // addr -> { pair, at }
const QUEUE = new Map(); // addr -> { addr, pair, order }
const PAUSED = new Map(); // origin -> until
const HOST_LOG = new Map(); // origin -> { status, at }
let workerRunning = false;
let lastRecord = 0;
let recording = false;
let lastSave = 0;
const stats = { recorderRuns: 0, recorderPrices: 0, backfillDone: 0, backfillEmpty: 0, listPrices: 0 };

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const DEX = "https://api.dexscreener.com/latest/dex/tokens";
const GT_HEADERS = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };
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
} catch {}

function saveToDisk() {
  if (Date.now() - lastSave < 60000) return;
  lastSave = Date.now();
  const backfill = {};
  for (const [a, e] of BACKFILL) if (e.pts.length) backfill[a] = e;
  fs.promises
    .writeFile(
      DISK_FILE,
      JSON.stringify({ backfill, history: Object.fromEntries(HISTORY), pools: Object.fromEntries(POOLS) })
    )
    .catch(() => {});
}

// ---------- http ----------
async function getJson(url, headers) {
  const origin = new URL(url).origin;
  if (Date.now() < (PAUSED.get(origin) || 0)) return null;
  try {
    const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
    HOST_LOG.set(origin, { status: r.status, at: new Date().toISOString() });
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
// over 3x more, and then the coin's line restarts from the new pool.
async function choosePools(mints) {
  const now = Date.now();
  const due = mints.filter((m) => !POOLS.has(m) || now - (POOL_CHECKED.get(m) || 0) > 30 * 60000).slice(0, 40);
  await Promise.all(
    due.map(async (m) => {
      const pairs = await getJson(`https://api.dexscreener.com/token-pairs/v1/solana/${m}`);
      if (!Array.isArray(pairs)) return; // DexScreener busy: try again next minute
      POOL_CHECKED.set(m, Date.now());
      const best = pickTradingPool(pairs, m);
      const cur = POOLS.get(m);
      if (!best) {
        if (!cur) POOLS.set(m, "*");
        return;
      }
      if (cur === best.pairAddress) return;
      const curPair = pairs.find((p) => p.pairAddress === cur);
      const vol = (p) => Number(p?.volume?.h24 || 0);
      const keep = cur && cur !== "*" && curPair && vol(curPair) > 0 && vol(best) < vol(curPair) * 3;
      if (keep) return;
      POOLS.set(m, best.pairAddress);
      if (cur) {
        HISTORY.delete(m);
        BACKFILL.delete(m);
        if (ASKED.has(m)) QUEUE.set(m, { addr: m, pair: best.pairAddress, order: 0 });
      }
    })
  );
}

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
const gtRows = (j) => {
  const list = j?.data?.attributes?.ohlcv_list;
  return Array.isArray(list) ? list.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
};

async function backfillFromPool(pool, addr) {
  // token= makes GeckoTerminal price the coin itself even when it is the pool's quote side
  const m5 = gtRows(await getJson(`${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=5&limit=288&token=${encodeURIComponent(addr)}`, GT_HEADERS));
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

// ---------- line assembly ----------
function solanaLine(addr) {
  const rec = (HISTORY.get(addr) || []).map(([t, c]) => ({ t, c }));
  const bf = (BACKFILL.get(addr)?.pts || []).map(([t, c]) => ({ t, c }));
  const start = rec.length ? rec[0].t : Infinity;
  const rows = last24h([...bf.filter((r) => r.t < start - 30), ...rec]);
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
    const body = await request.json();
    const items = Array.isArray(body?.items) ? body.items.slice(0, 150) : [];
    const sparks = {};
    const binance = [];
    const partial = [];
    const now = Date.now();
    drainListPrices(); // prices the coin-list routes just served

    items.forEach((item, idx) => {
      const addr = String(item?.addr || "").trim();
      if (!addr) return;
      const pair = String(item?.pair || "").trim();
      if (!isSolana(addr)) {
        const c = BINANCE.get(addr);
        if (c?.pts?.length) sparks[addr] = c.pts;
        if (!c || now - c.ts > BINANCE_TTL) binance.push(item);
        return;
      }
      ASKED.set(addr, { pair, at: now });
      const line = solanaLine(addr);
      if (line) sparks[addr] = line;
      // Earlier hours not filled in yet: the visitor's browser may fill them for rows on screen
      if (!BACKFILL.get(addr)?.pts?.length) partial.push(addr);
      const bf = BACKFILL.get(addr);
      if ((!bf || now - bf.ts > BACKFILL_TTL) && !QUEUE.has(addr)) QUEUE.set(addr, { addr, pair, order: now + idx });
    });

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
    const pools = {};
    for (const k of Object.keys(sparks)) if (POOLS.get(k) && POOLS.get(k) !== "*") pools[k] = POOLS.get(k);
    return NextResponse.json({ sparks, partial, pools, pending: QUEUE.size });
  } catch {
    return NextResponse.json({ sparks: {}, pending: 0 });
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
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
  const withLine = [...ASKED.keys()].filter((a) => isSolana(a) && solanaLine(a)).length;
  return NextResponse.json({
    coinsBeingViewed: [...ASKED.keys()].filter(isSolana).length,
    coinsWithLine: withLine,
    recordedCoins: HISTORY.size,
    backfilledCoins: [...BACKFILL.values()].filter((b) => b.pts.length).length,
    backfillQueue: QUEUE.size,
    workerRunning,
    stats,
    pausedHosts: Object.fromEntries(
      [...PAUSED].filter(([, until]) => until > Date.now()).map(([h, until]) => [h, new Date(until).toISOString()])
    ),
    lastReplyByHost: Object.fromEntries(HOST_LOG),
    geckoGate: typeof globalThis.__gtGateStats === "function" ? globalThis.__gtGateStats() : "not installed",
  });
}
