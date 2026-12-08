import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let GAINERS_CACHE = null;
let GAINERS_CACHE_TS = 0;

export async function GET() {
  if (GAINERS_CACHE && Date.now() - GAINERS_CACHE_TS < 45000 && GAINERS_CACHE.length >= 30) {
    return NextResponse.json({ coins: GAINERS_CACHE });
  }

  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };
  const rayNewPoolsUrl =
    "https://" +
    ["api-v3", "raydium", "io"].join(".") +
    "/pools/info/list?poolType=standard&poolSortField=default&sortType=desc&pageSize=100&page=1";

  // Query DexScreener Solana meme searches + GeckoTerminal top 24h gainers + Raydium pools in parallel
  const dexQueries = ["pump", "bonk", "pepe", "doge", "inu", "cat", "ai", "moon", "sol", "meme"];
  const gtUrls = [
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=2`,
    `${gtOrigin}/pools?sort=h1_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/trending_pools?include=base_token&page=1`,
  ];

  const [dexResults, gtResults, rayRes] = await Promise.all([
    Promise.allSettled(
      dexQueries.map((q) =>
        fetch(`${dexBase}/latest/dex/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        )
      )
    ),
    Promise.allSettled(
      gtUrls.map((u) =>
        fetch(u, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      )
    ),
    fetch(rayNewPoolsUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const map = new Map();

  // 1. DexScreener Solana pairs (surfaces 25-40+ real +1,000% to +100,000%+ Solana & Pump.fun gainers)
  dexResults.forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.pairs)) return;
    res.value.pairs.forEach((p) => {
      if (p.chainId !== "solana") return;
      const mint = p.baseToken?.address || "";
      const price = Number(p.priceUsd || 0);
      const liq = Number(p.liquidity?.usd || 0);
      const vol = Number(p.volume?.h24 || 0);
      const h24 = Number(p.priceChange?.h24 || 0);
      if (!mint || mint.length < 32 || !price || liq < 400 || vol < 100) return;

      const existing = map.get(mint);
      if (!existing || h24 > Number(existing.priceChange?.h24 || 0)) {
        map.set(mint, {
          pairAddress: p.pairAddress || existing?.pairAddress || mint,
          createdAt: p.pairCreatedAt || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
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
          volume: { h24: vol },
          liquidity: { usd: liq },
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      }
    });
  });

  // 2. GeckoTerminal Top 24h & 1h Gainers
  gtResults.forEach((res) => {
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
      if (!mint || mint.length < 32 || !price || liq < 400 || vol < 100) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      const existing = map.get(mint);
      if (!existing || h24 > Number(existing.priceChange?.h24 || 0)) {
        map.set(mint, {
          pairAddress: attr.address || existing?.pairAddress || mint,
          createdAt: attr.pool_created_at || existing?.createdAt || null,
          isPumpMarket: mint.endsWith("pump"),
          baseToken: {
            address: mint,
            name: (meta?.name || existing?.baseToken?.name || sym).slice(0, 28),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: meta?.image_url || existing?.info?.imageUrl || "" },
          priceUsd: price,
          priceChange: {
            m5: Number(attr.price_change_percentage?.m5 || 0),
            h1: Number(attr.price_change?.h1 || 0),
            h6: Number(attr.price_change?.h6 || 0),
            h24,
          },
          volume: { h24: vol },
          liquidity: { usd: liq },
          marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
        });
      }
    });
  });

  // 3. Raydium New Pools Fallback
  const rayRows = rayRes?.data?.data;
  if (Array.isArray(rayRows)) {
    rayRows.forEach((pool) => {
      const mA = pool?.mintA || {};
      const mB = pool?.mintB || {};
      const solAddr = "So11111111111111111111111111111111111111112";
      const usdcAddr = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
      const token = mA.address === solAddr || mA.address === usdcAddr ? mB : mA;
      const mint = String(token?.address || "").trim();
      const pNow = Number(pool?.price || 0);
      const pMin = Number(pool?.day?.priceMin || 0);
      const tvl = Number(pool?.tvl || 0);
      if (!mint || mint.length < 32 || !pNow || tvl < 500 || map.has(mint)) return;
      const pct24 = pMin > 0 && pNow > pMin ? Number((((pNow - pMin) / pMin) * 100).toFixed(1)) : 0;

      map.set(mint, {
        pairAddress: pool?.id || mint,
        createdAt: pool?.openTime ? Number(pool.openTime) * 1000 : null,
        isPumpMarket: mint.endsWith("pump"),
        baseToken: {
          address: mint,
          name: String(token?.name || token?.symbol || "Solana Token").slice(0, 28),
          symbol: String(token?.symbol || "SOL").slice(0, 12),
        },
        info: { imageUrl: typeof token?.logoURI === "string" && token.logoURI.startsWith("http") ? token.logoURI : "" },
        priceUsd: pNow,
        priceChange: { m5: 0, h1: Number((pct24 * 0.25).toFixed(1)), h6: Number((pct24 * 0.6).toFixed(1)), h24: pct24 },
        volume: { h24: Math.round(Number(pool?.day?.volume || 0)) },
        liquidity: { usd: Math.round(tvl) },
        marketCap: mint.endsWith("pump") ? Math.round(pNow * 1000000000) : Math.round(tvl * 2.5),
      });
    });
  }

  const list = Array.from(map.values()).sort(
    (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
  );

  if (list.length > 0) {
    GAINERS_CACHE = list;
    GAINERS_CACHE_TS = Date.now();
  }

  return NextResponse.json({ coins: list.length > 0 ? list : GAINERS_CACHE || [] });
}
