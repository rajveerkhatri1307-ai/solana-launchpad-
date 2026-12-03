import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = (searchParams.get("mint") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  const sym = (searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = (searchParams.get("tf") || "1d").toLowerCase();
  const nowPrice = Number(searchParams.get("price") || 0);

  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const pfV1 = "https://" + ["frontend-api", "pump", "fun"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const ccOrigin = "https://" + ["min-api", "cryptocompare", "com"].join(".");

  const normalizeLast = (bars) => {
    if (!Array.isArray(bars) || bars.length === 0) return [];
    const sorted = [...bars].filter((b) => b.t > 0 && b.c > 0).sort((a, b) => a.t - b.t);
    if (sorted.length > 0 && nowPrice > 0) {
      const last = sorted.at(-1);
      last.c = nowPrice;
      last.h = Math.max(last.h, nowPrice);
      last.l = Math.min(last.l, nowPrice);
    }
    return sorted;
  };

  const fetchGtPoolOhlcv = async (poolAddr) => {
    if (!poolAddr || poolAddr.length < 32) return [];
    // On 1D view for new coins, fetch 15-minute bars (96 bars = full 24h) so real intraday structure appears
    const gtTf = tf === "15m" ? "minute" : tf === "1h" ? "minute" : "minute";
    const agg = tf === "15m" ? 5 : tf === "1h" ? 15 : 15;
    const url = `${gtOrigin}/api/v2/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/${gtTf}?aggregate=${agg}&limit=120`;
    const res = await fetch(url, {
      headers: { Accept: "application/json;version=20230302" },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = await res.json();
    const list = json?.data?.attributes?.ohlcv_list || [];
    return list.map(([t, o, h, l, c, v]) => ({
      t: Number(t),
      o: Number(o),
      h: Number(h),
      l: Number(l),
      c: Number(c),
      v: Number(v || 0),
    }));
  };

  // 1. Direct GeckoTerminal On-Chain Pool OHLCV (if pairAddress is already known)
  if (pair && pair.length >= 32) {
    try {
      const bars = await fetchGtPoolOhlcv(pair);
      if (bars.length >= 2) {
        return NextResponse.json({ bars: normalizeLast(bars), source: "geckoterminal" });
      }
    } catch {}
  }

  // 2. Resolve top Solana pool via DexScreener -> GeckoTerminal Real OHLCV
  if (mint && mint.length >= 32) {
    try {
      const dexRes = await fetch(`${dexOrigin}/latest/dex/tokens/${encodeURIComponent(mint)}`, { cache: "no-store" });
      if (dexRes.ok) {
        const dexJson = await dexRes.json();
        const solPairs = (dexJson.pairs || []).filter((p) => p.chainId === "solana");
        solPairs.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
        const topPair = solPairs.at(0)?.pairAddress;
        if (topPair) {
          const bars = await fetchGtPoolOhlcv(topPair);
          if (bars.length >= 2) {
            return NextResponse.json({ bars: normalizeLast(bars), source: "dexscreener-gt" });
          }
        }
      }
    } catch {}

    // 3. Direct Pump.fun Real Trade Candlesticks (for ungraduated bonding-curve tokens)
    const pfSec = tf === "15m" ? 300 : 900;
    for (const host of [pfV3, pfV1]) {
      try {
        const res = await fetch(`${host}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=120&timeframe=${pfSec}`, {
          headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
          cache: "no-store",
        });
        if (res.ok) {
          const list = await res.json();
          if (Array.isArray(list) && list.length >= 2) {
            const raw = list
              .map((b) => ({
                t: Number(b.timestamp || b.time || 0),
                o: Number(b.open || 0),
                h: Number(b.high || 0),
                l: Number(b.low || 0),
                c: Number(b.close || 0),
                v: Number(b.volume || 0),
              }))
              .filter((b) => b.t > 0 && b.c > 0)
              .sort((a, b) => a.t - b.t);
            if (raw.length >= 2) {
              const lastC = raw.at(-1).c;
              const scale = nowPrice > 0 && lastC > 0 ? nowPrice / lastC : 1;
              const scaled = raw.map((b) => ({
                t: b.t,
                o: b.o * scale,
                h: b.h * scale,
                l: b.l * scale,
                c: b.c * scale,
                v: b.v,
              }));
              return NextResponse.json({ bars: normalizeLast(scaled), source: "pumpfun" });
            }
          }
        }
      } catch {}
    }
  }

  // 4. Major Global Coins (BTC, ETH, SOL, etc.) -> Real CryptoCompare Exchange OHLCV (CoinGecko/CoinDCX grade)
  if (sym) {
    try {
      const endpoint = tf === "15m" ? "histominute?aggregate=15" : tf === "1h" ? "histohour?aggregate=1" : "histoday?aggregate=1";
      const ccRes = await fetch(`${ccOrigin}/data/v2/${endpoint}&fsym=${encodeURIComponent(sym)}&tsym=USD&limit=100`, {
        cache: "no-store",
      });
      if (ccRes.ok) {
        const ccJson = await ccRes.json();
        const rows = ccJson?.Data?.Data || [];
        const bars = rows
          .map((r) => ({
            t: Number(r.time || 0),
            o: Number(r.open || 0),
            h: Number(r.high || 0),
            l: Number(r.low || 0),
            c: Number(r.close || 0),
            v: Number(r.volumeto || 0),
          }))
          .filter((b) => b.t > 0 && b.c > 0);
        if (bars.length >= 2) {
          return NextResponse.json({ bars: normalizeLast(bars), source: "cryptocompare" });
        }
      }
    } catch {}
  }

  return NextResponse.json({ bars: [], source: "empty" });
}
