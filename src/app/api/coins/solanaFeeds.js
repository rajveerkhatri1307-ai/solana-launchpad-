import { isOtherCurve } from "../../curveDex";
export async function fetchSolanaFirehose(pageNum = 1) {
  const map = new Map();
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".");
  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };
  const pfHeaders = { Accept: "application/json", "User-Agent": "Mozilla/5.0" };

  const mintSet = new Set();
  if (pageNum === 1) {
    const [pfLive, pfTop, dTop, dNew] = await Promise.allSettled([
      fetch(`${pfV3}/coins/currently-live?limit=60&offset=0&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => r.json()),
      fetch(`${pfV3}/coins?offset=0&limit=60&sort=market_cap&order=DESC&includeNsfw=false`, { headers: pfHeaders, cache: "no-store" }).then((r) => r.json()),
      fetch(`${dexOrigin}/token-boosts/top/v1`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`${dexOrigin}/token-boosts/latest/v1`, { cache: "no-store" }).then((r) => r.json()),
    ]);

    [pfLive, pfTop].forEach((r) => {
      if (r.status === "fulfilled" && Array.isArray(r.value)) {
        r.value.forEach((x) => { if (x.mint && x.mint.length >= 32) mintSet.add(x.mint); });
      }
    });
    [dTop, dNew].forEach((r) => {
      if (r.status === "fulfilled" && Array.isArray(r.value)) {
        r.value.forEach((x) => { if (x.chainId === "solana" && x.tokenAddress) mintSet.add(x.tokenAddress); });
      }
    });
  }

  const mintList = Array.from(mintSet).slice(0, 120);
  const chunks = [mintList.slice(0, 30), mintList.slice(30, 60), mintList.slice(60, 90), mintList.slice(90, 120)].filter((c) => c.length > 0);

  await Promise.allSettled(
    chunks.map(async (chunk) => {
      try {
        const res = await fetch(`${dexOrigin}/latest/dex/tokens/${chunk.join(",")}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        (json.pairs || []).forEach((p) => {
          const mint = p.baseToken?.address;
          const price = Number(p.priceUsd || 0);
          const vol = Number(p.volume?.h24 || 0);
          const liq = Number(p.liquidity?.usd || 0);
          if (!mint || p.chainId !== "solana" || !price || liq < 500) return;

          const old = map.get(mint);
          if (!old || liq > Number(old.liquidity?.usd || 0)) {
            map.set(mint, {
              pairAddress: p.pairAddress || mint,
              createdAt: p.pairCreatedAt || old?.createdAt || null,
              baseToken: {
                address: mint,
                name: (p.baseToken?.name || "Solana Token").slice(0, 28),
                symbol: (p.baseToken?.symbol || "SOL").slice(0, 12),
              },
              info: { imageUrl: p.info?.imageUrl || old?.info?.imageUrl || "" },
              priceUsd: price,
              priceChange: {
                m5: Number(p.priceChange?.m5 || 0),
                h1: Number(p.priceChange?.h1 || 0),
                h6: Number(p.priceChange?.h6 || 0),
                h24: Number(p.priceChange?.h24 || 0),
              },
              volume: { h24: vol },
              liquidity: { usd: liq },
              txns: p.txns || undefined,
              marketCap: Number(p.marketCap || p.fdv || 0),
            });
          }
        });
      } catch {}
    })
  );

  const baseGt = (pageNum - 1) * 3 + 1;
  const gtPages = [baseGt, baseGt + 1, baseGt + 2];
  const gtUrls = [
    ...gtPages.map((p) => `${gtOrigin}/api/v2/networks/solana/trending_pools?include=base_token&page=${p}`),
    ...gtPages.map((p) => `${gtOrigin}/api/v2/networks/solana/dexes/pumpswap/pools?include=base_token&page=${p}`),
    ...gtPages.map((p) => `${gtOrigin}/api/v2/networks/solana/dexes/pump-fun/pools?include=base_token&page=${p}`),
  ];

  const gtResults = await Promise.allSettled(
    gtUrls.map((u) => fetch(u, { headers: gtHeaders, cache: "no-store" }).then((r) => r.json()))
  );

  gtResults.forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const metaMap = new Map();
    (res.value.included || []).forEach((x) => { if (x.type === "token") metaMap.set(x.id, x.attributes || {}); });

    res.value.data.forEach((pool) => {
      // another launchpad's bonding curve (Meteora DBC, LaunchLab, letsbonk…): GeckoTerminal's "reserve" there
      // is $0 or counts the unsold coins, never money to sell into, so it can't pass a liquidity filter
      if (isOtherCurve(pool.relationships?.dex?.data?.id)) return;
      const attr = pool.attributes || {};
      const price = Number(attr.base_token_price_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      if (!price || liq < 500 || vol < 250) return;

      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      if (!mint || mint.length < 32) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "TOKEN").split("/").at(0)?.trim() || "TOKEN";
      const old = map.get(mint);
      if (!old || liq > Number(old.liquidity?.usd || 0)) {
        map.set(mint, {
          pairAddress: attr.address || mint,
          createdAt: attr.pool_created_at || old?.createdAt || null,
          baseToken: { address: mint, name: (meta?.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
          info: { imageUrl: meta?.image_url || old?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(attr.price_change_percentage?.m5 || 0),
            h1: Number(attr.price_change_percentage?.h1 || 0),
            h6: Number(attr.price_change_percentage?.h6 || 0),
            h24: Number(attr.price_change_percentage?.h24 || 0),
          },
          volume: { h24: vol },
          liquidity: { usd: liq },
          txns: attr.transactions || undefined,
          marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
        });
      }
    });
  });

  return map;
}
