// Order book helpers shared by the Futures screen (lighter.js) and the exchange coins' screen (CexTrade.js).
// Entries are [price, size]; nothing is added or smoothed: only the exchange's own levels, grouped when asked.

/** The best `n` levels of each side, grouped to `step` dollars when it is set. */
export function bookLevels(book, n = 14, step = 0) {
  if (!book) return { asks: [], bids: [] };
  const group = (entries, isAsk) => {
    const out = new Map();
    for (const [p, s] of entries) {
      const px = Number(p);
      const k = step > 0 ? (isAsk ? Math.ceil(px / step - 1e-9) * step : Math.floor(px / step + 1e-9) * step) : px;
      out.set(k, (out.get(k) || 0) + s);
    }
    return [...out.entries()].map(([px, sz]) => ({ px, sz }));
  };
  const asks = group(book.asks, true).sort((a, b) => a.px - b.px).slice(0, n);
  const bids = group(book.bids, false).sort((a, b) => b.px - a.px).slice(0, n);
  return { asks, bids };
}

/** Running totals from the best price outward (the bars and the Total column). */
export function withDepth(rows) {
  let sz = 0;
  let usd = 0;
  return rows.map((l) => {
    sz += l.sz;
    usd += l.sz * l.px;
    return { ...l, cum: sz, cumUsd: usd };
  });
}

/** Price groupings that make sense for a price: [0 = none, a 1/10,000th, 1/1,000th, 1/100th of it]. */
export function groupSteps(mid) {
  if (!(mid > 0)) return [0];
  const e = 10 ** (Math.floor(Math.log10(mid)) - 4);
  return [0, e, e * 10, e * 100];
}
