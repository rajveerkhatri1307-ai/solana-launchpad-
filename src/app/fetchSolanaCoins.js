import { binanceJson } from "./binance";
let CACHED_FULL_LIST = null;
let LAST_FETCH_TS = 0;

// /api/curve?all=1 -> table rows. Only coins still on the curve (graduated ones trade in their
// Meteora pool, which DexScreener/Jupiter list with full figures). Price, market cap and SOL in the
// curve are on-chain; volume and % changes aren't known here, so they stay null ("—").
function siteCoinRows(d) {
  const solUsd = Number(d?.solUsd) || 0;
  if (!(solUsd > 0) || !Array.isArray(d?.coins)) return [];
  return d.coins
    .filter((c) => !c.graduated && c.priceSol > 0 && c.symbol)
    .map((c) => ({
      chainId: "solana",
      dexId: "meteora-dbc",
      pairAddress: c.pool,
      baseToken: { address: c.mint, name: (c.name || c.symbol).slice(0, 28), symbol: c.symbol.slice(0, 12) },
      info: { imageUrl: c.image || "" },
      priceUsd: c.priceSol * solUsd,
      marketCap: c.mcapSol * solUsd,
      fdv: c.mcapSol * solUsd,
      liquidity: { usd: (c.liquiditySol || 0) * solUsd },
      volume: { h24: null },
      priceChange: { m5: null, h1: null, h6: null, h24: null },
      createdAt: c.launchedAt ? c.launchedAt * 1000 : null,
      onCurve: true,
      curveProgress: c.progress,
    }));
}

export async function fetchSolanaCoins(onBackgroundReady, onEarly) {
  if (CACHED_FULL_LIST && Date.now() - LAST_FETCH_TS < 15000 && CACHED_FULL_LIST.length >= 50000) {
    return CACHED_FULL_LIST;
  }

  const merged = new Map();

  const cgUrl =
    "https://" +
    ["api", "coingecko", "com"].join(".") +
    "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";

  // Fetch Exact Pump.fun Live Feed + PumpSwap/DEX Gainers + CoinGecko + Binance + Unlimited Registry
  const [pumpExactRes, pumpLiveRes, cgRes, bnRes, srvRes, siteRes] = await Promise.allSettled([
    // The two Solana lists are shown as soon as each arrives (onEarly), before the big-coin sources
    fetch("/api/pumpfun-exact", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { coins: [] }))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .then((list) => { try { if (list.length && onEarly) onEarly(list); } catch {} return list; })
      .catch(() => []),
    fetch("/api/pumpfun-live", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { coins: [] }))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .then((list) => { try { if (list.length && onEarly) onEarly(list); } catch {} return list; })
      .catch(() => []),
    fetch(cgUrl).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    binanceJson("/api/v3/ticker/24hr").then((d) => (Array.isArray(d) ? d : [])),
    // The site's own list carries CoinGecko's big coins too, for browsers where CoinGecko refuses
    fetch("/api/big-coins", { cache: "no-store", signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .catch(() => []),
    // Coins launched on this site (Meteora bonding curve, read on-chain by /api/curve)
    fetch("/api/curve?all=1", { cache: "no-store", signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => siteCoinRows(d))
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

  // 2b. Coins launched on this site, listed like any other coin (no ranking boost). Another source's
  // row for the same coin (DexScreener, Jupiter…) wins: it carries volume and % changes.
  if (siteRes.status === "fulfilled") {
    for (const c of siteRes.value) {
      const mint = c.baseToken.address;
      if (!merged.has(mint)) merged.set(mint, c);
    }
  }

  // 3. Global Top 250 Coins With Official Logos (CoinGecko)
  const cgBySym = new Map();
  if (cgRes.status === "fulfilled" && Array.isArray(cgRes.value)) {
    cgRes.value.forEach((c) => {
      const sym = (c.symbol || "").toUpperCase();
      // Several coins share a ticker: keep the biggest (CoinGecko's list is sorted by market cap)
      if (!sym || cgBySym.has(sym)) return;
      const spark = Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-25) : null;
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
            m5: null,
            h1: Number(Number(c.price_change_percentage_1h_in_currency || 0).toFixed(2)),
            h6: null,
            h24: Number(Number(c.price_change_percentage_24h_in_currency || 0).toFixed(2)),
          },
          volume: { h24: Number(c.total_volume || 0) },
          liquidity: { usd: null },
          marketCap: Number(c.market_cap || 0),
          // CoinGecko's own figures for exchange coins (they have no single pool, so no pool liquidity or trade count)
          cex: { supply: Number.isFinite(Number(c.circulating_supply)) && c.circulating_supply != null ? Number(c.circulating_supply) : null, athPct: Number.isFinite(Number(c.ath_change_percentage)) && c.ath_change_percentage != null ? Number(c.ath_change_percentage) : null },
        });
      }
    });
  }

  // 3b. CoinGecko refused this browser: use the big coins the server already fetched
  if (cgBySym.size === 0 && srvRes.status === "fulfilled") {
    for (const c of srvRes.value) {
      const addr = c?.baseToken?.address || "";
      const sym = String(c?.baseToken?.symbol || "").toUpperCase();
      if (!addr || addr.length >= 32 || !sym || cgBySym.has(sym)) continue;
      cgBySym.set(sym, { image: c.info?.imageUrl || "", mcap: Number(c.marketCap || 0), name: c.baseToken?.name || sym, spark: c.sparkline || null, h1: c.priceChange?.h1 ?? null });
      const key = `GLOBAL_${sym}`;
      if (!merged.has(key)) merged.set(key, c);
    }
  }

  // 4. Live Spot Markets (Binance): live price, 24h change and volume for the big coins above.
  // A Binance pair with no CoinGecko coin behind it (no name, logo or market cap) is not added.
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
      if (!extra || !prev) return;
      // Same ticker, different coin? (Binance's LIT is Litentry, CoinGecko's top LIT is Lighter.)
      // Only use Binance when its price agrees with CoinGecko's price for this coin.
      const cgPrice = Number(prev.priceUsd || 0);
      if (!(cgPrice > 0) || Math.abs(price / cgPrice - 1) > 0.1) return;
      merged.set(key, {
        ...prev,
        pairAddress: t.symbol,
        baseToken: { address: prev?.baseToken?.address || sym, name: extra?.name || sym, symbol: sym },
        info: { imageUrl: extra?.image || prev?.info?.imageUrl || "" },
        priceUsd: price,
        sparkline: extra?.spark || prev?.sparkline || null,
        priceChange: {
          m5: null,
          h1: extra?.h1 ?? null, // only CoinGecko's real 1h change; never derived from 24h
          h6: null,
          h24: Number(pct24.toFixed(2)),
        },
        // CoinGecko's volume covers every exchange; Binance's only its own pair
        volume: Number(prev?.volume?.h24) > 0 ? prev.volume : { h24: Math.round(vol) },
        liquidity: { usd: null },
        marketCap: extra?.mcap || 0, // unknown without CoinGecko; shown as "—"
      });
    });
  }

  // (The 100k-token name registry is no longer downloaded here: it was 5 MB with no prices, and
  // search uses /api/search instead.)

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
