export async function fetchSolanaOhlcv(mint, pair, tf) {
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const pfV3 = "https://" + ["frontend-api-v3", "pump", "fun"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };

  // 1. Resolve best on-chain Solana pool (Pump.fun, PumpSwap, Raydium, Meteora)
  let poolAddr = pair && pair.length >= 32 ? pair : "";
  if (!poolAddr && mint && mint.length >= 32) {
    try {
      const pRes = await fetch(
        `${gtOrigin}/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
        { headers: gtHeaders, next: { revalidate: 30 } }
      );
      if (pRes.ok) {
        const pJson = await pRes.json();
        poolAddr = pJson?.data?.at(0)?.attributes?.address || "";
      }
    } catch {}
  }

  // 2. Fetch real GeckoTerminal pool OHLCV candles
  if (poolAddr) {
    try {
      const timeframe = tf === "1d" ? "hour" : "minute";
      const agg = tf === "15m" ? 5 : tf === "1h" ? 15 : 1;
      const oRes = await fetch(
        `${gtOrigin}/api/v2/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/${timeframe}?aggregate=${agg}&limit=140`,
        { headers: gtHeaders, next: { revalidate: 15 } }
      );
      if (oRes.ok) {
        const oJson = await oRes.json();
        const list = oJson?.data?.attributes?.ohlcv_list || [];
        if (Array.isArray(list) && list.length >= 2) {
          return {
            source: "geckoterminal",
            bars: list.map(([t, o, h, l, c, v]) => ({
              t: Number(t),
              o: Number(o),
              h: Number(h),
              l: Number(l),
              c: Number(c),
              v: Number(v || 0),
            })),
          };
        }
      }
    } catch {}
  }

  // 3. Direct Pump.fun real candlestick fallback for early bonding-curve coins
  if (mint && mint.length >= 32) {
    try {
      const sec = tf === "15m" ? 300 : tf === "1h" ? 900 : 3600;
      const pfRes = await fetch(
        `${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=140&timeframe=${sec}`,
        { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, next: { revalidate: 15 } }
      );
      if (pfRes.ok) {
        const list = await pfRes.json();
        if (Array.isArray(list) && list.length >= 2) {
          return {
            source: "pumpfun",
            scaleToLive: true,
            bars: list.map((b) => ({
              t: Number(b.timestamp || 0),
              o: Number(b.open || 0),
              h: Number(b.high || 0),
              l: Number(b.low || 0),
              c: Number(b.close || 0),
              v: Number(b.volume || 0),
            })),
          };
        }
      }
    } catch {}
  }

  return { bars: [], source: "none" };
}
