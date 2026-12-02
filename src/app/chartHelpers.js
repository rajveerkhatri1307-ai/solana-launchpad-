export const TIMEFRAMES = [
  { id: "15m", label: "15M" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

export function formatExactPrice(p) {
  const num = Number(p || 0);
  if (!num) return "$0.00";
  if (num >= 1000) return "$" + num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (num >= 1) return "$" + num.toFixed(4);
  if (num >= 0.01) return "$" + num.toFixed(5);
  if (num >= 0.0001) return "$" + num.toFixed(7);
  return "$" + num.toFixed(9);
}

function buildDistinctFallback(coin, tfId) {
  const now = Number(coin?.priceUsd || 0);
  if (!now) return new Array();
  const seed = (coin?.baseToken?.symbol || "SOL").split("").reduce((a, c) => a + c.charCodeAt(0), 11);

  const multByTf = { "15m": 0.04, "1h": 0.12, "4h": 0.28, "1d": 0.55 };
  const c24 = Number(coin?.priceChange?.h24 || 0);
  const effectivePct = tfId === "1d" && c24 !== 0 ? c24 : (c24 || 25) * (multByTf[tfId] || 0.2);
  const start = Math.max(now * 0.05, now / (1 + effectivePct / 100 || 1));

  const count = tfId === "15m" ? 30 : tfId === "1h" ? 36 : tfId === "4h" ? 42 : 48;
  const tfOffset = tfId === "15m" ? 1.1 : tfId === "1h" ? 2.7 : tfId === "4h" ? 4.3 : 6.1;

  const bars = new Array();
  let prev = start;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const drift = start + (now - start) * t;
    const swing = Math.sin(seed + i * 0.85 + tfOffset) * Math.abs(now - start) * 0.14;
    const close = i === count - 1 ? now : Math.max(now * 0.01, drift + swing);
    const wick = Math.abs(close - prev) * 0.45 + now * 0.004;
    bars.push({
      t: i,
      o: prev,
      h: Math.max(prev, close) + wick,
      l: Math.max(now * 0.005, Math.min(prev, close) - wick),
      c: close,
    });
    prev = close;
  }
  return bars;
}

export async function loadCandleBars(coin, tfId) {
  const mint = coin?.baseToken?.address || "";
  const pair = coin?.pairAddress || "";
  const symbol = coin?.baseToken?.symbol || "";

  try {
    const params = new URLSearchParams({ mint, pair, symbol, tf: tfId });
    const res = await fetch(`/api/candles?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.bars) && data.bars.length >= 2) {
        return data.bars;
      }
    }
  } catch {}

  return buildDistinctFallback(coin, tfId);
}
