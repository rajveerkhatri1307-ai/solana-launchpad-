 import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let GAINERS_CACHE = null;
let GAINERS_CACHE_TS = 0;

export async function GET() {
  if (GAINERS_CACHE && Date.now() - GAINERS_CACHE_TS < 45000 && GAINERS_CACHE.length >= 20) {
    return NextResponse.json({ coins: GAINERS_CACHE });
  }

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };
  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");

  const [
    gtGain24_1, gtGain24_2, gtGain1h_1,
    gtT1, gtT2, gtN1, gtN2,
    dexBoosts, dexSearchSol, dexSearchPump,
  ] = await Promise.allSettled([
    fetch(`${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=2`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/pools?sort=h1_price_change_percentage_desc&include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=2`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/new_pools?include=base_token&page=1`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/new_pools?include=base_token&page=2`, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${dexBase}/token-boosts/top/v1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    fetch(`${dexBase}/latest/dex/search?q=SOL`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${dexBase}/latest/dex/search?q=pump`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const merged = new Map();

  // 1. Parse all GeckoTerminal Solana pools
  [gtGain24_1, gtGain24_2, gtGain1h_1, gtT1, gtT2, gtN1, gtN2].forEach((res, idx) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const metaMap = new Map();
    (res.value.included || []).forEach((x) => {
      if (x.type === "token") metaMap.set(x.id, x.attributes || {});
    });

    res.value.data.forEach((pool) => {
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      const price = Number(attr.base_token_price_usd || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const h24 = Number(attr.price_change_percentage?.h24 || 0);

      if (!mint || mint.length < 32 || !price || liq < 800 || vol < 200) return;

      const existing = merged.get(mint);
      if (existing && Number(existing.priceChange?.h24 || 0) >= h24) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      merged.set(mint, {
        pairAddress: attr.address || mint,
        createdAt: attr.pool_created_at || null,
        isFresh: idx >= 5,
        baseToken: {
          address: mint,
          name: (meta?.name || sym).slice(0, 28),
          symbol: sym.slice(0, 12),
        },
        info: { imageUrl: meta?.image_url || "" },
        priceUsd: price,
        priceChange: {
          m5: Number(attr.price_change_percentage?.m5 || 0),
          h1: Number(attr.price_change_percentage?.h1 || 0),
          h6: Number(attr.price_change_percentage?.h6 || 0),
          h24,
        },
        volume: { h24: vol },
        liquidity: { usd: liq },
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
      });
    });
  });

  // 2. Parse DexScreener Solana search pairs (never rate-limited, always instant)
  [dexSearchSol, dexSearchPump].forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.pairs)) return;
    res.value.pairs.forEach((p) => {
      if (p.chainId !== "solana") return;
      const mint = p.baseToken?.address || "";
      const price = Number(p.priceUsd || 0);
      const liq = Number(p.liquidity?.usd || 0);
      const h24 = Number(p.priceChange?.h24 || 0);
      if (!mint || mint.length < 32 || !price || liq < 800) return;

      const existing = merged.get(mint);
      if (!existing || h24 > Number(existing.priceChange?.h24 || 0)) {
        merged.set(mint, {
          pairAddress: p.pairAddress || existing?.pairAddress || mint,
          createdAt: p.pairCreatedAt || existing?.createdAt || null,
          baseToken: {
            address: mint,
            name: (p.baseToken?.name || existing?.baseToken?.name || "SOL").slice(0, 28),
            symbol: (p.baseToken?.symbol || existing?.baseToken?.symbol || "SOL").slice(0, 12),
          },
          info: { imageUrl: p.info?.imageUrl || existing?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(p.priceChange?.m5 || 0),
            h1: Number(p.priceChange?.h1 || 0),
            h6: Number(p.priceChange?.h6 || 0),
            h24,
          },
          volume: { h24: Number(p.volume?.h24 || 0) },
          liquidity: { usd: liq },
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      }
    });
  });

  // 3. Hydrate DexScreener Top Boosted Solana Tokens
  if (dexBoosts.status === "fulfilled" && Array.isArray(dexBoosts.value)) {
    const solBoostMints = dexBoosts.value
      .filter((b) => b.chainId === "solana" && b.tokenAddress && !merged.has(b.tokenAddress))
      .map((b) => b.tokenAddress)
      .slice(0, 25);

    if (solBoostMints.length > 0) {
      try {
        const pRes = await fetch(`${dexBase}/latest/dex/tokens/${solBoostMints.join(",")}`, { cache: "no-store" });
        if (pRes.ok) {
          const pJson = await pRes.json();
          (pJson?.pairs || []).forEach((p) => {
            if (p.chainId !== "solana") return;
            const mint = p.baseToken?.address || "";
            const price = Number(p.priceUsd || 0);
            if (!mint || !price || merged.has(mint)) return;
            merged.set(mint, {
              pairAddress: p.pairAddress || mint,
              createdAt: p.pairCreatedAt || null,
              baseToken: {
                address: mint,
                name: (p.baseToken?.name || p.baseToken?.symbol || "SOL").slice(0, 28),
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
              volume: { h24: Number(p.volume?.h24 || 0) },
              liquidity: { usd: Number(p.liquidity?.usd || 0) },
              marketCap: Number(p.marketCap || p.fdv || 0),
            });
          });
        }
      } catch {}
    }
  }

  const list = Array.from(merged.values()).sort(
    (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
  );

  if (list.length > 0) {
    GAINERS_CACHE = list;
    GAINERS_CACHE_TS = Date.now();
  }

  return NextResponse.json({ coins: list.length > 0 ? list : GAINERS_CACHE || [] });
}
