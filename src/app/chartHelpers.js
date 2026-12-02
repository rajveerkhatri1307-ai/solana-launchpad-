import { formatExactPrice, alignLiveClose, buildDistinctFallback } from "./pricePrecision";

export { formatExactPrice };

export const TIMEFRAMES = [
  { id: "1m", label: "1M" },
  { id: "5m", label: "5M" },
  { id: "15m", label: "15M" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

export async function loadCandleBars(coin, tfId) {
  const mint = coin?.baseToken?.address || "";
  const pair = coin?.pairAddress || "";
  const symbol = coin?.baseToken?.symbol || "";

  try {
    const params = new URLSearchParams({ mint, pair, symbol, tf: tfId });
    const res = await fetch(`/api/candles?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.bars) && data.bars.length >= 4) {
        return alignLiveClose(data.bars, coin?.priceUsd);
      }
    }
  } catch {}

  return buildDistinctFallback(coin, tfId);
}
