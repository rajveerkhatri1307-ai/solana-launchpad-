// The real figures around one moment of a chart, for "why did it move then?". Pure: no React, no window.
import { mid } from "./engine";

/** t0…t1 (unix seconds) widened to whole candles; null when the chart doesn't reach that moment. */
export function moment(c, t0, t1, step) {
  const n = c.length;
  if (n < 5 || t0 > c[n - 1].time + step || t1 + step < c[0].time) return null;
  const at = (t) => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (c[m].time <= t) lo = m;
      else hi = m - 1;
    }
    return lo;
  };
  const i0 = c[at(t0)].time < t0 - step ? Math.min(n - 1, at(t0) + 1) : at(t0);
  const i1 = Math.max(i0, at(t1));
  let hi = -Infinity;
  let lo = Infinity;
  let big = i0;
  let vol = 0;
  const body = (b) => (b.close / b.open - 1) * 100;
  for (let i = i0; i <= i1; i++) {
    hi = Math.max(hi, c[i].high);
    lo = Math.min(lo, c[i].low);
    vol += c[i].volume || 0;
    if (Math.abs(body(c[i])) > Math.abs(body(c[big]))) big = i;
  }
  const usual = mid(c.slice(Math.max(0, i0 - 100), i0).map((b) => b.volume || 0));
  const day = Math.round(86400 / step);
  return {
    t0: c[i0].time,
    t1: c[i1].time,
    n: i1 - i0 + 1,
    open: c[i0].open,
    close: c[i1].close,
    hi,
    lo,
    move: (c[i1].close / c[i0].open - 1) * 100,
    big: i1 > i0 ? { t: c[big].time, move: body(c[big]) } : null,
    vol: usual > 0 ? vol / (i1 - i0 + 1) / usual : null,
    before: day >= 1 && i0 - day >= 0 ? (c[i0].open / c[i0 - day].open - 1) * 100 : null,
    after: day >= 1 && i1 + day < n ? (c[i1 + day].close / c[i1].close - 1) * 100 : null,
  };
}
const pct = (v) => `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(1)}%`;
/** The same in plain sentences. o: { price, when, tf, btc (its move in the same time, %) } */
export function momentLines(m, { price, when, tf, btc }) {
  const day = tf === "1d" ? "day" : "24 hours";
  return [
    m.n > 1 ? `From ${when(m.t0)} to ${when(m.t1)} (${m.n} candles of ${tf}) the price went ${pct(m.move)}, from ${price(m.open)} to ${price(m.close)}.` : `The ${tf} candle of ${when(m.t0)} went ${pct(m.move)}, from ${price(m.open)} to ${price(m.close)}.`,
    `Highest ${price(m.hi)}, lowest ${price(m.lo)}.`,
    m.big ? `Its biggest candle: ${pct(m.big.move)} at ${when(m.big.t)}.` : null,
    m.vol != null ? `Volume was ${m.vol >= 10 ? Math.round(m.vol) : m.vol.toFixed(1)} times the usual.` : null,
    m.before != null ? `The ${day} before: ${pct(m.before)}.` : null,
    m.after != null ? `The ${day} after: ${pct(m.after)}.` : null,
    btc != null ? `Bitcoin in the same time: ${pct(btc)}.` : null,
  ].filter(Boolean);
}
