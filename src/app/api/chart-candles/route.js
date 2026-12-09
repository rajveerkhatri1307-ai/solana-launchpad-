import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CANDLE_CACHE = new Map();

const TF_CONFIG = {
  "1m": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1 },
  "5m": { gtType: "minute", gtAgg: 5, bnInt: "5m", pfTf: 5 },
  "15m": { gtType: "minute", gtAgg: 15, bnInt: "15m", pfTf: 15 },
  "1h": { gtType: "hour", gtAgg: 1, bnInt: "1h", pfTf: 60 },
  "4h": { gtType: "hour", gtAgg: 4, bnInt: "4h", pfTf: 240 },
  "1d": { gtType: "day", gtAgg: 1, bnInt: "1d", pfTf: 1440 },
};

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = TF_CONFIG[searchParams.get("tf")] ? searchParams.get("tf") : "15m";
  const cfg = TF_CONFIG[tf];

  const cacheKey = `${mint || symbol}_${pair}_${tf}`;
  const cached = CANDLE_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 8000) {
    return NextResponse.json({ candles: cached.data, source: cached.source });
  }

  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

  // 1. Global Spot Coin (BTC, ETH, SOL, etc.) -> Exact Binance / CoinGecko OHLCV
  if (!isSolana) {
    const bnSym = pair.endsWith("USDT") ? pair : `${symbol}USDT`;
    try {
      const res = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=${cfg.bnInt}&limit=120`, {
        cache: "no-store",
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const candles = rows
            .map((r) => ({
              time: Math.floor(Number(r[0]) / 1000),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5]),
            }))
            .filter((c) => c.close > 0);

          if (candles.length > 0) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "spot_ohlcv", ts: Date.now() });
            return NextResponse.json({ candles, source: "spot_ohlcv" });
          }
        }
      }
    } catch {}
    return NextResponse.json({ candles: [], source: "none" });
  }

  // 2. Solana / Pump.fun Coin -> Resolve Primary Pool via DexScreener + GeckoTerminal
  let poolAddr = pair && pair !== mint ? pair : "";
  if (!poolAddr) {
    try {
      const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" });
      if (dRes.ok) {
        const dJson = await dRes.json();
        const bestPair = (dJson?.pairs || [])
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
        if (bestPair?.pairAddress) poolAddr = bestPair.pairAddress;
      }
    } catch {}
  }

  if (!poolAddr) {
    try {
      const pRes = await fetch(`${gtOrigin}/tokens/${encodeURIComponent(mint)}/pools?page=1`, {
        headers: gtHeaders,
        cache: "no-store",
      });
      if (pRes.ok) {
        const pJson = await pRes.json();
        poolAddr = pJson?.data?.[0]?.attributes?.address || "";
      }
    } catch {}
  }

  // Try GeckoTerminal DEX OHLCV (powers CoinGecko DEX charts)
  if (poolAddr && poolAddr !== mint) {
    try {
      const oRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${cfg.gtType}?aggregate=${cfg.gtAgg}&limit=120`,
        { headers: gtHeaders, cache: "no-store" }
      );
      if (oRes.ok) {
        const oJson = await oRes.json();
        const rawList = oJson?.data?.attributes?.ohlcv_list || [];
        if (rawList.length >= 2) {
          const candles = rawList
            .slice()
            .reverse()
            .map((r) => ({
              time: Number(r[0]),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5] || 0),
            }))
            .filter((c) => c.close > 0);

          if (candles.length >= 2) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "geckoterminal", ts: Date.now() });
            return NextResponse.json({ candles, source: "geckoterminal" });
          }
        }
      }
    } catch {}
  }

  // 3. Fallback for Ungraduated Pump.fun Bonding Curve Coins -> Pump.fun Native Candlesticks API
  try {
    const pfRes = await fetch(`${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=120&timeframe=${cfg.pfTf}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
    });
    if (pfRes.ok) {
      const pfRows = await pfRes.json();
      if (Array.isArray(pfRows) && pfRows.length > 0) {
        const candles = pfRows
          .map((r) => ({
            time: Math.floor(Number(r.timestamp || 0) / (r.timestamp > 1e12 ? 1000 : 1)),
            open: Number(r.open || 0),
            high: Number(r.high || 0),
            low: Number(r.low || 0),
            close: Number(r.close || 0),
            volume: Number(r.volume || 0),
          }))
          .filter((c) => c.close > 0);

        if (candles.length > 0) {
          CANDLE_CACHE.set(cacheKey, { data: candles, source: "pumpfun", ts: Date.now() });
          return NextResponse.json({ candles, source: "pumpfun" });
        }
      }
    }
  } catch {}

  return NextResponse.json({ candles: [], source: "none" });
}
