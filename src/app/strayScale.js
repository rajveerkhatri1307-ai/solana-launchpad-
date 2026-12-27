// A lone trade far outside every other candle in view (a thin book swept at night, a mistyped order) stretches the price
// scale so far that the rest of the chart turns into a flat line (Lighter's palladium, 27 Dec 2026: one sell at $470.6 with
// the price at $941; copper: one buy at $16.57 with the price at $5.51). The candle stays drawn exactly as it traded; only
// the scale stops stretching to it, and the chart's high/low label still names the real price.
// A wick counts as stray only when all three hold: it reaches 5%+ of the price beyond every other candle in view, that gap is
// 12+ times a typical candle's range, and more than the whole spread of the other candles. A real crash or pump is followed
// by more candles out there, so it never qualifies; of the newest candle only a wick can be left out, its open and close
// (the price now) always stay in view.
const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

export function strayBounds(list, from, to) {
  if (!Array.isArray(list)) return null;
  const a = Math.max(0, Math.floor(from)), b = Math.min(list.length - 1, Math.ceil(to));
  if (b - a + 1 < 12) return null;
  const view = list.slice(a, b + 1);
  const ref = median(view.map((c) => c.close));
  if (!(ref > 0)) return null;
  const typical = median(view.map((c) => c.high - c.low));
  const newest = view.length - 1;
  const out = new Set();
  const span = () => {
    let hi = -Infinity, lo = Infinity;
    for (let i = 0; i < view.length; i++) {
      if (out.has(i)) continue;
      if (view[i].high > hi) hi = view[i].high;
      if (view[i].low < lo) lo = view[i].low;
    }
    return { hi, lo };
  };
  for (const up of [true, false]) {
    for (let k = 0; k < 3; k++) {
      let e = -1;
      for (let i = 0; i <= newest; i++) {
        if (out.has(i)) continue;
        if (e < 0 || (up ? view[i].high > view[e].high : view[i].low < view[e].low)) e = i;
      }
      if (e < 0) break;
      out.add(e);
      const rest = span();
      out.delete(e);
      const gap = up ? view[e].high - rest.hi : rest.lo - view[e].low;
      if (gap > 0.05 * ref && gap > 12 * typical && gap > (rest.hi - rest.lo)) out.add(e);
      else break;
    }
  }
  if (!out.size) return null;
  let { hi, lo } = span();
  if (out.has(newest)) {
    const n = view[newest];
    hi = Math.max(hi, n.open, n.close);
    lo = Math.min(lo, n.open, n.close);
  }
  return { lo, hi, stray: [...out].map((i) => view[i].time) };
}
