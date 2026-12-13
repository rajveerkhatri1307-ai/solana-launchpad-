import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { last24h, combine, finish, gtTradeRows } from "../../sparkMath";

export const dynamic = "force-dynamic";

// Real "Last 24h" lines for the coin table.
//
// GeckoTerminal allows ~30 calls/min per server IP, and a page shows up to 100 coins.
// So Solana coins go through ONE shared background queue paced under that limit:
// a request returns whatever is cached at once and queues the rest; the table polls
// every 15s, and every visitor shares the finished lines. Binance coins are instant.
//
// GET /api/sparklines?status=1 shows the queue, cache and each data host's last reply.

const LINE_TTL = 600000; // refresh lines older than 10 min (live price is appended client-side)
const STALE_MAX = 6 * 3600000; // ...but keep showing the last good line meanwhile
const EMPTY_TTL = 180000; // no data yet: try again after 3 min
const GT_GAP_MS = 2300; // ~26 calls/min

const CACHE = new Map(); // addr -> { pts, ts }
const POOLS = new Map(); // mint -> pool address
const QUEUE = new Map(); // addr -> { addr, pair, wantedAt }
const ASKED = new Map(); // addr -> { pair, at }: coins visitors are looking at
const PAUSED = new Map(); // origin -> until
const HOST_LOG = new Map(); // origin -> { status, at }
const TRACES = new Map(); // addr -> steps of its last attempt (for coins that ended empty)
let currentTrace = null;
let workerRunning = false;

// Lines survive server restarts: saved to disk every minute, loaded on start
const DISK_FILE = path.join(os.tmpdir(), "pumproyal-sparklines.json");
let lastSave = 0;
try {
  const saved = JSON.parse(fs.readFileSync(DISK_FILE, "utf8"));
  for (const [addr, entry] of Object.entries(saved.lines || {})) {
    if (entry?.pts?.length && Date.now() - entry.ts < 6 * 3600000) CACHE.set(addr, entry);
  }
  for (const [mint, pool] of Object.entries(saved.pools || {})) POOLS.set(mint, pool);
} catch {}

function saveToDisk() {
  if (Date.now() - lastSave < 60000) return;
  lastSave = Date.now();
  const lines = {};
  for (const [addr, entry] of CACHE) if (entry.pts.length) lines[addr] = entry;
  fs.promises
    .writeFile(DISK_FILE, JSON.stringify({ lines, pools: Object.fromEntries(POOLS) }))
    .catch(() => {});
}
let lastGtCall = 0;

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const DEX = "https://api.dexscreener.com/latest/dex/tokens";
const BN = "https://api.binance.com/api/v3/klines";
const PF = "https://frontend-api-v3.pump.fun";
const GT_HEADERS = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, headers) {
  const origin = new URL(url).origin;
  if (Date.now() < (PAUSED.get(origin) || 0)) {
    if (currentTrace) currentTrace.push(`paused ${origin}`);
    return null;
  }
  if (origin === new URL(GT).origin) {
    const wait = lastGtCall + GT_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastGtCall = Date.now();
  }
  try {
    const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(6000) });
    HOST_LOG.set(origin, { status: r.status, at: new Date().toISOString() });
    if (currentTrace) currentTrace.push(`${r.status} ${url.replace(/^https:\/\//, "").slice(0, 110)}`);
    if (r.status === 429) PAUSED.set(origin, Date.now() + 60000);
    if (r.status === 403) PAUSED.set(origin, Date.now() + 600000);
    return r.ok ? await r.json() : null;
  } catch (e) {
    HOST_LOG.set(origin, { status: String(e?.name || "error"), at: new Date().toISOString() });
    if (currentTrace) currentTrace.push(`${e?.name || "error"} ${url.replace(/^https:\/\//, "").slice(0, 110)}`);
    return null;
  }
}

const gtRows = (j) => {
  const list = j?.data?.attributes?.ohlcv_list;
  return Array.isArray(list) ? list.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
};

async function fromBinance(sym, pair) {
  const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
  const rows = await getJson(`${BN}?symbol=${encodeURIComponent(bnSym)}&interval=5m&limit=288`);
  if (!Array.isArray(rows)) return [];
  return finish(last24h(rows.map((r) => ({ t: Math.floor(Number(r[0]) / 1000), c: Number(r[4]) }))));
}

async function fromPumpFun(mint) {
  const rows = await getJson(`${PF}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=288&timeframe=5`, {
    Accept: "application/json",
  });
  if (!Array.isArray(rows)) return [];
  return finish(
    last24h(
      rows.map((r) => {
        const ts = Number(r.timestamp || 0);
        return { t: ts > 1e12 ? Math.floor(ts / 1000) : ts, c: Number(r.close || 0) };
      })
    )
  );
}

// One call per coin: 5m bars cover the whole day. Only very young coins (few bars)
// spend a second call on 1m detail.
async function fromGecko(pool) {
  const base = `${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute`;
  const m5 = gtRows(await getJson(`${base}?aggregate=5&limit=288`, GT_HEADERS));
  const day = last24h(m5);
  if (day.length >= 40) return finish(day);
  // Young coin: its last 300 real trades usually cover its whole life in fine detail
  const trades = gtTradeRows(await getJson(`${GT}/pools/${encodeURIComponent(pool)}/trades`, GT_HEADERS));
  const merged = combine(trades, m5);
  return finish(merged.length >= day.length ? merged : day);
}

async function solanaLine(addr, pair) {
  if (addr.endsWith("pump")) {
    const pts = await fromPumpFun(addr);
    if (pts.length >= 2) return pts;
  }
  const known = POOLS.get(addr) || (pair && pair !== addr ? pair : "");
  if (known) {
    const pts = await fromGecko(known);
    if (pts.length >= 2) return pts;
  }
  // The pool we had may not be indexed by GeckoTerminal: ask it for the coin's own top pool
  const j = await getJson(`${GT}/tokens/${encodeURIComponent(addr)}/pools?page=1`, GT_HEADERS);
  const gtPool = j?.data?.[0]?.attributes?.address || "";
  if (gtPool && gtPool !== known) {
    POOLS.set(addr, gtPool);
    return fromGecko(gtPool);
  }
  return [];
}

// When nothing is missing, refresh lines that visitors looked at in the last 20 min
function queueRefreshes() {
  const now = Date.now();
  let added = 0;
  for (const [addr, { pair, at }] of ASKED) {
    if (now - at > 1200000) {
      ASKED.delete(addr);
      continue;
    }
    const cached = CACHE.get(addr);
    if (!cached || now - cached.ts > LINE_TTL - 60000) {
      QUEUE.set(addr, { addr, pair, wantedAt: now + 1e7 + added });
      added++;
      if (added >= 20) break;
    }
  }
  return added > 0;
}

async function runWorker() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    while (QUEUE.size > 0 || queueRefreshes()) {
      // Oldest request first; drop coins nobody has asked about for 10 min
      const next = [...QUEUE.values()].sort((a, b) => a.wantedAt - b.wantedAt)[0];
      QUEUE.delete(next.addr);
      if (next.wantedAt < Date.now() + 1e6 && Date.now() - next.wantedAt > 600000) continue;
      currentTrace = [];
      const pts = await solanaLine(next.addr, next.pair).catch(() => []);
      if (pts.length < 2) TRACES.set(next.addr, { at: new Date().toISOString(), steps: currentTrace });
      else TRACES.delete(next.addr);
      currentTrace = null;
      if (TRACES.size > 30) TRACES.delete(TRACES.keys().next().value);
      const gtPaused = Date.now() < (PAUSED.get(new URL(GT).origin) || 0);
      // A paused data host is not "no data": leave it uncached so it is retried
      const prev = CACHE.get(next.addr);
      if (pts.length >= 2) {
        CACHE.set(next.addr, { pts, ts: Date.now() });
        saveToDisk();
      }
      // Keep an older good line rather than replacing it with "no data"
      else if (!gtPaused && !(prev?.pts?.length && Date.now() - prev.ts < STALE_MAX)) CACHE.set(next.addr, { pts, ts: Date.now() });
      else if (prev) prev.ts = Date.now() - LINE_TTL + EMPTY_TTL;
      if (gtPaused) await sleep(5000);
    }
  } finally {
    workerRunning = false;
  }
}

async function resolvePools(mints) {
  const unknown = mints.filter((m) => !POOLS.has(m)).slice(0, 30);
  if (unknown.length === 0) return;
  const dj = await getJson(`${DEX}/${unknown.join(",")}`);
  const bestLiq = new Map();
  (dj?.pairs || []).forEach((p) => {
    if (p.chainId !== "solana") return;
    const m = p.baseToken?.address;
    const liq = Number(p.liquidity?.usd || 0);
    if (m && p.pairAddress && liq >= (bestLiq.get(m) || 0)) {
      bestLiq.set(m, liq);
      POOLS.set(m, p.pairAddress);
    }
  });
}

export async function POST(request) {
  try {
    const body = await request.json();
    const items = Array.isArray(body?.items) ? body.items.slice(0, 120) : [];
    const sparks = {};
    const binance = [];
    const toQueue = [];

    items.forEach((item, idx) => {
      const addr = String(item?.addr || "").trim();
      if (!addr) return;
      const pair = String(item?.pair || "").trim();
      const cached = CACHE.get(addr);
      const age = cached ? Date.now() - cached.ts : Infinity;
      if (cached?.pts?.length && age < STALE_MAX) sparks[addr] = cached.pts; // instant, even if old
      if (addr.length >= 32) ASKED.set(addr, { pair, at: Date.now() });
      const fresh = cached && age < (cached.pts.length ? LINE_TTL : EMPTY_TTL);
      if (fresh || (cached?.pts?.length && addr.length >= 32)) return; // old Solana lines refresh in the background
      if (addr.length < 32) binance.push(item);
      else toQueue.push({ addr, pair, idx });
    });

    // Binance has no tight limit: answer those right away
    await Promise.all(
      binance.map(async (item) => {
        const addr = String(item.addr).trim();
        const pts = await fromBinance(String(item.sym || "").toUpperCase(), String(item.pair || "")).catch(() => []);
        CACHE.set(addr, { pts, ts: Date.now() });
        if (pts.length) sparks[addr] = pts;
      })
    );

    // Solana: resolve pools in batches of 30 (DexScreener), then queue in table order
    for (let i = 0; i < toQueue.length; i += 30) {
      await resolvePools(toQueue.slice(i, i + 30).map((x) => x.addr));
    }
    const now = Date.now();
    toQueue.forEach(({ addr, pair, idx }) => {
      const existing = QUEUE.get(addr);
      QUEUE.set(addr, { addr, pair, wantedAt: existing ? Math.min(existing.wantedAt, now) : now + idx });
    });
    runWorker();

    return NextResponse.json({ sparks, pending: QUEUE.size });
  } catch {
    return NextResponse.json({ sparks: {}, pending: 0 });
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  if (!searchParams.get("status")) return NextResponse.json({ ok: true });
  const lines = [...CACHE.values()];
  return NextResponse.json({
    queue: QUEUE.size,
    workerRunning,
    savedFile: DISK_FILE,
    cachedWithLine: lines.filter((c) => c.pts.length > 0).length,
    cachedEmpty: lines.filter((c) => c.pts.length === 0).length,
    pausedHosts: Object.fromEntries(
      [...PAUSED].filter(([, until]) => until > Date.now()).map(([h, until]) => [h, new Date(until).toISOString()])
    ),
    lastReplyByHost: Object.fromEntries(HOST_LOG),
    emptyCoins: Object.fromEntries([...TRACES].slice(-12)),
  });
}
