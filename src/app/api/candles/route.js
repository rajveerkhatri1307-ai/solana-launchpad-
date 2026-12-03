import { NextResponse } from "next/server";

export const revalidate = 15;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = (searchParams.get("mint") || "").trim();
  const cgId = (searchParams.get("cgId") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  const tf = (searchParams.get("tf") || "1d").toLowerCase();
  const nowPrice = Number(searchParams.get("price") || 0);

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const finalizeBars = (bars) => {
    const clean = (bars || [])
      .filter((b) => Number(b.t) > 0 && Number(b.c) > 0)
      .sort((a, b) => a.t - b.t);
    if (clean.length > 0 && nowPrice > 0) {
      const last = clean.at(-1);
      last.c = nowPrice;
      last.h = Math.max(last.h, nowPrice);
      last.l = Math.min(last.l, nowPrice);
    }
    return clean;
  };

  // 1. CoinGecko Official OHLC (BTC, ETH, SOL, and all 15,000+ CoinGecko coins)
  const targetCgId = cgId || (mint && mint.length < 32 ? mint : "");
  if (targetCgId) {
    try {
      const days = tf === "15m" ? 1 : tf === "1h" ? 7 : 30;
      const res = await fetch(
        `${cgOrigin}/api/v3/coins/${encodeURIComponent(targetCgId)}/ohlc?vs_currency=usd&days=${days}`,
        { next: { revalidate: 30 } }
      );
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length >= 2) {
          const bars = list.map(([t, o, h, l, c]) => ({
            t: Math.floor(Number(t) / 1000),
            o: Number(o),
            h: Number(h),
            l: Number(l),
            c: Number(c),
          }));
          return NextResponse.json({ bars: finalizeBars(bars), source: "coingecko" });
        }
      }
    } catch {}
  }

  // 2. Solana & Pump.fun On-Chain OHLCV via GeckoTerminal (indexes Pump.fun, PumpSwap, Raydium, Meteora)
  if (mint && mint.length >= 32) {
    try {
      let poolAddr = pair.length >= 32 ? pair : "";
      if (!poolAddr) {
        const poolsRes = await fetch(
          `${gtOrigin}/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
          { headers: gtHeaders, next: { revalidate: 30 } }
        );
        if (poolsRes.ok) {
          const poolsJson = await poolsRes.json();
          poolAddr = poolsJson?.data?.at(0)?.attributes?.address || "";
        }
      }

      if (poolAddr) {
        const timeframe = tf === "1d" ? "hour" : "minute";
        const agg = tf === "15m" ? 5 : tf === "1h" ? 15 : 1;
        const ohlcvRes = await fetch(
          `${gtOrigin}/api/v2/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/${timeframe}?aggregate=${agg}&limit=120`,
          { headers: gtHeaders, next: { revalidate: 15 } }
        );
        if (ohlcvRes.ok) {
          const ohlcvJson = await ohlcvRes.json();
          const list = ohlcvJson?.data?.attributes?.ohlcv_list || [];
          if (Array.isArray(list) && list.length >= 2) {
            const bars = list.map(([t, o, h, l, c]) => ({
              t: Number(t),
              o: Number(o),
              h: Number(h),
              l: Number(l),
              c: Number(c),
            }));
            return NextResponse.json({ bars: finalizeBars(bars), source: "geckoterminal" });
          }
        }
      }
    } catch {}
  }

  return NextResponse.json({ bars: [], source: "none" });
}
