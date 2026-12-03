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

  const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");

  if (pageNum === 1) {
    const cgUrls = [1, 2, 3, 4].map(
      (p) =>
        `${cgOrigin}/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${p}&sparkline=true&price_change_percentage=1h,24h`
    );

    const [dexSolRes, ...cgResults] = await Promise.allSettled([
      fetch(`${dexOrigin}/latest/dex/search?q=SOL`, { next: { revalidate: 30 } }).then((r) => r.json()),
      ...cgUrls.map((u) => fetch(u, { next: { revalidate: 60 } }).then((r) => r.json())),
    ]);

    if (dexSolRes.status === "fulfilled" && Array.isArray(dexSolRes.value?.pairs)) {
      dexSolRes.value.pairs.forEach((p) => {
        const mint = p.baseToken?.address;
        const vol = Number(p.volume?.h24 || 0);
        const liq = Number(p.liquidity?.usd || 0);
        const price = Number(p.priceUsd || 0);
        if (!mint || p.chainId !== "solana" || !price || vol < 500 || liq < 300 || map.has(mint)) return;
        map.set(mint, {
          pairAddress: p.pairAddress || mint,
          baseToken: {
            address: mint,
            name: (p.baseToken?.name || "Token").slice(0, 28),
            symbol: (p.baseToken?.symbol || "SOL").slice(0, 12),
          },
          info: { imageUrl: p.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(p.priceChange?.m5 || 0),
            h1: Number(p.priceChange?.h1 || 0),
            h6: Number(p.priceChange?.h6 || 0),
            h24: Number(p.priceChange?.h24 || 0),
          },
          volume: { h24: vol },
          liquidity: { usd: liq },
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      });
    }

    cgResults.forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value)) return;
      res.value.forEach((c) => {
        const cgId = c?.id || "";
        const price = Number(c?.current_price || 0);
        if (!cgId || !price || !Number.isFinite(price) || map.has(cgId)) return;
        const sym = (c.symbol || "CRYPTO").toUpperCase();
        const vol = Number(c.total_volume || 0);
        const h1 = Number(c.price_change_percentage_1h_in_currency || 0);
        const h24 = Number(c.price_change_percentage_24h_in_currency || 0);
        const rawSpark = c.sparkline_in_7d?.price;
        map.set(cgId, {
          cgId,
          pairAddress: sym + "USDT",
          baseToken: {
            address: cgId,
            name: (c.name || sym).slice(0, 28),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: c.image || "" },
          priceUsd: price,
          sparkline: Array.isArray(rawSpark) && rawSpark.length >= 16 ? rawSpark.filter((v) => Number.isFinite(Number(v))).slice(-48) : null,
          priceChange: {
            m5: Number((h1 * 0.2).toFixed(2)),
            h1: Number(h1.toFixed(2)),
            h6: Number((h24 * 0.4).toFixed(2)),
            h24: Number(h24.toFixed(2)),
          },
          volume: { h24: vol },
          liquidity: { usd: Math.round(vol * 0.35) },
          marketCap: Number(c.market_cap || 0),
        });
      });
    });
  }

  return NextResponse.json({ coins: Array.from(map.values()), page: pageNum });
}
