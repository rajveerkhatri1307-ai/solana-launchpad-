let CACHED_FAST_LIST = null;
let CACHED_100K_LIST = null;
let LAST_FAST_TS = 0;
let BACKGROUND_LOADING = false;

export async function fetchSolanaCoins(onBackground100kReady) {
  if (CACHED_100K_LIST && Date.now() - LAST_FAST_TS < 35000) {
    return CACHED_100K_LIST;
  }

  const merged = new Map();

  const bnUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/24hr";
  const cgUrl =
    "https://" +
    ["api", "coingecko", "com"].join(".") +
    "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";
  const dexBase = "https://" + ["api", "dexscreener", "com"].join(".");
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const gtHeaders = { Accept: "application/json;version=20230302" };

  const parseDexPairs = (pairs) => {
    if (!Array.isArray(pairs)) return;
    pairs.forEach((p) => {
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
          marketCap: Number(p.marketCap || p.fdv || 0),
        });
      }
    });
  };

  // Wave 1 (< 800ms): Live Pump.fun Market + GeckoTerminal Top Gainers + DexScreener + CoinGecko + Binance
  const [pumpLiveRes, gtGain1, gtTrend1, dexPump, dexSol, cgRes, bnRes] = await Promise.allSettled([
    fetch("/api/pumpfun-live", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { coins: [] }))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .catch(() => []),
    fetch(`${gtOrigin}/pools?sort=h24_price_change_percentage_desc&include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${dexBase}/latest/dex/search?q=pump`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(`${dexBase}/latest/dex/search?q=SOL`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    fetch(cgUrl).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch(bnUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]);

  // 1. Live Pump.fun Market Coins (with real IPFS logos & market caps)
  if (pumpLiveRes.status === "fulfilled" && Array.isArray(pumpLiveRes.value)) {
    pumpLiveRes.value.forEach((c) => {
      const mint = c?.baseToken?.address || "";
      if (mint && mint.length >= 32 && !merged.has(mint)) {
        merged.set(mint, c);
      }
    });
  }

  // 2. GeckoTerminal Top 24h Gainers & Trending Solana Pools
  [gtGain1, gtTrend1].forEach((res) => {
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
      if (!mint || mint.length < 32 || !price || liq < 500 || vol < 150) return;

      const meta = metaMap.get(baseId);
      const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
      const existing = merged.get(mint);
      if (!existing || h24 > Number(existing.priceChange?.h24 || 0)) {
        merged.set(mint, {
          pairAddress: attr.address || mint,
          createdAt: attr.pool_created_at || existing?.createdAt || null,
          baseToken: {
            address: mint,
            name: (meta?.name || existing?.baseToken?.name || sym).slice(0, 28),
            symbol: sym.slice(0, 12),
          },
          info: { imageUrl: meta?.image_url || existing?.info?.imageUrl || "" },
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

  if (dexPump.status === "fulfilled") parseDexPairs(dexPump.value?.pairs);
  if (dexSol.status === "fulfilled") parseDexPairs(dexSol.value?.pairs);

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
  }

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

  const fastArr = Array.from(merged.values());
  if (fastArr.length > 0) {
    CACHED_FAST_LIST = fastArr;
    LAST_FAST_TS = Date.now();
  }

  // Wave 2 (Background Hydration: extra DexScreener meme searches + 105,000 SPL Token Registry)
  if (!BACKGROUND_LOADING) {
    BACKGROUND_LOADING = true;
    (async () => {
      try {
        const extraTerms = ["pepe", "doge", "inu", "cat", "ai", "moon"];
        for (let i = 0; i < extraTerms.length; i += 2) {
          const batch = extraTerms.slice(i, i + 2);
          const resList = await Promise.allSettled(
            batch.map((q) =>
              fetch(`${dexBase}/latest/dex/search?q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) =>
                r.ok ? r.json() : null
              )
            )
          );
          resList.forEach((r) => {
            if (r.status === "fulfilled") parseDexPairs(r.value?.pairs);
          });
          if (typeof onBackground100kReady === "function") {
            onBackground100kReady(Array.from(merged.values()));
          }
          await new Promise((r) => setTimeout(r, 350));
        }

        const tRes = await fetch("/api/tokens-100k", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { tokens: [] }));
        const rows = Array.isArray(tRes?.tokens) ? tRes.tokens : [];
        if (rows.length > 0) {
          const fullMap = new Map(merged);
          for (let i = 0; i < rows.length && fullMap.size < 105000; i++) {
            const row = rows[i];
            const [mint, name, sym, logo] = Array.isArray(row) ? row : [row?.address, row?.name, row?.symbol, row?.logoURI];
            if (!mint || fullMap.has(mint)) continue;
            const cleanSym = (sym || "SPL").slice(0, 12);
            fullMap.set(mint, {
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
          CACHED_100K_LIST = Array.from(fullMap.values());
          if (typeof onBackground100kReady === "function") {
            onBackground100kReady(CACHED_100K_LIST);
          }
        }
      } catch {} finally {
        BACKGROUND_LOADING = false;
      }
    })();
  }

  return CACHED_100K_LIST || fastArr;
}
