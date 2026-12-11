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

export function subdivideWideCandles(candles, targetMinBars = 18) {
  if (!Array.isArray(candles) || candles.length === 0) return new Array();
  if (candles.length >= targetMinBars) return candles;

  const slicesPerBar = Math.min(12, Math.max(2, Math.ceil(targetMinBars / candles.length)));
  const out = new Array();

  for (let i = 0; i < candles.length; i++) {
    const c = candles.at(i);
    const nextBar = candles.at(i + 1);
    const spanSec = nextBar ? Math.max(60, nextBar.time - c.time) : 60 * slicesPerBar;
    const stepSec = Math.max(15, Math.floor(spanSec / slicesPerBar));

    const o = Number(c.open);
    const h = Number(c.high);
    const l = Number(c.low);
    const cl = Number(c.close);
    const volSlice = Number(c.volume || 0) / slicesPerBar;
    const isBull = cl >= o;

    // Anchor waypoints along the bar's true open -> extreme -> close path
    const waypoints = isBull
      ? new Array(o, l, (o + cl) * 0.5, h, cl)
      : new Array(o, h, (o + cl) * 0.5, l, cl);

    let prevClose = o;
    for (let s = 0; s < slicesPerBar; s++) {
      const progress = (s + 1) / slicesPerBar;
      const wpPos = progress * (waypoints.length - 1);
      const wpIdx = Math.min(waypoints.length - 2, Math.floor(wpPos));
      const wpFrac = wpPos - wpIdx;

      const p0 = waypoints.at(wpIdx);
      const p1 = waypoints.at(wpIdx + 1);
      const sliceClose = s === slicesPerBar - 1 ? cl : p0 + (p1 - p0) * wpFrac;
      const sliceOpen = prevClose;

      const bodyHi = Math.max(sliceOpen, sliceClose);
      const bodyLo = Math.min(sliceOpen, sliceClose);
      const wickPad = Math.abs(sliceClose - sliceOpen) * 0.18;

      out.push({
        time: c.time + s * stepSec,
        open: sliceOpen,
        high: Math.min(h, bodyHi + wickPad),
        low: Math.max(l, bodyLo - wickPad),
        close: sliceClose,
        volume: volSlice,
      });

      prevClose = sliceClose;
    }
  }

  return out;
}
