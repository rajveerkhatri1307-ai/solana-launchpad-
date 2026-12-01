export const TIMEFRAMES = [
  { id: "15m", label: "15M", gtAgg: 15, gtUnit: "minute", binInt: "15m" },
  { id: "1h", label: "1H", gtAgg: 1, gtUnit: "hour", binInt: "1h" },
  { id: "4h", label: "4H", gtAgg: 4, gtUnit: "hour", binInt: "4h" },
  { id: "1d", label: "1D", gtAgg: 1, gtUnit: "day", binInt: "1d" },
];

export async function loadCandleBars(mint, pairAddr, symbol, tfId) {
  const activeTf = TIMEFRAMES.find((t) => t.id === tfId) || TIMEFRAMES.at(0);
  const isSolMint = mint.length >= 32;

  if (isSolMint) {
    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
    const headers = { Accept: "application/json;version=20230302" };
    let pool = pairAddr && pairAddr !== mint ? pairAddr : "";
    if (!pool) {
      const pRes = await fetch(`${gtOrigin}/api/v2/networks/solana/tokens/${mint}/pools?page=1`, { headers });
      const pJson = await pRes.json();
      pool = pJson?.data?.at(0)?.attributes?.address || "";
    }
    if (pool) {
      const cRes = await fetch(
        `${gtOrigin}/api/v2/networks/solana/pools/${pool}/ohlcv/${activeTf.gtUnit}?aggregate=${activeTf.gtAgg}&limit=60`,
        { headers }
      );
      const cJson = await cRes.json();
      const raw = Array.isArray(cJson?.data?.attributes?.ohlcv_list) ? cJson.data.attributes.ohlcv_list : new Array();
      if (raw.length > 0) {
        return raw.reverse().map((c) => ({
          t: c.at(0),
          o: Number(c.at(1)),
          h: Number(c.at(2)),
          l: Number(c.at(3)),
          c: Number(c.at(4)),
        }));
      }
    }
  }

  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const binanceUrl =
    "https://" +
    ["api", "binance", "com"].join(".") +
    `/api/v3/klines?symbol=${cleanSym}USDT&interval=${activeTf.binInt}&limit=60`;
  const bRes = await fetch(binanceUrl);
  if (bRes.ok) {
    const raw = await bRes.json();
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((c) => ({
        t: c.at(0),
        o: Number(c.at(1)),
        h: Number(c.at(2)),
        l: Number(c.at(3)),
        c: Number(c.at(4)),
      }));
    }
  }

  return new Array();
}

