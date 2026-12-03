import { NextResponse } from "next/server";
import { fetchSolanaFirehose } from "./solanaFeeds";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const pageNum = Math.max(1, Number(searchParams.get("page") || 1));

  const map = await fetchSolanaFirehose(pageNum);

  if (pageNum === 1) {
    const cpUrl = "https://" + ["api", "coinpaprika", "com"].join(".") + "/v1/tickers?quotes=USD";
    const cgUrl = "https://" + ["api", "coingecko", "com"].join(".") + "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=1h,24h";
    const imgHost = "https://" + ["static", "coinpaprika", "com"].join(".");

    const [cgRes, cpRes] = await Promise.allSettled([
      fetch(cgUrl, { next: { revalidate: 30 } }).then((r) => r.json()),
      fetch(cpUrl, { next: { revalidate: 30 } }).then((r) => r.json()),
    ]);

    const sparkBySym = new Map();
    if (cgRes.status === "fulfilled" && Array.isArray(cgRes.value)) {
      cgRes.value.forEach((c) => {
        const sym = (c.symbol || "").toUpperCase();
        if (sym && Array.isArray(c.sparkline_in_7d?.price)) sparkBySym.set(sym, c.sparkline_in_7d.price.slice(-24));
      });
    }

    if (cpRes.status === "fulfilled" && Array.isArray(cpRes.value)) {
      for (let i = 0; i < cpRes.value.length && map.size < 5000; i++) {
        const c = cpRes.value.at(i);
        const q = c?.quotes?.USD || {};
        const vol = Number(q.volume_24h || 0);
        const h24 = Number(q.percent_change_24h || 0);
        // Filter out broken CoinPaprika tickers with fake +500,000% spikes or low volume
        if (vol < 25000 || Math.abs(h24) > 2500) continue;

        const key = c.id || c.symbol;
        const sym = (c.symbol || "CRYPTO").toUpperCase();
        if (!map.has(key)) {
          map.set(key, {
            pairAddress: sym + "USDT",
            baseToken: { address: key, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
            info: { imageUrl: `${imgHost}/coin/${c.id}/logo.png` },
            priceUsd: Number(q.price || 0),
            sparkline: sparkBySym.get(sym) || null,
            priceChange: { m5: Number((q.percent_change_1h || 0) * 0.2), h1: Number(q.percent_change_1h || 0), h6: Number(q.percent_change_6h || 0), h24 },
            volume: { h24: vol },
            liquidity: { usd: Math.round(vol * 0.35) },
            marketCap: Number(q.market_cap || 0),
          });
        }
      }
    }
  }

  return NextResponse.json({ coins: Array.from(map.values()), page: pageNum });
}
