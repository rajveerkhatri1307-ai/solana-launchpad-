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

    if (
      t > 0 &&
      o > 0 &&
      h > 0 &&
      l > 0 &&
      c > 0 &&
      Number.isFinite(o) &&
      Number.isFinite(h) &&
      Number.isFinite(l) &&
      Number.isFinite(c)
    ) {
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

  return Array.from(dedup.values()).sort((a, b) => a.time - b.time);
}
