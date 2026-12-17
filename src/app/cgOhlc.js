// CoinGecko OHLC for big coins Binance doesn't list. CoinGecko picks the candle size from the
// range (1-2 days: 30m, 3-30 days: 4h, 31+ days: 4 days) and stamps each candle with its CLOSE
// time. These helpers shift the stamp to the candle's start (how the chart reads time) and,
// where asked, group real candles into longer ones (e.g. six real 4h candles -> one 1D candle).
export const CG_RANGES = {
  "1d": { days: 30, src: 14400, out: 86400, tf: "1d" },
  "4h": { days: 30, src: 14400, out: 14400, tf: "4h" },
  "1h": { days: 1, src: 1800, out: 3600, tf: "1h" }, // free API only allows days 1, 7, 14, 30, 90, 180, 365
  short: { days: 1, src: 1800, out: 1800, tf: "30m" },
};

export function cgRangeFor(tf) {
  return CG_RANGES[tf] || CG_RANGES.short;
}

export function cgRowsToCandles(rows, range) {
  if (!Array.isArray(rows)) return [];
  const buckets = new Map();
  for (const row of rows) {
    const [ms, o, h, l, c] = (Array.isArray(row) ? row : []).map(Number);
    if (!(ms > 0 && o > 0 && h > 0 && l > 0 && c > 0)) continue;
    const start = Math.floor(ms / 1000) - range.src; // close time -> start time
    const key = Math.floor(start / range.out) * range.out;
    const b = buckets.get(key);
    if (!b) buckets.set(key, { time: key, open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c, volume: 0, _first: start, _last: start });
    else {
      if (start < b._first) { b._first = start; b.open = o; }
      if (start > b._last) { b._last = start; b.close = c; }
      b.high = Math.max(b.high, h, o, c);
      b.low = Math.min(b.low, l, o, c);
    }
  }
  return [...buckets.values()]
    .sort((a, b) => a.time - b.time)
    .map(({ _first, _last, ...k }) => k);
}
