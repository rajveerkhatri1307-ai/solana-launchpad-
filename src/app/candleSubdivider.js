export function buildCandlesFromRealTrades(trades, bucketSec = 30) {
  if (!Array.isArray(trades) || trades.length === 0) return new Array();

  const sorted = trades
    .map((t) => ({
      time: Math.floor(Number(t?.time || 0)),
      price: Number(t?.price || 0),
      usd: Math.max(0, Number(t?.usd || 0)),
    }))
    .filter((t) => t.time > 0 && t.price > 0 && Number.isFinite(t.price))
    .sort((a, b) => a.time - b.time);

  if (sorted.length === 0) return new Array();

  const buckets = new Map();
  for (const tr of sorted) {
    const bTime = Math.floor(tr.time / bucketSec) * bucketSec;
    const existing = buckets.get(bTime);
    if (!existing) {
      buckets.set(bTime, {
        time: bTime,
        open: tr.price,
        high: tr.price,
        low: tr.price,
        close: tr.price,
        volume: tr.usd,
      });
    } else {
      existing.high = Math.max(existing.high, tr.price);
      existing.low = Math.min(existing.low, tr.price);
      existing.close = tr.price;
      existing.volume += tr.usd;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}
