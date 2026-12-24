import { NextResponse } from "next/server";
import { isOtherCurve } from "../../curveDex";

export const dynamic = "force-dynamic";

let GAINERS_CACHE = null;
let GAINERS_CACHE_TS = 0;

export async function GET() {
  if (GAINERS_CACHE && Date.now() - GAINERS_CACHE_TS < 60000 && GAINERS_CACHE.length >= 40) {
    return NextResponse.json({ coins: GAINERS_CACHE });
  }

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const gtHeaders = { Accept: "application/json;version=20230302", "User-Agent": "Mozilla/5.0" };
  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");

  const gtUrls = [
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=2`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=3`,
    `${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=4`,
    `${gtOrigin}/pools?sort=h1_price_change_percentage_desc&include=base_token&page=1`,
    `${gtOrigin}/pools?sort=h1_price_change_percentage_desc&include=base_token&page=2`,
    `${gtOrigin}/trending_pools?include=base_token&page=1`,
    `${gtOrigin}/new_pools?include=base_token&page=1`,
  ];

  const dexTerms = ["pump", "bonk", "pepe", "doge", "inu", "cat", "ai", "moon", "chad", "wif", "sol", "king"];

  const [gtResults, dexResults] = await Promise.all([
    Promise.allSettled(
      gtUrls.map((u) =>
        fetch(u, { headers: gtHeaders, cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      )
    ),
    Promise.allSettled(
      dexTerms.map((term) =>
        fetch(`${dexBase}/latest/dex/search?q=${encodeURIComponent(term)}`, { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        )
      )
    ),
  ]);

  const merged = new Map();

  gtResults.forEach((res, idx) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
    const metaMap = new Map();
    (res.value.included || []).forEach((x) => {
      if (x.type === "token") metaMap.set(x.id, x.attributes || {});
    });

    res.value.data.forEach((pool) => {
      // another launchpad's bonding curve (Meteora DBC, LaunchLab, letsbonk…): GeckoTerminal's "reserve" there
      // is $0 or counts the unsold coins, never money to sell into, so it can't pass a liquidity filter
      if (isOtherCurve(pool.relationships?.dex?.data?.id)) return;
      const attr = pool.attributes || {};
      const baseId = pool.relationships?.base_token?.data?.id || "";
      const mint = baseId.replace("solana_", "");
      const price = Number(attr.base_token_price_usd || 0);
      const liq = Number(attr.reserve_in_usd || 0);
      const vol = Number(attr.volume_usd?.h24 || 0);
      const h24 = Number(attr.price_change_percentage?.h24 || 0);

      if (!mint || mint.length < 32 || !price || liq < 500 || vol < 150) return;

      const existing = merged.get(mint);
      if (existing && Number(existing.priceChange?.h24 || 0) >= h24) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      merged.set(mint, {
        pairAddress: attr.address || mint,
        createdAt: attr.pool_created_at || null,
        isFresh: idx === 7,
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
        txns: attr.transactions || undefined,
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
      });
    });
  });

  dexResults.forEach((res) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.pairs)) return;
    res.value.pairs.forEach((p) => {
      if (p.chainId !== "solana") return;
      const mint = p.baseToken?.address || "";
      const price = Number(p.priceUsd || 0);
      const liq = Number(p.liquidity?.usd || 0);
      const vol = Number(p.volume?.h24 || 0);
      const h24 = Number(p.priceChange?.h24 || 0);
      if (!mint || mint.length < 32 || !price || liq < 500 || vol < 150) return;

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
          volume: { h24: vol },
          liquidity: { usd: liq },
          txns: p.txns || undefined,
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      }
    });
  });

  const list = Array.from(merged.values()).sort(
    (a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
  );

  if (list.length > 0) {
    GAINERS_CACHE = list;
    GAINERS_CACHE_TS = Date.now();
  }

  return NextResponse.json({ coins: list.length > 0 ? list : GAINERS_CACHE || [] });
}
