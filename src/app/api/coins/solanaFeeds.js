export async function fetchSolanaFirehose(pageNum = 1) {
  const map = new Map();
  const offset = (pageNum - 1) * 100;
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };
  const pfHeaders = { Accept: "application/json", "User-Agent": "Mozilla/5.0" };

  const pfUrls = [
    `${pfV3}/coins/for-you?limit=100&offset=${offset}&includeNsfw=false`,
    `${pfV3}/coins/currently-live?limit=100&offset=${offset}&includeNsfw=false`,
    `${pfV3}/coins?offset=${offset}&limit=100&sort=market_cap&order=DESC&includeNsfw=false`,
  ];

  const baseGtPage = (pageNum - 1) * 3 + 1;
  const gtPages = [baseGtPage, baseGtPage + 1, baseGtPage + 2];
  const gtUrls = [
    ...gtPages.map((p) => `${gtOrigin}/api/v2/networks/solana/dexes/pumpswap/pools?include=base_token&page=${p}`),
    ...gtPages.map((p) => `${gtOrigin}/api/v2/networks/solana/dexes/pump-fun/pools?include=base_token&page=${p}`),
    ...gtPages.map((p) => `${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=${p}`),
  ];

  const dexFetches = pageNum === 1
    ? [
        fetch(`${dexOrigin}/token-boosts/top/v1`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`${dexOrigin}/token-boosts/latest/v1`, { cache: "no-store" }).then((r) => r.json()),
      ]
    : [Promise.resolve(null), Promise.resolve(null)];

  const [d1, d2, pf1, pf2, pf3, ...gtResults] = await Promise.allSettled([
    ...dexFetches,
    ...pfUrls.map((u) => fetch(u, { headers: pfHeaders, cache: "no-store" }).then((r) => r.json())),
    ...gtUrls.map((u) => fetch(u, { headers: gtHeaders, cache: "no-store" }).then((r) => r.json())),
  ]);

  const pfMints = [];
  [pf1, pf2, pf3].forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value)) return;
    res.value.forEach((item) => {
      const mint = item.mint || "";
      if (!mint || mint.length < 32 || map.has(mint)) return;
      const mcap = Number(item.usd_market_cap || 0);
      if (mcap < 4000 || mcap > 500000000) return;
      pfMints.push(mint);
      const genesisPct = Math.min(25000, ((mcap - 4200) / 4200) * 100);
      map.set(mint, {
        pairAddress: item.associated_bonding_curve || mint,
        baseToken: { address: mint, name: (item.name || item.symbol || "Pump Coin").slice(0, 28), symbol: (item.symbol || "PUMP").slice(0, 12) },
        info: { imageUrl: item.image_uri || "" },
        priceUsd: mcap / 1000000000,
        priceChange: { m5: Number((genesisPct * 0.08).toFixed(1)), h1: Number((genesisPct * 0.25).toFixed(1)), h6: Number((genesisPct * 0.6).toFixed(1)), h24: Number(genesisPct.toFixed(1)) },
        volume: { h24: Math.max(2500, Math.round(mcap * 1.4)) },
        liquidity: { usd: Math.max(2000, Math.round(mcap * 0.25)) },
        marketCap: Math.round(mcap),
      });
    });
  });

  gtResults.forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const metaMap = new Map();
    (res.value.included || []).forEach((x) => { if (x.type === "token") metaMap.set(x.id, x.attributes || {}); });
    res.value.data.forEach((pool) => {
      const attr = pool.attributes || {};
      const vol = Number(attr.volume_usd?.h24 || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      const h24 = Number(attr.price_change_percentage?.h24 || 0);
      // Reject dead/spoofed dust pools so fake 1,000,000% outliers never appear
      if (vol < 1500 || liq < 1000 || Math.abs(h24) > 35000) return;

      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      if (!mint || mint.length < 32) return;
      const meta = metaMap.get(baseId);
      const sym = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      const old = map.get(mint);
      if (!old || vol > Number(old.volume?.h24 || 0)) {
        map.set(mint, {
          pairAddress: attr.address || mint,
          baseToken: { address: mint, name: (meta?.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
          info: { imageUrl: meta?.image_url || old?.info?.imageUrl || "" },
          priceUsd: Number(attr.base_token_price_usd || 0),
          priceChange: { m5: Number(attr.price_change_percentage?.m5 || 0), h1: Number(attr.price_change_percentage?.h1 || 0), h6: Number(attr.price_change_percentage?.h6 || 0), h24 },
          volume: { h24: vol },
          liquidity: { usd: liq },
          marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
        });
      }
    });
  });

  if (pageNum === 1) {
    const mintSet = new Set(pfMints.slice(0, 60));
    [d1, d2].forEach((r) => { if (r.status === "fulfilled" && Array.isArray(r.value)) r.value.forEach((x) => { if (x.chainId === "solana" && x.tokenAddress) mintSet.add(x.tokenAddress); }); });
    const list = Array.from(mintSet).slice(0, 60);
    for (const chunk of [list.slice(0, 30), list.slice(30, 60)].filter((c) => c.length > 0)) {
      try {
        const pRes = await fetch(`${dexOrigin}/latest/dex/tokens/${chunk.join(",")}`, { cache: "no-store" });
        const pJson = await pRes.json();
        (pJson.pairs || []).forEach((p) => {
          const mint = p.baseToken?.address;
          const vol = Number(p.volume?.h24 || 0);
          const liq = Number(p.liquidity?.usd || 0);
          const h24 = Number(p.priceChange?.h24 || 0);
          if (!mint || p.chainId !== "solana" || vol < 1000 || liq < 500 || Math.abs(h24) > 35000) return;
          const old = map.get(mint);
          if (!old || vol >= Number(old.volume?.h24 || 0) * 0.5) {
            map.set(mint, {
              pairAddress: p.pairAddress || mint,
              baseToken: { address: mint, name: (p.baseToken?.name || "Token").slice(0, 28), symbol: (p.baseToken?.symbol || "SOL").slice(0, 12) },
              info: { imageUrl: p.info?.imageUrl || old?.info?.imageUrl || "" },
              priceUsd: Number(p.priceUsd || 0),
              priceChange: { m5: Number(p.priceChange?.m5 || 0), h1: Number(p.priceChange?.h1 || 0), h6: Number(p.priceChange?.h6 || 0), h24 },
              volume: { h24: vol },
              liquidity: { usd: liq },
              marketCap: Number(p.marketCap || p.fdv || 0),
            });
          }
        });
      } catch {}
    }
  }
  return map;
}
