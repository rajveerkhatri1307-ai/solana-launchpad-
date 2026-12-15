import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Real OHLC candles from CoinGecko for big coins Binance doesn't list (Monero, Kaspa,
// LEO, OKB, Cronos, Mantle, Pi...). CoinGecko picks the candle size from the range:
// 1 day -> 30m candles, 30 days -> 4h, 365 days -> 4 days. Cached 5 minutes, so every
// visitor shares one request (CoinGecko's free API allows few per minute).
const CACHE = new Map(); // key -> { t, candles }
const INFLIGHT = new Map();
const TTL = 5 * 60 * 1000; // fresh for 5 min; older copies are still served when CoinGecko is busy
const RANGES = {
  short: { days: 1, tf: "30m" },
  mid: { days: 30, tf: "4h" },
  long: { days: 365, tf: "4d" },
};

function rangeFor(tf) {
  if (tf === "1d") return "long";
  if (tf === "4h") return "mid";
  return "short";
}

async function load(id, range) {
  const { days } = RANGES[range];
  const r = await fetch(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/ohlc?vs_currency=usd&days=${days}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error("coingecko " + r.status);
  const rows = await r.json();
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const [ms, o, h, l, c] = row.map(Number);
    const time = Math.floor(ms / 1000);
    if (!(time > 0 && o > 0 && h > 0 && l > 0 && c > 0) || seen.has(time)) continue;
    seen.add(time);
    out.push({ time, open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c, volume: 0 });
  }
  return out.sort((a, b) => a.time - b.time);
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = String(searchParams.get("id") || "").trim().toLowerCase();
  const range = rangeFor(String(searchParams.get("tf") || ""));
  if (!/^[a-z0-9-]{1,100}$/.test(id)) return NextResponse.json({ candles: [], error: "bad id" }, { status: 400 });
  const key = `${id}|${range}`;
  const hit = CACHE.get(key);
  const fresh = hit && Date.now() - hit.t < TTL;
  if (!fresh) {
    if (!INFLIGHT.has(key)) {
      INFLIGHT.set(
        key,
        load(id, range)
          .then((candles) => {
            if (candles.length) CACHE.set(key, { t: Date.now(), candles });
            return candles;
          })
          .catch(() => null)
          .finally(() => INFLIGHT.delete(key))
      );
    }
    const got = await INFLIGHT.get(key);
    if (got && got.length) return NextResponse.json({ candles: got, tf: RANGES[range].tf, source: "coingecko" });
  }
  const c = CACHE.get(key);
  // An older copy beats nothing when CoinGecko is busy; it is still real data
  return NextResponse.json({ candles: c ? c.candles : [], tf: RANGES[range].tf, source: "coingecko" });
}
