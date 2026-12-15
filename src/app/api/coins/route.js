import { NextResponse } from "next/server";
import { fetchSolanaFirehose } from "./solanaFeeds";

export const revalidate = 60;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const pageNum = Math.max(1, Number(searchParams.get("page") || 1));

  let map = new Map();
  try {
    map = await fetchSolanaFirehose(pageNum);
  } catch {}

  if (pageNum === 1) {
    const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".");
    const cpUrl = "https://" + ["api", "coinpaprika", "com"].join(".") + "/v1/tickers?quotes=USD";
    const imgHost = "https://" + ["static", "coinpaprika", "com"].join(".");

    const [cg1, cg2, cpRes] = await Promise.allSettled([
      fetch(`${cgOrigin}/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h`, { next: { revalidate: 60 } }).then((r) => r.json()),
      fetch(`${cgOrigin}/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=2&sparkline=true&price_change_percentage=1h,24h`, { next: { revalidate: 60 } }).then((r) => r.json()),
      fetch(cpUrl, { next: { revalidate: 60 } }).then((r) => r.json()),
    ]);

    // Map exact launch dates (first_data_at) by symbol from CoinPaprika
    const launchBySym = new Map();
    if (cpRes.status === "fulfilled" && Array.isArray(cpRes.value)) {
      cpRes.value.forEach((c) => {
        const sym = (c?.symbol || "").toUpperCase();
        if (sym && c?.first_data_at && !launchBySym.has(sym)) {
          launchBySym.set(sym, c.first_data_at);
        }
      });
    }

    const sparkBySym = new Map();
    [cg1, cg2].forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value)) return;
      res.value.forEach((c) => {
        const cgId = c?.id || "";
        const price = Number(c?.current_price || 0);
        const sym = (c?.symbol || "CRYPTO").toUpperCase();
        const rawSpark = c?.sparkline_in_7d?.price;
        if (sym && Array.isArray(rawSpark) && rawSpark.length >= 16) {
          sparkBySym.set(sym, rawSpark.filter((v) => Number.isFinite(Number(v))).slice(-25));
        }
        if (!cgId || !price || !Number.isFinite(price) || map.has(cgId)) return;
        const vol = Number(c.total_volume || 0);
        const h1 = Number(c.price_change_percentage_1h_in_currency || 0);
        const h24 = Number(c.price_change_percentage_24h_in_currency || 0);
        map.set(cgId, {
          cgId,
          pairAddress: sym + "USDT",
          createdAt: launchBySym.get(sym) || c.atl_date || null,
          baseToken: { address: cgId, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
          info: { imageUrl: c.image || "" },
          priceUsd: price,
          sparkline: Array.isArray(rawSpark) && rawSpark.length >= 16 ? rawSpark.slice(-25) : null, // this coin's own line
          priceChange: { m5: null, h1: Number(h1.toFixed(2)), h6: null, h24: Number(h24.toFixed(2)) },
          volume: { h24: vol },
          liquidity: { usd: null }, // centralized-exchange coin: no DEX pool liquidity figure
          marketCap: Number(c.market_cap || 0),
        });
      });
    });

    if (cpRes.status === "fulfilled" && Array.isArray(cpRes.value)) {
      for (let i = 0; i < cpRes.value.length; i++) {
        const c = cpRes.value.at(i);
        const q = c?.quotes?.USD || {};
        const price = Number(q.price || 0);
        const vol = Number(q.volume_24h || 0);
        const h24 = Number(q.percent_change_24h || 0);
        if (!price || !Number.isFinite(price) || vol < 100 || Math.abs(h24) > 5000) continue;

        const key = c.id || c.symbol;
        const sym = (c.symbol || "CRYPTO").toUpperCase();
        if (!map.has(key)) {
          map.set(key, {
            pairAddress: sym + "USDT",
            createdAt: c.first_data_at || null,
            baseToken: { address: key, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
            info: { imageUrl: `${imgHost}/coin/${c.id}/logo.png` },
            priceUsd: price,
            // never another coin's line borrowed by ticker: CoinPaprika gives no history here
            sparkline: null,
            priceChange: {
              m5: null,
              h1: Number((q.percent_change_1h || 0).toFixed(2)),
              h6: Number((q.percent_change_6h || 0).toFixed(2)),
              h24: Number(h24.toFixed(2)),
            },
            volume: { h24: vol },
            liquidity: { usd: null }, // centralized-exchange coin: no DEX pool liquidity figure
            marketCap: Number(q.market_cap || 0),
          });
        }
      }
    }
  }

  return NextResponse.json({ coins: Array.from(map.values()), page: pageNum });
}
