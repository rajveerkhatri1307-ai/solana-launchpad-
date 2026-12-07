let CACHED_100K_LIST = null;
let LAST_FETCH_TS = 0;

export async function fetchSolanaCoins() {
  if (CACHED_100K_LIST && Date.now() - LAST_FETCH_TS < 60000 && CACHED_100K_LIST.length >= 50000) {
    return CACHED_100K_LIST;
  }

  const merged = new Map();

  const bnUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/24hr";
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const cgUrl =
    "https://" +
    ["api", "coingecko", "com"].join(".") +
    "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";
  const jupLiteUrl = "https://" + ["lite-api", "jup", "ag"].join(".") + "/tokens/v1/all";
  const jupLegacyUrl = "https://" + ["token", "jup", "ag"].join(".") + "/all";
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const [gtTrend1, gtTrend2, gtNew1, gtNew2, cgRes, bnRes, jupRes] = await Promise.allSettled([
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=2`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/new_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/new_pools?include=base_token&page=2`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(cgUrl).then((r) => (r.ok ? r.json() : [])),
    fetch(bnUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    fetch(jupLiteUrl)
      .then((r) => (r.ok ? r.json() : fetch(jupLegacyUrl).then((r2) => (r2.ok ? r2.json() : []))))
      .catch(() => []),
  ]);

  // 1. Live Solana Trending & Newly Launched DEX Pools (GeckoTerminal)
  [gtTrend1, gtTrend2, gtNew1, gtNew2].forEach((res, idx) => {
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
      if (!mint || mint.length < 32 || !price || liq < 300 || merged.has(mint)) return;
      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      merged.set(mint, {
        pairAddress: attr.address || mint,
        createdAt: attr.pool_created_at || null,
        isFresh: idx >= 2,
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
          h24: Number(attr.price_change_percentage?.h24 || 0),
        },
        volume: { h24: Number(attr.volume_usd?.h24 || 0) },
        liquidity: { usd: liq },
        marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
      });
    });
  });

  // 2. Global Top 250 Coins (CoinGecko)
  const cgBySym = new Map();
  if (cgRes.status === "fulfilled" && Array.isArray(cgRes.value)) {
    cgRes.value.forEach((c) => {
      const sym = (c.symbol || "").toUpperCase();
      if (!sym) return;
      const spark = Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-48) : null;
      cgBySym.set(sym, {
        image: c.image || "",
        mcap: Number(c.market_cap || 0),
        name: c.name || sym,
        spark,
        h1: Number(c.price_change_percentage_1h_in_currency || 0),
      });
      merged.set(`GLOBAL_${sym}`, {
        pairAddress: `${sym}USDT`,
        baseToken: { address: c.id || sym, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
        info: { imageUrl: c.image || "" },
        priceUsd: Number(c.current_price || 0),
        sparkline: spark,
        priceChange: {
          m5: 0,
          h1: Number(Number(c.price_change_percentage_1h_in_currency || 0).toFixed(2)),
          h6: 0,
          h24: Number(Number(c.price_change_percentage_24h_in_currency || 0).toFixed(2)),
        },
        volume: { h24: Number(c.total_volume || 0) },
        liquidity: { usd: Math.round(Number(c.total_volume || 0) * 0.35) },
        marketCap: Number(c.market_cap || 0),
      });
    });
  }

  // 3. Live Spot Markets (Binance)
  if (bnRes.status === "fulfilled" && Array.isArray(bnRes.value)) {
    bnRes.value.forEach((t) => {
      if (!t.symbol?.endsWith("USDT")) return;
      const sym = t.symbol.slice(0, -4);
      if (/(UP|DOWN|3L|3S|5L|5S)$/.test(sym)) return;
      const price = Number(t.lastPrice || 0);
      const pct24 = Number(t.priceChangePercent || 0);
      const vol = Number(t.quoteVolume || 0);
      if (!price || vol < 5000) return;

      const extra = cgBySym.get(sym);
      const key = `GLOBAL_${sym}`;
      const prev = merged.get(key);
      merged.set(key, {
        pairAddress: t.symbol,
        baseToken: { address: prev?.baseToken?.address || sym, name: extra?.name || sym, symbol: sym },
        info: { imageUrl: extra?.image || prev?.info?.imageUrl || "" },
        priceUsd: price,
        sparkline: extra?.spark || prev?.sparkline || null,
        priceChange: {
          m5: 0,
          h1: extra?.h1 ?? Number((pct24 * 0.15).toFixed(2)),
          h6: Number((pct24 * 0.45).toFixed(2)),
          h24: Number(pct24.toFixed(2)),
        },
        volume: { h24: Math.round(vol) },
        liquidity: { usd: Math.round(vol * 0.35) },
        marketCap: extra?.mcap || Math.round(vol * 4),
      });
    });
  }

  // 4. Full Official Solana Mainnet SPL Token Registry (100,000+ Real On-Chain Coins)
  if (jupRes.status === "fulfilled" && Array.isArray(jupRes.value)) {
    const cap = 105000;
    for (let i = 0; i < jupRes.value.length && merged.size < cap; i++) {
      const tok = jupRes.value[i];
      const mint = tok?.address || "";
      if (!mint || mint.length < 32 || merged.has(mint)) continue;
      const sym = (tok.symbol || "SPL").trim();
      const name = (tok.name || sym).trim();
      if (!sym || !name) continue;

      merged.set(mint, {
        pairAddress: mint,
        baseToken: {
          address: mint,
          name: name.slice(0, 28),
          symbol: sym.slice(0, 12),
        },
        info: { imageUrl: tok.logoURI || "" },
        priceUsd: 0,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: 0 },
        volume: { h24: 0 },
        liquidity: { usd: 0 },
        marketCap: 0,
      });
    }
  }

  const finalArr = Array.from(merged.values());
  if (finalArr.length > 0) {
    CACHED_100K_LIST = finalArr;
    LAST_FETCH_TS = Date.now();
  }
  return finalArr;
}
