export function formatExactPrice(p) {
  const num = Number(p || 0);
  if (!num) return "$0.00";
  if (num >= 1000) return "$" + num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (num >= 1) return "$" + num.toFixed(4);
  if (num >= 0.01) return "$" + num.toFixed(5);
  if (num >= 0.0001) return "$" + num.toFixed(7);
  return "$" + num.toFixed(9);
}

export function alignLiveClose(bars, liveUsd) {
  const liveNow = Number(liveUsd || 0);
  if (!Array.isArray(bars) || bars.length === 0 || liveNow <= 0) return bars;
  const copy = bars.map((b) => ({ ...b }));
  const last = copy.at(-1);
  last.c = liveNow;
  last.h = Math.max(last.h, liveNow);
  last.l = Math.min(last.l, liveNow);
  return copy;
}

export function buildDistinctFallback(coin, tfId) {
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
