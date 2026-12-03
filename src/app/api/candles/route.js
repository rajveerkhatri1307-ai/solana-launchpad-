import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = (searchParams.get("mint") || "").trim();
  const cgId = (searchParams.get("cgId") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  const sym = (searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = (searchParams.get("tf") || "1d").toLowerCase();
  const nowPrice = Number(searchParams.get("price") || 0);

  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".");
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

  // 1. CoinGecko Official OHLC Candlesticks (for all 15,000+ CoinGecko coins)
  const targetCgId = cgId || (mint && mint.length < 32 ? mint : "");
  if (targetCgId) {
    try {
      const days = tf === "15m" ? 1 : tf === "1h" ? 7 : 30;
      const cgRes = await fetch(
        `${cgOrigin}/api/v3/coins/${encodeURIComponent(targetCgId)}/ohlc?vs_currency=usd&days=${days}`,
        { next: { revalidate: 60 } }
      );
      if (cgRes.ok) {
        const list = await cgRes.json();
        if (Array.isArray(list) && list.length >= 2) {
          const bars = list.map(([t, o, h, l, c]) => ({
            t: Math.floor(Number(t) / 1000),
            o: Number(o),
            h: Number(h),
            l: Number(l),
            c: Number(c),
            v: 0,
          }));
          return NextResponse.json({ bars: normalizeLast(bars), source: "coingecko" });
        }
      }
    } catch {}
  }

  // 2. Solana On-Chain Pool OHLCV (GeckoTerminal via pairAddress or DexScreener)
  if (mint && mint.length >= 32) {
    try {
      let poolAddr = pair.length >= 32 ? pair : "";
      if (!poolAddr) {
        const dRes = await fetch(`${dexOrigin}/latest/dex/tokens/${encodeURIComponent(mint)}`, { cache: "no-store" });
        if (dRes.ok) {
          const dJson = await dRes.json();
          const solPairs = (dJson.pairs || []).filter((p) => p.chainId === "solana");
          solPairs.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
          poolAddr = solPairs.at(0)?.pairAddress || "";
        }
      }
      if (poolAddr) {
        const agg = tf === "15m" ? 5 : 15;
        const gtRes = await fetch(
          `${gtOrigin}/api/v2/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/minute?aggregate=${agg}&limit=120`,
          { headers: { Accept: "application/json;version=20230302" }, cache: "no-store" }
        );
        if (gtRes.ok) {
          const gtJson = await gtRes.json();
          const list = gtJson?.data?.attributes?.ohlcv_list || [];
          const bars = list.map(([t, o, h, l, c, v]) => ({
            t: Number(t),
            o: Number(o),
            h: Number(h),
            l: Number(l),
            c: Number(c),
            v: Number(v || 0),
          }));
          if (bars.length >= 2) return NextResponse.json({ bars: normalizeLast(bars), source: "geckoterminal" });
        }
      }
    } catch {}

    // 3. Direct Pump.fun Real Trade Candlesticks
    try {
      const pfSec = tf === "15m" ? 300 : 900;
      const pfRes = await fetch(`${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=120&timeframe=${pfSec}`, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
        cache: "no-store",
      });
      if (pfRes.ok) {
        const list = await pfRes.json();
        if (Array.isArray(list) && list.length >= 2) {
          const raw = list.map((b) => ({
            t: Number(b.timestamp || 0),
            o: Number(b.open || 0),
            h: Number(b.high || 0),
            l: Number(b.low || 0),
            c: Number(b.close || 0),
            v: Number(b.volume || 0),
          })).filter((b) => b.t > 0 && b.c > 0).sort((a, b) => a.t - b.t);
          if (raw.length >= 2) {
            const scale = nowPrice > 0 && raw.at(-1).c > 0 ? nowPrice / raw.at(-1).c : 1;
            const scaled = raw.map((b) => ({ t: b.t, o: b.o * scale, h: b.h * scale, l: b.l * scale, c: b.c * scale, v: b.v }));
            return NextResponse.json({ bars: normalizeLast(scaled), source: "pumpfun" });
          }
        }
      }
    } catch {}
  }

  // 4. CryptoCompare Exchange OHLCV Fallback
  if (sym) {
    try {
      const ep = tf === "15m" ? "histominute?aggregate=15" : tf === "1h" ? "histohour?aggregate=1" : "histoday?aggregate=1";
      const ccRes = await fetch(`${ccOrigin}/data/v2/${ep}&fsym=${encodeURIComponent(sym)}&tsym=USD&limit=100`, { cache: "no-store" });
      if (ccRes.ok) {
        const ccJson = await ccRes.json();
        const bars = (ccJson?.Data?.Data || []).map((r) => ({
          t: Number(r.time || 0),
          o: Number(r.open || 0),
          h: Number(r.high || 0),
          l: Number(r.low || 0),
          c: Number(r.close || 0),
          v: Number(r.volumeto || 0),
        }));
        if (bars.length >= 2) return NextResponse.json({ bars: normalizeLast(bars), source: "cryptocompare" });
      }
    } catch {}
  }

  return NextResponse.json({ bars: [], source: "empty" });
}
