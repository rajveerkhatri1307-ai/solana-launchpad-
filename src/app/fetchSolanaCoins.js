export async function fetchSolanaCoins() {
  const map = new Map();
  const gtOrigin = "https://geckoterminal.com";
  const dexOrigin = "https://dexscreener.com";
  const gtHeaders = { Accept: "application/json;version=20230302" };

  // 1. Fetch 10 pages of live Solana trending & new pools from GeckoTerminal (works cleanly in India)
  const pages =;
  const gtUrls = [
    ...pages.map((p) => `${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=${p}`),
    ...pages.map((p) => `${gtOrigin}/api/v2/networks/solana/new_pools?include=base_token&page=${p}`),
  ];

  // 2. Fetch high-volume Solana pairs from DexScreener in parallel
  const queries = ["SOL", "JUP", "BONK", "WIF", "POPCAT", "RAY", "AI", "MEME", "PEPE", "CAT"];
  const dexUrls = queries.map((q) => `${dexOrigin}/latest/dex/search?q=${q}`);

  const [gtSettled, dexSettled] = await Promise.allSettled([
    Promise.allSettled(gtUrls.map((u) => fetch(u, { headers: gtHeaders }).then((r) => r.json()))),
    Promise.allSettled(dexUrls.map((u) => fetch(u).then((r) => r.json()))),
  ]);

  if (gtSettled.status === "fulfilled") {
    gtSettled.value.forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;

      const tokenMeta = new Map();
      const included = Array.isArray(res.value.included) ? res.value.included : [];
      included.forEach((item) => {
        if (item.type === "token" && item.id) {
          tokenMeta.set(item.id, {
            img: item.attributes?.image_url || "",
            name: item.attributes?.name || "",
          });
        }
      });

      res.value.data.forEach((pool) => {
        const attr = pool.attributes || {};
        const baseId = pool.relationships?.base_token?.data?.id || "";
        const mint = baseId.replace("solana_", "");
        if (!mint || mint.length < 32) return;

        const meta = tokenMeta.get(baseId);
        const symbol = (attr.name || "TOKEN").split("/")[0]?.trim() || "TOKEN";
        const coin = {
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
        };

        const prev = map.get(mint);
        if (!prev || coin.volume.h24 > prev.volume.h24) {
          map.set(mint, coin);
        }
      });
    });
  }

  if (dexSettled.status === "fulfilled") {
    dexSettled.value.forEach((res) => {
      if (res.status !== "fulfilled" || !Array.isArray(res.value?.pairs)) return;
      res.value.pairs.forEach((p) => {
        const addr = p.baseToken?.address;
        if (p.chainId === "solana" && addr) {
          const prev = map.get(addr);
          if (!prev) {
            map.set(addr, {
              ...p,
              priceUsd: Number(p.priceUsd || 0),
              marketCap: Number(p.marketCap || p.fdv || 0),
            });
          } else if (p.info?.imageUrl && !prev.info?.imageUrl) {
            prev.info = { imageUrl: p.info.imageUrl };
            if (p.baseToken?.name) prev.baseToken.name = p.baseToken.name;
          }
        }
      });
    });
  }

  return Array.from(map.values());
}
