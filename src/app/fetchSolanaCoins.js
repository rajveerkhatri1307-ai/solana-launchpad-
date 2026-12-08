let CACHED_FULL_LIST = null;
let LAST_FETCH_TS = 0;

export async function fetchSolanaCoins(onBackgroundReady) {
  if (CACHED_FULL_LIST && Date.now() - LAST_FETCH_TS < 15000 && CACHED_FULL_LIST.length >= 50000) {
    return CACHED_FULL_LIST;
  }

  const merged = new Map();

  const bnUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/24hr";
  const cgUrl =
    "https://" +
    ["api", "coingecko", "com"].join(".") +
    "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";

  // Fetch Exact Pump.fun Live Feed + PumpSwap/DEX Gainers + CoinGecko + Binance + Unlimited Registry
  const [pumpExactRes, pumpLiveRes, cgRes, bnRes, regRes] = await Promise.allSettled([
    fetch("/api/pumpfun-exact", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { coins: [] }))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .catch(() => []),
    fetch("/api/pumpfun-live", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { coins: [] }))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .catch(() => []),
    fetch(cgUrl).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch(bnUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch("/api/tokens-100k", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tokens: [] }))
      .then((d) => (Array.isArray(d?.tokens) ? d.tokens : []))
      .catch(() => []),
  ]);

  // 1. Exact Pump.fun & PumpSwap Coins (exact bonding-curve & pool USD prices)
  if (pumpExactRes.status === "fulfilled" && Array.isArray(pumpExactRes.value)) {
    for (const c of pumpExactRes.value) {
      const mint = c?.baseToken?.address || "";
      if (mint && mint.length >= 32 && !merged.has(mint)) {
        merged.set(mint, c);
      }
    }
  }

  // 2. Additional Verified Solana & PumpSwap Runners
  if (pumpLiveRes.status === "fulfilled" && Array.isArray(pumpLiveRes.value)) {
    for (const c of pumpLiveRes.value) {
      const mint = c?.baseToken?.address || "";
      if (mint && mint.length >= 32 && !merged.has(mint)) {
        merged.set(mint, c);
      }
    }
  }

  // 3. Global Top 250 Coins With Official Logos (CoinGecko)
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

  // 5. Full Unlimited Solana Mainnet SPL & Pump.fun Token Registry
  if (regRes.status === "fulfilled" && Array.isArray(regRes.value)) {
    for (let i = 0; i < regRes.value.length; i++) {
      const row = regRes.value[i];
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
    CACHED_FULL_LIST = finalArr;
    LAST_FETCH_TS = Date.now();
    if (typeof onBackgroundReady === "function") {
      onBackgroundReady(finalArr);
    }
  }

  return finalArr;
}
