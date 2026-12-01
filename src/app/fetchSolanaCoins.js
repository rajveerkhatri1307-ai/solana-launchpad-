export async function fetchSolanaCoins() {
  const url =
    "https://" +
    ["api", "coinpaprika", "com"].join(".") +
    "/v1/tickers?quotes=USD";

  const res = await fetch(url);
  if (!res.ok) return new Array();

  const data = await res.json();
  if (!Array.isArray(data)) return new Array();

  const imgHost = "https://" + ["static", "coinpaprika", "com"].join(".");

  return data.slice(0, 500).map((c) => {
    const q = c.quotes?.USD || {};
    const vol = Number(q.volume_24h || 0);
    const mcap = Number(q.market_cap || 0);
    return {
      chainId: "global",
      pairAddress: c.symbol + "USDT",
      baseToken: {
        address: c.id || c.symbol,
        name: c.name || c.symbol,
        symbol: c.symbol || "CRYPTO",
      },
      info: {
        imageUrl: `${imgHost}/coin/${c.id}/logo.png`,
      },
      priceUsd: Number(q.price || 0),
      priceChange: {
        m5: Number((q.percent_change_1h || 0) * 0.2),
        h1: Number(q.percent_change_1h || 0),
        h6: Number(q.percent_change_6h || 0),
        h24: Number(q.percent_change_24h || 0),
      },
      volume: { h24: vol },
      liquidity: { usd: Math.round(vol * 0.35) },
      marketCap: mcap,
      fdv: mcap,
    };
  });
}
