import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  if (!q || q.length < 2) return NextResponse.json({ coins: [] });

  const map = new Map();
  const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");

  const [cgSearchRes, dexRes] = await Promise.allSettled([
    fetch(`${cgOrigin}/api/v3/search?query=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) => r.json()),
    fetch(`${dexOrigin}/latest/dex/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) => r.json()),
  ]);

  // 1. Resolve matching CoinGecko coins with live market data
  if (cgSearchRes.status === "fulfilled" && Array.isArray(cgSearchRes.value?.coins)) {
    const ids = cgSearchRes.value.coins.slice(0, 25).map((c) => c.id).filter(Boolean);
    if (ids.length > 0) {
      try {
        const mRes = await fetch(
          `${cgOrigin}/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids.join(","))}&sparkline=true&price_change_percentage=1h,24h`,
          { cache: "no-store" }
        );
        if (mRes.ok) {
          const list = await mRes.json();
          (list || []).forEach((c) => {
            const sym = (c.symbol || "CRYPTO").toUpperCase();
            const vol = Number(c.total_volume || 0);
            map.set(c.id, {
              cgId: c.id,
              pairAddress: sym + "USDT",
              baseToken: { address: c.id, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
              info: { imageUrl: c.image || "" },
              priceUsd: Number(c.current_price || 0),
              sparkline: Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-48) : null,
              priceChange: {
                m5: Number((c.price_change_percentage_1h_in_currency || 0) * 0.2),
                h1: Number(c.price_change_percentage_1h_in_currency || 0),
                h6: Number((c.price_change_percentage_24h_in_currency || 0) * 0.4),
                h24: Number(c.price_change_percentage_24h_in_currency || 0),
              },
              volume: { h24: vol },
              liquidity: { usd: Math.round(vol * 0.35) },
              marketCap: Number(c.market_cap || 0),
            });
          });
        }
      } catch {}
    }
  }

  // 2. Also include matching Solana DEX pairs
  if (dexRes.status === "fulfilled" && Array.isArray(dexRes.value?.pairs)) {
    dexRes.value.pairs.slice(0, 40).forEach((p) => {
      const mint = p.baseToken?.address;
      if (!mint || map.has(mint)) return;
      map.set(mint, {
        pairAddress: p.pairAddress || mint,
        baseToken: { address: mint, name: (p.baseToken?.name || "Token").slice(0, 28), symbol: (p.baseToken?.symbol || "COIN").slice(0, 12) },
        info: { imageUrl: p.info?.imageUrl || "" },
        priceUsd: Number(p.priceUsd || 0),
        priceChange: {
          m5: Number(p.priceChange?.m5 || 0),
          h1: Number(p.priceChange?.h1 || 0),
          h6: Number(p.priceChange?.h6 || 0),
          h24: Number(p.priceChange?.h24 || 0),
        },
        volume: { h24: Number(p.volume?.h24 || 0) },
        liquidity: { usd: Number(p.liquidity?.usd || 0) },
        marketCap: Number(p.marketCap || p.fdv || 0),
      });
    });
  }

  return NextResponse.json({ coins: Array.from(map.values()) });
}
