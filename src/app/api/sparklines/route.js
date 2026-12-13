import { NextResponse } from "next/server";
import { last24h, combine, finish, DAY_SEC } from "../../sparkMath";

export const dynamic = "force-dynamic";

// Real "Last 24h" lines for the coin table: 1-minute closes for the recent hours plus
// 5-minute closes for the rest of the day, thinned to ~320 points keeping real highs/lows.
// GeckoTerminal allows ~30 calls/min per server IP, so calls are spaced, pools are
// remembered, results are cached for every visitor, and a 429 pauses GT instead of
// failing every coin.

const SPARK_TTL = 300000; // good lines: 5 min
const EMPTY_TTL = 90000; // no data yet: retry after 90s

const SERVER_SPARK_CACHE = new Map(); // addr -> { pts, ts }
const POOL_CACHE = new Map(); // mint -> pool address

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const DEX = "https://api.dexscreener.com/latest/dex/tokens";
const BN = "https://api.binance.com/api/v3/klines";
const PF = "https://frontend-api-v3.pump.fun";
const GT_HEADERS = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

// Data sites often block shared hosting IPs: on 403/429 stop asking that host for a while
// so the request returns quickly and the visitor's browser fills the gaps instead.
const PAUSED = new Map(); // origin -> until

async function getJson(url, headers) {
  const origin = new URL(url).origin;
  if (Date.now() < (PAUSED.get(origin) || 0)) return null;
  try {
    const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (r.status === 429) PAUSED.set(origin, Date.now() + 30000);
    if (r.status === 403) PAUSED.set(origin, Date.now() + 300000);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

const gtPaused = () => Date.now() < (PAUSED.get(new URL(GT).origin) || 0);

async function gtJson(url) {
  return getJson(url, GT_HEADERS);
}

async function fromBinance(sym, pair) {
  const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
  const q = `${BN}?symbol=${encodeURIComponent(bnSym)}`;
  const [m1, m5] = await Promise.all([getJson(`${q}&interval=1m&limit=1000`), getJson(`${q}&interval=5m&limit=288`)]);
  const map = (rows) => (Array.isArray(rows) ? rows.map((r) => ({ t: Math.floor(Number(r[0]) / 1000), c: Number(r[4]) })) : []);
  return finish(combine(map(m1), map(m5)));
}

async function fromPumpFun(mint) {
  const base = `${PF}/candlesticks/${encodeURIComponent(mint)}?offset=0`;
  const hdr = { Accept: "application/json" };
  const map = (rows) =>
    Array.isArray(rows)
      ? rows.map((r) => {
          const ts = Number(r.timestamp || 0);
          return { t: ts > 1e12 ? Math.floor(ts / 1000) : ts, c: Number(r.close || 0) };
        })
      : [];
  const m1 = map(await getJson(`${base}&limit=1000&timeframe=1`, hdr));
  const f = last24h(m1);
  // Only ask for 5m bars when 1m history does not reach back a full day
  const needOlder = f.length === 0 || f[0].t > Math.floor(Date.now() / 1000) - DAY_SEC + 600;
  const m5 = needOlder && (m1.length >= 900 || m1.length === 0) ? map(await getJson(`${base}&limit=288&timeframe=5`, hdr)) : [];
  return finish(combine(m1, m5));
}

async function fromGeckoPool(pool) {
  const url = (agg, limit) => `${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=${agg}&limit=${limit}`;
  const map = (j) => {
    const rows = j?.data?.attributes?.ohlcv_list;
    return Array.isArray(rows) ? rows.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
  };
  const m1 = map(await gtJson(url(1, 1000)));
  const f = last24h(m1);
  const needOlder = f.length === 0 || f[0].t > Math.floor(Date.now() / 1000) - DAY_SEC + 600;
  // 1000 one-minute bars cover ~16.7h; older pools need 5m bars for the rest of the day
  const m5 = needOlder && (m1.length >= 900 || m1.length === 0) ? map(await gtJson(url(5, 288))) : [];
  return finish(combine(m1, m5));
}

async function findGeckoPool(mint) {
  const j = await gtJson(`${GT}/tokens/${encodeURIComponent(mint)}/pools?page=1`);
  return j?.data?.[0]?.attributes?.address || "";
}

async function sparkFor(item) {
  const addr = String(item?.addr || "").trim();
  const sym = String(item?.sym || "").toUpperCase();
  const pair = String(item?.pair || "").trim();

  if (addr.length < 32) return fromBinance(sym, pair);

  // Pump.fun coins: Pump.fun's own candles first (does not use GeckoTerminal quota)
  if (addr.endsWith("pump")) {
    const pts = await fromPumpFun(addr);
    if (pts.length >= 2) return pts;
  }

  const pools = [POOL_CACHE.get(addr), pair && pair !== addr ? pair : ""].filter(Boolean);
  for (const pool of [...new Set(pools)]) {
    const pts = await fromGeckoPool(pool);
    if (pts.length >= 2) {
      POOL_CACHE.set(addr, pool);
      return pts;
    }
  }

  if (pools.length === 0) {
    const pool = await findGeckoPool(addr);
    if (pool) {
      POOL_CACHE.set(addr, pool);
      const pts = await fromGeckoPool(pool);
      if (pts.length >= 2) return pts;
    }
  }

  if (!addr.endsWith("pump")) {
    const pts = await fromPumpFun(addr);
    if (pts.length >= 2) return pts;
  }
  return [];
}

export async function POST(request) {
  try {
    const body = await request.json();
    const items = Array.isArray(body?.items) ? body.items.slice(0, 40) : [];
    const sparks = {};
    const toFetch = [];

    for (const item of items) {
      const addr = String(item?.addr || "").trim();
      if (!addr) continue;
      const cached = SERVER_SPARK_CACHE.get(addr);
      const ttl = cached?.pts?.length ? SPARK_TTL : EMPTY_TTL;
      if (cached && Date.now() - cached.ts < ttl) {
        if (cached.pts.length) sparks[addr] = cached.pts;
      } else {
        toFetch.push(item);
      }
    }

    // One DexScreener call resolves the most liquid pool for every unknown mint
    const unknown = toFetch.map((x) => String(x.addr)).filter((a) => a.length >= 32 && !POOL_CACHE.has(a)).slice(0, 30);
    if (unknown.length > 0) {
      const dj = await getJson(`${DEX}/${unknown.join(",")}`);
      const bestLiq = new Map();
      (dj?.pairs || []).forEach((p) => {
        if (p.chainId !== "solana") return;
        const m = p.baseToken?.address;
        const liq = Number(p.liquidity?.usd || 0);
        if (m && p.pairAddress && liq >= (bestLiq.get(m) || 0)) {
          bestLiq.set(m, liq);
          POOL_CACHE.set(m, p.pairAddress);
        }
      });
    }

    // 3 at a time with a short gap keeps GeckoTerminal under its per-minute limit
    for (let i = 0; i < toFetch.length; i += 3) {
      const group = toFetch.slice(i, i + 3);
      const results = await Promise.all(group.map((item) => sparkFor(item).catch(() => [])));
      group.forEach((item, k) => {
        const addr = String(item.addr).trim();
        const pts = results[k];
        // A GT pause is not "no data": leave uncached so the next call retries
        if (pts.length === 0 && gtPaused()) return;
        SERVER_SPARK_CACHE.set(addr, { pts, ts: Date.now() });
        if (pts.length) sparks[addr] = pts;
      });
      if (i + 3 < toFetch.length) await new Promise((r) => setTimeout(r, 400));
    }

    return NextResponse.json({ sparks });
  } catch {
    return NextResponse.json({ sparks: {} });
  }
}
