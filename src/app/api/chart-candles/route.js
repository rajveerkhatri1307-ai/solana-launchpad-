import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CANDLE_CACHE = new Map();

const TF_CONFIG = {
  "15s": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 15, subMinute: true },
  "30s": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 30, subMinute: true },
  "1m": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 60 },
  "5m": { gtType: "minute", gtAgg: 5, bnInt: "5m", pfTf: 5, sec: 300 },
  "15m": { gtType: "minute", gtAgg: 15, bnInt: "15m", pfTf: 15, sec: 900 },
  "1h": { gtType: "hour", gtAgg: 1, bnInt: "1h", pfTf: 60, sec: 3600 },
  "4h": { gtType: "hour", gtAgg: 4, bnInt: "4h", pfTf: 240, sec: 14400 },
  "1d": { gtType: "day", gtAgg: 1, bnInt: "1d", pfTf: 1440, sec: 86400 },
};

function sanitizeCandles(rawCandles) {
  const valid = (rawCandles || []).filter(
    (c) =>
      Number.isFinite(c.time) &&
      c.time > 0 &&
      Number.isFinite(c.open) &&
      c.open > 0 &&
      Number.isFinite(c.high) &&
      c.high > 0 &&
      Number.isFinite(c.low) &&
      c.low > 0 &&
      Number.isFinite(c.close) &&
      c.close > 0
  );
  valid.sort((a, b) => a.time - b.time);

  for (let i = 1; i < valid.length; i++) {
    valid[i].open = valid[i - 1].close;
    valid[i].high = Math.max(valid[i].high, valid[i].open, valid[i].close);
    valid[i].low = Math.min(valid[i].low, valid[i].open, valid[i].close);
  }
  return valid;
}

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = TF_CONFIG[searchParams.get("tf")] ? searchParams.get("tf") : "1m";
  const cfg = TF_CONFIG[tf];

  const cacheKey = `${mint || symbol}_${pair}_${tf}`;
  const cached = CANDLE_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5000) {
    return NextResponse.json({ candles: cached.data, source: cached.source });
  }

  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

  // 1. Global Spot Coin -> Exact Binance Spot Intraday OHLCV
  if (!isSolana) {
    const bnSym = pair.endsWith("USDT") ? pair : `${symbol}USDT`;
    try {
      const res = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=${cfg.bnInt}&limit=150`, {
        cache: "no-store",
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const candles = sanitizeCandles(
            rows.map((r) => ({
              time: Math.floor(Number(r[0]) / 1000),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5]),
            }))
          );
          if (candles.length > 0) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "spot_ohlcv", ts: Date.now() });
            return NextResponse.json({ candles, source: "spot_ohlcv" });
          }
        }
      }
    } catch {}
    return NextResponse.json({ candles: [], source: "none" });
  }

  // 2. Resolve Primary Liquidity Pool via DexScreener + GeckoTerminal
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

  // 3. For 15s & 30s ultra-fast intraday timeframes, check real on-chain swaps first
  if (cfg.subMinute) {
    try {
      const ocRes = await fetch(
        `${origin}/api/onchain-candles?mint=${encodeURIComponent(mint)}&pool=${encodeURIComponent(poolAddr)}&tfSec=${cfg.sec}`,
        { cache: "no-store" }
      );
      if (ocRes.ok) {
        const ocJson = await ocRes.json();
        const subCandles = sanitizeCandles(ocJson?.candles || []);
        if (subCandles.length >= 2) {
          CANDLE_CACHE.set(cacheKey, { data: subCandles, source: "onchain_intraday", ts: Date.now() });
          return NextResponse.json({ candles: subCandles, source: "onchain_intraday" });
        }
      }
    } catch {}
  }

  // 4. High-precision GeckoTerminal OHLCV (1m / 5m / 15m / 1h / 4h / 1d)
  if (poolAddr && poolAddr !== mint) {
    try {
      const oRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${cfg.gtType}?aggregate=${cfg.gtAgg}&limit=150`,
        { headers: gtHeaders, cache: "no-store" }
      );
      if (oRes.ok) {
        const oJson = await oRes.json();
        const rawList = oJson?.data?.attributes?.ohlcv_list || [];
        if (rawList.length >= 1) {
          const candles = sanitizeCandles(
            rawList.map((r) => ({
              time: Number(r[0]),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5] || 0),
            }))
          );
          if (candles.length >= 1) {
            CANDLE_CACHE.set(cacheKey, { data: candles, source: "geckoterminal", ts: Date.now() });
            return NextResponse.json({ candles, source: "geckoterminal" });
          }
        }
      }
    } catch {}
  }

  // 5. Pump.fun Native Candlesticks API for active Pump.fun bonding-curve tokens
  try {
    const pfRes = await fetch(
      `${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=150&timeframe=${cfg.pfTf}`,
      { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, cache: "no-store" }
    );
    if (pfRes.ok) {
      const pfRows = await pfRes.json();
      if (Array.isArray(pfRows) && pfRows.length > 0) {
        const candles = sanitizeCandles(
          pfRows.map((r) => ({
            time: Math.floor(Number(r.timestamp || 0) / (r.timestamp > 1e12 ? 1000 : 1)),
            open: Number(r.open || 0),
            high: Number(r.high || 0),
            low: Number(r.low || 0),
            close: Number(r.close || 0),
            volume: Number(r.volume || 0),
          }))
        );
        if (candles.length > 0) {
          CANDLE_CACHE.set(cacheKey, { data: candles, source: "pumpfun", ts: Date.now() });
          return NextResponse.json({ candles, source: "pumpfun" });
        }
      }
    }
  } catch {}

  // 6. Direct On-Chain Solana Mainnet Swap Builder fallback (zero fake candles)
  try {
    const ocRes = await fetch(
      `${origin}/api/onchain-candles?mint=${encodeURIComponent(mint)}&pool=${encodeURIComponent(poolAddr)}&tfSec=${cfg.sec}`,
      { cache: "no-store" }
    );
    if (ocRes.ok) {
      const ocJson = await ocRes.json();
      const candles = sanitizeCandles(ocJson?.candles || []);
      if (candles.length > 0) {
        CANDLE_CACHE.set(cacheKey, { data: candles, source: "solana_onchain", ts: Date.now() });
        return NextResponse.json({ candles, source: "solana_onchain" });
      }
    }
  } catch {}

  return NextResponse.json({ candles: [], source: "none" });
}
