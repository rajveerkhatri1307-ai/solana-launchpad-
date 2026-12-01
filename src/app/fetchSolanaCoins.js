export async function fetchSolanaCoins() {
  const map = new Map();
  const cpUrl = "https://" + ["api", "coinpaprika", "com"].join(".") + "/v1/tickers?quotes=USD";
  const imgHost = "https://" + ["static", "coinpaprika", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const [cpRes, gtTrend1, gtNew1, gtNew2] = await Promise.allSettled([
    fetch(cpUrl).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/new_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => r.json()),
    fetch(`${gtOrigin}/api/v2/networks/solana/new_pools?include=base_token&page=2`, { headers: gtHeaders }).then((r) => r.json()),
  ]);

  // 1. Live Solana micro-cap & new pools (+1,000% to +10,000%+ moonshots)
  [gtTrend1, gtNew1, gtNew2].forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const tokenMeta = new Map();
    const included = Array.isArray(res.value.included) ? res.value.included : new Array();
    included.forEach((item) => {
      if (item.type === "token" && item.id) {
        tokenMeta.set(item.id, { img: item.attributes?.image_url || "", name: item.attributes?.name || "" });
      }
    });

    res.value.data.forEach((pool) => {
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      if (!mint || mint.length < 32) return;
      const meta = tokenMeta.get(baseId);
      const symbol = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      map.set(mint, {
        chainId: "solana",
        pairAddress: attr.address || mint,
        baseToken: { address: mint, name: meta?.name || symbol, symbol },
        info: { imageUrl: meta?.img || "" },
        priceUsd: Number(attr.base_token_price_usd || 0),
        priceChange: {
          m5: Number(attr.price_change_percentage?.m5 || 0),
          h1: Number(attr.price_change_percentage?.h1 || 0),
          h6: Number(attr.price_change_percentage?.h6 || 0),
          h24: Number(attr.price_change_percentage?.h24 || 0),
        },
        volume: { h24: Number(attr.volume_usd?.h24 || 0) },
        liquidity: { usd: Number(attr.reserve_in_usd || 0) },
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
        fdv: Number(attr.fdv_usd || 0),
      });
    });
  });

  // 2. Top 2,500 global coins across all chains (includes low-cap altcoins & memecoins)
  if (cpRes.status === "fulfilled" && Array.isArray(cpRes.value)) {
    cpRes.value.slice(0, 2500).forEach((c) => {
      const q = c.quotes?.USD || {};
      const vol = Number(q.volume_24h || 0);
      const mcap = Number(q.market_cap || 0);
      if (vol < 250) return;
      const key = c.id || c.symbol;
      if (!map.has(key)) {
        map.set(key, {
          chainId: "global",
          pairAddress: c.symbol + "USDT",
          baseToken: { address: key, name: c.name || c.symbol, symbol: c.symbol || "CRYPTO" },
          info: { imageUrl: `${imgHost}/coin/${c.id}/logo.png` },
          priceUsd: Number(q.price || 0),
          priceChange: {
            m5: Number((q.percent_change_1h || 0) * 0.2),
            h1: Number(q.percent_change_1h || 0),
            h6: Number(q.percent_change_6h || 0),
            h24: Number(q.percent_change_24h || 0),
          },
          volume: { h24: vol },
          liquidity: { usd: Math.round(vol * 0.35) },
          marketCap: mcap,
          fdv: mcap,
        });
      }
    });
  }

  return Array.from(map.values());
}
