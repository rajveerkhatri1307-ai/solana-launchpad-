import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let GAINERS_CACHE = null;
let GAINERS_CACHE_TS = 0;

function normalizeLogoUrl(raw) {
  const s = String(raw || "").trim();
  if (!s || s.includes("missing")) return "";
  if (s.startsWith("ipfs://")) {
    return "https://ipfs.io" + s.slice(7);
  }
  return s.startsWith("http") ? s : "";
}

export async function GET() {
  if (GAINERS_CACHE && Date.now() - GAINERS_CACHE_TS < 45000 && GAINERS_CACHE.length >= 45) {
    return NextResponse.json({ coins: GAINERS_CACHE });
  }

  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };

  const gtUrls = [
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=2`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=3`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=4`,
    `${gtOrigin}/pools?sort=h6_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/pools?sort=h6_price_change_percentage_desc&include=base_token&page=2`,
    `${gtOrigin}/pools?sort=h1_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/trending_pools?include=base_token&page=1`,
  ];

  const dexQueries = [
    "pump", "pumpswap", "raydium", "meteora", "bonk", "pepe",
    "doge", "inu", "cat", "ai", "moon", "wif",
    "trump", "elon", "chad", "frog", "baby", "king",
    "gold", "ape", "wojak", "based", "meme", "sol",
  ];

  const [gtResults, dexResults, boostsRes, profilesRes] = await Promise.all([
    Promise.allSettled(
      gtUrls.map((u) =>
        fetch(u, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      )
    ),
    Promise.allSettled(
      dexQueries.map((q) =>
        fetch(`${dexBase}/latest/dex/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        )
      )
    ),
    fetch(`${dexBase}/token-boosts/top/v1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch(`${dexBase}/token-profiles/latest/v1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]);

  const map = new Map();
  const MIN_LIQ = 1000;
  const MIN_VOL = 500;

  // 1. Parse all 8 GeckoTerminal Real Top Gainer Pages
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
      if (!mint || mint.length < 32 || !price || liq < MIN_LIQ || vol < MIN_VOL) return;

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
          info: { imageUrl: normalizeLogoUrl(meta?.image_url) || existing?.info?.imageUrl || "" },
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
      }
    });
  });

  // 2. Parse all 24 DexScreener Solana & Pump.fun Queries
  const upsertPair = (p) => {
    if (!p || p.chainId !== "solana") return;
    const mint = p.baseToken?.address || "";
    const price = Number(p.priceUsd || 0);
    const liq = Number(p.liquidity?.usd || 0);
    const vol = Number(p.volume?.h24 || 0);
    const h24 = Number(p.priceChange?.h24 || 0);
    if (!mint || mint.length < 32 || !price || liq < MIN_LIQ || vol < MIN_VOL) return;

    const existing = map.get(mint);
    // Keep highest-liquidity pair as authoritative price & logo source
    if (!existing || liq >= Number(existing.liquidity?.usd || 0)) {
      map.set(mint, {
        pairAddress: p.pairAddress || existing?.pairAddress || mint,
        createdAt: p.pairCreatedAt || existing?.createdAt || null,
        isPumpMarket: mint.endsWith("pump"),
        baseToken: {
          address: mint,
          name: (p.baseToken?.name || existing?.baseToken?.name || "SOL").slice(0, 28),
          symbol: (p.baseToken?.symbol || existing?.baseToken?.symbol || "SOL").slice(0, 12),
        },
        info: { imageUrl: normalizeLogoUrl(p.info?.imageUrl) || existing?.info?.imageUrl || "" },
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
  };

  dexResults.forEach((res) => {
    if (res.status === "fulfilled" && Array.isArray(res.value?.pairs)) {
      res.value.pairs.forEach(upsertPair);
    }
  });

  // 3. Collect top gainers + DexScreener Boosts/Profiles and batch-verify exact live prices & logos via DexScreener
  const preSorted = Array.from(map.values())
    .sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))
    .slice(0, 60)
    .map((c) => c.baseToken.address);

  const boostMints = [...(Array.isArray(boostsRes) ? boostsRes : []), ...(Array.isArray(profilesRes) ? profilesRes : [])]
    .filter((x) => x?.chainId === "solana" && x?.tokenAddress)
    .map((x) => x.tokenAddress);

  const verifyMints = Array.from(new Set([...preSorted, ...boostMints])).slice(0, 90);

  if (verifyMints.length > 0) {
    const batches = [
      verifyMints.slice(0, 30),
      verifyMints.slice(30, 60),
      verifyMints.slice(60, 90),
    ].filter((b) => b.length > 0);

    await Promise.allSettled(
      batches.map(async (batch) => {
        try {
          const r = await fetch(`${dexBase}/latest/dex/tokens/${batch.join(",")}`, { cache: "no-store" });
          if (r.ok) {
            const j = await r.json();
            (j?.pairs || []).forEach(upsertPair);
          }
        } catch {}
      })
    );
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
