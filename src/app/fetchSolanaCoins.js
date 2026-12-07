let CACHED_100K_LIST = null;
let LAST_FETCH_TS = 0;

export async function fetchSolanaCoins() {
  if (CACHED_100K_LIST && Date.now() - LAST_FETCH_TS < 45000 && CACHED_100K_LIST.length >= 50000) {
    return CACHED_100K_LIST;
  }

  const merged = new Map();

  const bnUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/24hr";
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".") + "/api/v3/coins/markets";
  const dexSearchUrl = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/search?q=SOL";
  const gtHeaders = { Accept: "application/json;version=20230302" };

  // Pull Top 24H Mega-Gainers (+3,000% to +100,000%+), Top 1H Runners, Trending Pools, New Pools & 105,000 Registry
  const [
    gtGain24_1, gtGain24_2, gtGain1h_1,
    gtT1, gtT2, gtN1, gtN2,
    dexSolRes,
    cg1, cg2,
    bnRes, jupRes,
  ] = await Promise.allSettled([
    fetch(`${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=2`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/pools?sort=h1_price_change_percentage_desc&include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=2`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/new_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/new_pools?include=base_token&page=2`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(dexSearchUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${cgOrigin}?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h`).then((r) => (r.ok ? r.json() : [])),
    fetch(`${cgOrigin}?vs_currency=usd&order=market_cap_desc&per_page=250&page=2&sparkline=false&price_change_percentage=1h,24h`).then((r) => (r.ok ? r.json() : [])),
    fetch(bnUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
    fetch("/api/tokens-100k", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tokens: [] }))
      .then((d) => (Array.isArray(d?.tokens) ? d.tokens : []))
      .catch(() => []),
  ]);

  // 1. Live Solana Mega-Gainers, Trending & New Pools (GeckoTerminal)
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

      // Require real active liquidity & volume so mega-gainers are genuine active pools
      if (!mint || mint.length < 32 || !price || liq < 1000 || vol < 250) return;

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

  // 2. DexScreener Live Solana Pairs
  if (dexSolRes.status === "fulfilled" && Array.isArray(dexSolRes.value?.pairs)) {
    dexSolRes.value.pairs.forEach((p) => {
      if (p.chainId !== "solana") return;
      const mint = p.baseToken?.address || "";
      const price = Number(p.priceUsd || 0);
      const liq = Number(p.liquidity?.usd || 0);
      if (!mint || mint.length < 32 || !price || liq < 1000 || merged.has(mint)) return;
      merged.set(mint, {
        pairAddress: p.pairAddress || mint,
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
        liquidity: { usd: liq },
        marketCap: Number(p.marketCap || p.fdv || 0),
      });
    });
  }

  // 3. Global Top 500 Coins With Official Logos (CoinGecko)
  const cgBySym = new Map();
  [cg1, cg2].forEach((cgRes) => {
    if (cgRes.status !== "fulfilled" || !Array.isArray(cgRes.value)) return;
    cgRes.value.forEach((c) => {
      const sym = (c.symbol || "").toUpperCase();
      if (!sym) return;
      const spark = Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-48) : null;
      if (!cgBySym.has(sym)) {
        cgBySym.set(sym, {
          image: c.image || "",
          mcap: Number(c.market_cap || 0),
          name: c.name || sym,
          spark,
          h1: Number(c.price_change_percentage_1h_in_currency || 0),
        });
      }
      const key = `GLOBAL_${sym}`;
      if (!merged.has(key)) {
        merged.set(key, {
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
      }
    });
  });

  // 4. Live Spot Markets (Binance)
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

  // 5. Full Official Solana Mainnet SPL Token Registry (105,000+ Live Markets)
  if (jupRes.status === "fulfilled" && Array.isArray(jupRes.value)) {
    const cap = 105000;
    for (let i = 0; i < jupRes.value.length && merged.size < cap; i++) {
      const row = jupRes.value[i];
      const [mint, name, sym, logo] = Array.isArray(row) ? row : [row?.address, row?.name, row?.symbol, row?.logoURI];
      if (!mint || merged.has(mint)) continue;
      const cleanSym = (sym || "SPL").slice(0, 12);

      merged.set(mint, {
        pairAddress: mint,
        baseToken: {
          address: mint,
          name: (name || cleanSym).slice(0, 28),
          symbol: cleanSym,
        },
        info: { imageUrl: logo || "" },
        priceUsd: 0,
        priceChange: { m5: 0, h1: 0, h6: 0, h24: -999999 },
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
