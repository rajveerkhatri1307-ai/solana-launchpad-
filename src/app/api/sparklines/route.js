import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Real "Last 24h" lines for the coin table: dense 5-minute closes (up to 288 points).
// GeckoTerminal allows ~30 calls/min per server IP, so calls are spaced, pools are
// remembered, results are cached for every visitor, and a 429 pauses GT instead of
// failing every coin.

const SPARK_TTL = 300000; // good lines: 5 min
const EMPTY_TTL = 90000; // no data yet: retry after 90s
const DAY_SEC = 86400;

const SERVER_SPARK_CACHE = new Map(); // addr -> { pts, ts }
const POOL_CACHE = new Map(); // mint -> pool address
let GT_PAUSED_UNTIL = 0;

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const DEX = "https://api.dexscreener.com/latest/dex/tokens";
const BN = "https://api.binance.com/api/v3/klines";
const PF = "https://frontend-api-v3.pump.fun";
const GT_HEADERS = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

function last24hCloses(rows) {
  const cutoff = Math.floor(Date.now() / 1000) - DAY_SEC;
  return rows
    .filter((r) => r.t >= cutoff && r.c > 0 && Number.isFinite(r.c))
    .sort((a, b) => a.t - b.t)
    .map((r) => r.c);
}

async function getJson(url, headers) {
  try {
    const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (r.status === 429 && url.startsWith(GT)) {
      GT_PAUSED_UNTIL = Date.now() + 30000;
      return null;
    }
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

async function gtJson(url) {
  if (Date.now() < GT_PAUSED_UNTIL) return null;
  return getJson(url, GT_HEADERS);
}

async function fromBinance(sym, pair) {
  const bnSym = pair.endsWith("USDT") ? pair : `${sym}USDT`;
  const rows = await getJson(`${BN}?symbol=${encodeURIComponent(bnSym)}&interval=5m&limit=288`);
  if (!Array.isArray(rows)) return [];
  return last24hCloses(rows.map((r) => ({ t: Math.floor(Number(r[0]) / 1000), c: Number(r[4]) })));
}

async function fromPumpFun(mint) {
  const rows = await getJson(`${PF}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=288&timeframe=5`, {
    Accept: "application/json",
  });
  if (!Array.isArray(rows)) return [];
  return last24hCloses(
    rows.map((r) => {
      const ts = Number(r.timestamp || 0);
      return { t: ts > 1e12 ? Math.floor(ts / 1000) : ts, c: Number(r.close || 0) };
    })
  );
}

async function fromGeckoPool(pool) {
  const j = await gtJson(`${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=5&limit=288`);
  const rows = j?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) return [];
  return last24hCloses(rows.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })));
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
        if (pts.length === 0 && Date.now() < GT_PAUSED_UNTIL) return;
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
