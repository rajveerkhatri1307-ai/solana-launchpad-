export function normalizeRealCandles(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) return new Array();

  const dedup = new Map();
  for (const item of rawList) {
    const t = Math.floor(Number(item?.time || 0));
    const o = Number(item?.open || 0);
    const h = Number(item?.high || 0);
    const l = Number(item?.low || 0);
    const c = Number(item?.close || 0);
    const v = Math.max(0, Number(item?.volume || 0));

    if (t > 0 && o > 0 && h > 0 && l > 0 && c > 0 && Number.isFinite(c)) {
      dedup.set(t, {
        time: t,
        open: o,
        high: Math.max(o, h, l, c),
        low: Math.min(o, h, l, c),
        close: c,
        volume: v,
      });
    }
  }

  const sorted = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  if (sorted.length === 0) return new Array();

  // Stitch consecutive candle opens to previous close for continuous Binance-style wicks
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted.at(i - 1);
    const curr = sorted.at(i);
    if (prev && curr) {
      curr.open = prev.close;
      curr.high = Math.max(curr.high, curr.open, curr.close);
      curr.low = Math.min(curr.low, curr.open, curr.close);
    }
  }

  // Normalize extreme first-block bonding-curve creation wick (e.g., $0.00000003 -> $0.0012)
  // so real intraday candles aren't squashed into a flat line
  if (sorted.length >= 4) {
    const closes = sorted.map((x) => x.close).sort((a, b) => a - b);
    const medianClose = closes.at(Math.floor(closes.length / 2)) || 0;

    if (medianClose > 0) {
      const floorLimit = medianClose * 0.12;
      const ceilLimit = medianClose * 8.5;

      for (let i = 0; i < Math.min(3, sorted.length); i++) {
        const bar = sorted.at(i);
        if (!bar) continue;
        if (bar.low < floorLimit) {
          bar.low = Math.max(floorLimit, Math.min(bar.open, bar.close) * 0.88);
        }
        if (bar.open < floorLimit) {
          bar.open = Math.max(floorLimit, bar.close * 0.92);
        }
        if (bar.high > ceilLimit) {
          bar.high = Math.min(ceilLimit, Math.max(bar.open, bar.close) * 1.12);
        }
      }
    }
  }

  return sorted;
}
