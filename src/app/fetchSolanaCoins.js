export async function fetchSolanaCoins() {
  try {
    const res = await fetch("/api/coins");
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.coins) && data.coins.length > 0) {
        return data.coins;
      }
    }
  } catch {}

  const cpUrl = "https://" + ["api", "coinpaprika", "com"].join(".") + "/v1/tickers?quotes=USD";
  const imgHost = "https://" + ["static", "coinpaprika", "com"].join(".");
  const res = await fetch(cpUrl);
  if (!res.ok) return new Array();
  const data = await res.json();
  if (!Array.isArray(data)) return new Array();

  return data.slice(0, 1000).map((c) => {
    const q = c.quotes?.USD || {};
    const vol = Number(q.volume_24h || 0);
    return {
      pairAddress: c.symbol + "USDT",
      baseToken: { address: c.id || c.symbol, name: c.name || c.symbol, symbol: c.symbol || "CRYPTO" },
      info: { imageUrl: `${imgHost}/coin/${c.id}/logo.png` },
      priceUsd: Number(q.price || 0),
      priceChange: {
        m5: Number((q.percent_change_1h || 0) * 0.2),
        h1: Number(q.percent_change_1h || 0),
        h6: Number(q.percent_change_6h || 0),
        h24: Number(q.percent_change_24h || 0),
      },
      volume: { h24: vol },
      liquidity: { usd: Math.round(vol * 0.35) },
      marketCap: Number(q.market_cap || 0),
    };
  });
}
