import { NextResponse } from "next/server";
import { cgRangeFor } from "../../cgOhlc";
import { cgRowsToCandles } from "../../cgOhlc";

export const dynamic = "force-dynamic";

// Real OHLC candles from CoinGecko for big coins Binance doesn't list (Monero, Kaspa,
// LEO, OKB, Cronos, Mantle, Pi...). CoinGecko picks the candle size from the range:
// 1 day -> 30m candles, 30 days -> 4h, 365 days -> 4 days. Cached 5 minutes, so every
// visitor shares one request (CoinGecko's free API allows few per minute).
const CACHE = new Map(); // key -> { t, candles }
const INFLIGHT = new Map();
const TTL = 5 * 60 * 1000; // fresh for 5 min; older copies are still served when CoinGecko is busy
async function load(id, tf) {
  const range = cgRangeFor(tf);
  const r = await fetch(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/ohlc?vs_currency=usd&days=${range.days}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error("coingecko " + r.status);
  return cgRowsToCandles(await r.json(), range);
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = String(searchParams.get("id") || "").trim().toLowerCase();
  const tfIn = String(searchParams.get("tf") || "");
  const range = cgRangeFor(tfIn).tf;
  if (!/^[a-z0-9-]{1,100}$/.test(id)) return NextResponse.json({ candles: [], error: "bad id" }, { status: 400 });
  const key = `${id}|${range}`;
  const hit = CACHE.get(key);
  const fresh = hit && Date.now() - hit.t < TTL;
  if (!fresh) {
    if (!INFLIGHT.has(key)) {
      INFLIGHT.set(
        key,
        load(id, tfIn)
          .then((candles) => {
            if (candles.length) CACHE.set(key, { t: Date.now(), candles });
            return candles;
          })
          .catch(() => null)
          .finally(() => INFLIGHT.delete(key))
      );
    }
    const got = await INFLIGHT.get(key);
    if (got && got.length) return NextResponse.json({ candles: got, tf: range, source: "coingecko" });
  }
  const c = CACHE.get(key);
  // An older copy beats nothing when CoinGecko is busy; it is still real data
  return NextResponse.json({ candles: c ? c.candles : [], tf: range, source: "coingecko" });
}
