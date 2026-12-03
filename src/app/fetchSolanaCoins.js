export async function fetchSolanaCoins(page = 1) {
  try {
    const res = await fetch(`/api/coins?page=${page}`, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.coins) && json.coins.length > 0) {
        return json.coins;
      }
    }
  } catch {}

  // Direct browser fallback if /api/coins ever returns empty
  if (page === 1) {
    try {
      const dexUrl = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/search?q=SOL";
      const dRes = await fetch(dexUrl);
      if (dRes.ok) {
        const dJson = await dRes.json();
        const seen = new Map();
        (dJson.pairs || []).forEach((p) => {
          const mint = p.baseToken?.address;
          if (!mint || p.chainId !== "solana" || seen.has(mint)) return;
          seen.set(mint, {
            pairAddress: p.pairAddress || mint,
            baseToken: {
              address: mint,
              name: (p.baseToken?.name || "Solana Token").slice(0, 28),
              symbol: (p.baseToken?.symbol || "SOL").slice(0, 12),
            },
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
        return Array.from(seen.values());
      }
    } catch {}
  }

  return [];
}
