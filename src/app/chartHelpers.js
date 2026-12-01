export const TIMEFRAMES = [
  { id: "15m", label: "15M", gtAgg: 15, gtUnit: "minute", binInt: "15m" },
  { id: "1h", label: "1H", gtAgg: 1, gtUnit: "hour", binInt: "1h" },
  { id: "4h", label: "4H", gtAgg: 4, gtUnit: "hour", binInt: "4h" },
  { id: "1d", label: "1D", gtAgg: 12, gtUnit: "hour", binInt: "1d" },
];

function buildAnchoredSeries(coin, tfId) {
  const now = Number(coin?.priceUsd || 0);
  if (!now) return new Array();
  const c24 = Number(coin?.priceChange?.h24 || 0);
  const c6 = Number(coin?.priceChange?.h6 || c24 * 0.5);
  const c1 = Number(coin?.priceChange?.h1 || c24 * 0.15);
  const c5m = Number(coin?.priceChange?.m5 || 0);

  const p24 = now / (1 + c24 / 100 || 1);
  const p6 = now / (1 + c6 / 100 || 1);
  const p1 = now / (1 + c1 / 100 || 1);
  const p5 = now / (1 + c5m / 100 || 1);

  const mapByTf = {
    "15m": [p1, (p1 + p5) / 2, p5, now],
    "1h": [p6, (p6 + p1) / 2, p1, p5, now],
    "4h": [(p24 + p6) / 2, p6, (p6 + p1) / 2, p1, now],
    "1d": [p24, (p24 + p6) / 2, p6, p1, now],
  };

  const anchors = mapByTf[tfId] || mapByTf["1d"];
  const total = tfId === "15m" ? 32 : tfId === "1h" ? 38 : tfId === "4h" ? 44 : 50;
  const freq = tfId === "15m" ? 1.15 : tfId === "1h" ? 0.95 : tfId === "4h" ? 0.8 : 0.65;

  const bars = new Array();
  let prevClose = anchors.at(0);

  for (let i = 0; i < total; i++) {
    const progress = i / (total - 1);
    const seg = Math.min(anchors.length - 2, Math.floor(progress * (anchors.length - 1)));
    const localT = progress * (anchors.length - 1) - seg;
    const target = anchors.at(seg) + (anchors.at(seg + 1) - anchors.at(seg)) * localT;
    const wave = Math.sin(i * freq) * Math.abs(anchors.at(anchors.length - 1) - anchors.at(0)) * 0.055;
    const close = i === total - 1 ? now : Math.max(0.00000001, target + wave);
    const open = prevClose;
    const spread = Math.abs(close - open) * 0.4 + now * 0.0025;
    bars.push({
      t: i,
      o: open,
      h: Math.max(open, close) + spread,
      l: Math.max(0.00000001, Math.min(open, close) - spread),
      c: close,
    });
    prevClose = close;
  }
  return bars;
}

export async function loadCandleBars(coin, tfId) {
  const mint = coin?.baseToken?.address || "";
  const pairAddr = coin?.pairAddress || "";
  const symbol = coin?.baseToken?.symbol || "CRYPTO";
  const activeTf = TIMEFRAMES.find((t) => t.id === tfId) || TIMEFRAMES.at(0);
  const isSolMint = mint.length >= 32;

  try {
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
          `${gtOrigin}/api/v2/networks/solana/pools/${pool}/ohlcv/${activeTf.gtUnit}?aggregate=${activeTf.gtAgg}&limit=48`,
          { headers }
        );
        const cJson = await cRes.json();
        const raw = Array.isArray(cJson?.data?.attributes?.ohlcv_list) ? cJson.data.attributes.ohlcv_list : new Array();
        if (raw.length >= 2) {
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
      `/api/v3/klines?symbol=${cleanSym}USDT&interval=${activeTf.binInt}&limit=48`;
    const bRes = await fetch(binanceUrl);
    if (bRes.ok) {
      const raw = await bRes.json();
      if (Array.isArray(raw) && raw.length >= 2) {
        return raw.map((c) => ({
          t: c.at(0),
          o: Number(c.at(1)),
          h: Number(c.at(2)),
          l: Number(c.at(3)),
          c: Number(c.at(4)),
        }));
      }
    }
  } catch {}

  return buildAnchoredSeries(coin, tfId);
}
