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

// The same 250 coins read by the visitor's browser: CoinGecko's figures, with Binance's live price for a coin whose
// ticker and price both agree (Binance's LIT is Litentry, CoinGecko's top LIT is Lighter)
async function browserBigCoins() {
  const url = "https://" + ["api", "coingecko", "com"].join(".") + "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";
  const [cg, bn] = await Promise.all([
    fetch(url).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    binanceJson("/api/v3/ticker/24hr?type=MINI").catch(() => null),
  ]);
  const pairs = new Map((Array.isArray(bn) ? bn : []).map((t) => [t.symbol, t]));
  const n = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const r2 = (v) => (v == null ? null : Number(v.toFixed(2)));
  return (Array.isArray(cg) ? cg : [])
    .filter((c) => c?.id && c.id.length < 32 && Number(c.current_price) > 0)
    .map((c) => {
      const sym = String(c.symbol || "").toUpperCase();
      const ref = Number(c.current_price);
      const t = pairs.get(`${sym}USDT`);
      const last = Number(t?.lastPrice || 0);
      const open = Number(t?.openPrice || 0);
      const live = last > 0 && open > 0 && Math.abs(last / ref - 1) <= 0.1 && Number(t.quoteVolume || 0) >= 5000;
      const price = live ? last : ref;
      const mcap = n(c.market_cap);
      return {
        cgId: c.id,
        pairAddress: `${sym}USDT`,
        baseToken: { address: c.id, name: String(c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
        info: { imageUrl: c.image || "" },
        priceUsd: price,
        sparkline: Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-25) : null,
        priceChange: { m5: null, h1: r2(n(c.price_change_percentage_1h_in_currency)), h6: null, h24: r2(live ? (last / open - 1) * 100 : n(c.price_change_percentage_24h_in_currency)) },
        volume: { h24: Number(c.total_volume || 0) },
        liquidity: { usd: null }, // an exchange coin has no single pool
        marketCap: mcap > 0 ? mcap * (price / ref) : 0,
        cex: { supply: n(c.circulating_supply), athPct: n(c.ath_change_percentage), ...(n(c.ath) > 0 ? { ath: n(c.ath) } : {}) },
      };
    });
}

export async function fetchSolanaCoins(onBackgroundReady, onEarly) {
  if (CACHED_FULL_LIST && Date.now() - LAST_FETCH_TS < 15000 && CACHED_FULL_LIST.length >= 50000) {
    return CACHED_FULL_LIST;
  }

  const merged = new Map();

  const [pumpExactRes, pumpLiveRes, bigRes, siteRes] = await Promise.allSettled([
    // Each list is shown as soon as it arrives (onEarly)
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
    // The 250 biggest coins: the server keeps them ready with the exchanges' live prices, where each one trades and its
    // launch date (api/cexCoins.js). Only when it has none does this browser read CoinGecko and Binance itself.
    fetch("/api/big-coins", { cache: "no-store", signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => (Array.isArray(d?.coins) ? d.coins : []))
      .catch(() => [])
      .then((list) => (list.length >= 50 ? list : browserBigCoins().catch(() => list)))
      .then((list) => { try { if (list.length && onEarly) onEarly(list); } catch {} return list; }),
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

  // 3. The biggest exchange coins, by CoinGecko id (several coins share a ticker)
  if (bigRes.status === "fulfilled") {
    for (const c of bigRes.value) {
      const id = c?.baseToken?.address || "";
      if (id && id.length < 32 && !merged.has(`GLOBAL_${id}`)) merged.set(`GLOBAL_${id}`, c);
    }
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
