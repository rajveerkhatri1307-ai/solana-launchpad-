// What each automatic drawing of Chart Lab puts on the chart, from the real candles (engine.js). Pure: no React.
//
// Shapes (drawn by AutoShapes in ChartDrawings.js; times in seconds, prices in dollars):
//   seg    a → b, a line; ext "r" runs it on to the right edge
//   hl     a level from t0 to the right edge
//   zone   a box from t0 to t1 (or the right edge) between two prices
//   span   the full height from t0 to t1
//   poly   a line through many points
//   band   the area between lo and hi
//   tag    a word above or below a point
//   profile  volume at each price, as bars from the left edge
import { keyLevels, volumeProfile } from "../analyzerMath";
import * as E from "./engine";

const G = "#0ecb81";
const R = "#f6465d";
const B = "#38bdf8";
const Y = "#facc15";
const P = "#c084fc";
export const LAYER_INFO = {
  levels: { name: "Support & resistance", hint: "Prices where the chart turned before" },
  trend: { name: "Trend lines", hint: "Lines through at least three real turning points" },
  channel: { name: "Channel", hint: "A trend line with a parallel price also turned at" },
  shape: { name: "Chart patterns", hint: "Double tops, triangles, flags… and how each one ended" },
  structure: { name: "Highs & lows", hint: "Higher highs, lower lows, and where the trend broke" },
  zones: { name: "Buy & sell zones", hint: "Where the last strong moves started" },
  gaps: { name: "Price gaps", hint: "Prices a fast move jumped over and hasn't been back to" },
  diverge: { name: "Divergences", hint: "Price made a new high or low but momentum didn't" },
  days: { name: "Day & week lines", hint: "Yesterday's, last week's and last month's high and low" },
  sessions: { name: "Sessions", hint: "Asia, Europe, America: each session's range" },
  volume: { name: "Busiest prices", hint: "How much was traded at each price" },
  fib: { name: "Fibonacci", hint: "The usual retracement levels of the biggest move on screen" },
  vwap: { name: "Average paid", hint: "The average price paid since a candle you choose" },
  ahead: { name: "Range ahead", hint: "How far price usually gets in as many candles, up or down" },
  alike: { name: "Look-alikes", hint: "Past stretches shaped like now, and what came next" },
};
const pct = (v, d = 1) => `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(d)}%`;

/** { shapes, lines, note } of one automatic drawing. `o`: { step, view, anchor, alike: {len, ahead}, price(p) } */
export function drawLayer(id, c, o) {
  const none = { shapes: [], note: "" };
  const n = c.length;
  if (n < 12) return none;
  const last = c[n - 1];
  const f = o.price;
  const step = o.step;
  if (id === "levels") {
    const l = keyLevels(c);
    const one = (x, up) => ({ k: "hl", t0: c[Math.max(0, n - 220)].time, p: x.price, color: up ? G : R, dash: "dash", label: `${up ? "Support" : "Resistance"}${x.touches > 1 ? ` ×${x.touches}` : ""}` });
    const near = [l.support[0], l.resistance[0]].filter(Boolean);
    return { shapes: [...l.support.map((x) => one(x, true)), ...l.resistance.map((x) => one(x, false))], note: near.length ? `Nearest support ${l.support[0] ? f(l.support[0].price) : "none"}, resistance ${l.resistance[0] ? f(l.resistance[0].price) : "none"}` : "No clear levels on these candles yet" };
  }
  if (id === "trend") {
    const l = E.trendLines(c);
    return {
      shapes: l.map((x) => ({ k: "seg", a: { t: x.t0, p: x.p0 }, b: x.broke >= 0 ? { t: c[x.broke].time, p: x.p0 + x.k * (x.broke - x.i0) } : { t: last.time, p: x.now }, ext: x.broke >= 0 ? null : "r", color: x.up ? G : R, width: 2, dash: x.broke >= 0 ? "dash" : null, label: x.broke >= 0 ? `${x.up ? "Support" : "Resistance"} line broken` : `${x.up ? "Support" : "Resistance"} line ×${x.touches}` })),
      note: l.length ? `${l.length} line${l.length > 1 ? "s" : ""} with 3 or more touches` : "No line with three clean touches here. Try a longer candle size.",
    };
  }
  if (id === "channel") {
    const ch = E.channel(c);
    if (!ch) return { shapes: [], note: "No clean channel on these candles" };
    const l = ch.line;
    const a = { t: l.t0, p: l.p0 };
    const b = { t: last.time, p: l.now };
    const two = [{ t: a.t, lo: Math.min(a.p, a.p + ch.off), hi: Math.max(a.p, a.p + ch.off) }, { t: b.t, lo: ch.lo, hi: ch.hi }];
    return {
      shapes: [
        { k: "band", pts: two, color: B, fill: 0.08 },
        { k: "seg", a, b, ext: "r", color: B, width: 1.8 },
        { k: "seg", a: { t: a.t, p: a.p + ch.off }, b: { t: b.t, p: b.p + ch.off }, ext: "r", color: B, width: 1.8, label: `${ch.dir[0].toUpperCase()}${ch.dir.slice(1)} channel` },
        { k: "seg", a: { t: a.t, p: a.p + ch.off / 2 }, b: { t: b.t, p: b.p + ch.off / 2 }, ext: "r", color: B, width: 1, dash: "dot" },
      ],
      note: `A ${ch.dir} channel from ${f(ch.lo)} to ${f(ch.hi)}; price is ${Math.round(Math.max(0, Math.min(100, ch.where)))}% of the way up`,
    };
  }
  if (id === "zones") {
    const z = E.zones(c);
    if (!z) return none;
    const one = (x) => ({ k: "zone", t0: x.t, lo: x.lo, hi: x.hi, color: x.up ? G : R, fill: 0.13, label: `${x.up ? "Buyers" : "Sellers"} · ${x.tests ? `tested ${x.tests}×` : "not tested yet"}` });
    const l = [...z.demand, ...z.supply];
    return { shapes: l.map(one), note: l.length ? `${z.demand.length} buy and ${z.supply.length} sell zone${l.length > 1 ? "s" : ""} still standing` : "No zone still standing near the price" };
  }
  if (id === "gaps") {
    const g = E.gaps(c);
    if (!g) return none;
    return { shapes: g.open.map((x) => ({ k: "zone", t0: x.t, lo: x.lo, hi: x.hi, color: x.up ? B : P, fill: 0.16, label: `Gap ${pct(((x.up ? x.hi : x.lo) / last.close - 1) * 100)}` })), note: g.open.length ? `${g.open.length} open gap${g.open.length > 1 ? "s" : ""} near the price` : "No open gaps" };
  }
  if (id === "structure") {
    const s = E.structure(c);
    if (!s) return none;
    return {
      shapes: [
        ...s.labels.slice(-14).map((x) => ({ k: "tag", t: x.t, p: x.p, above: x.hi, text: x.text, color: x.text === "HH" || x.text === "HL" ? G : R })),
        ...s.events.slice(-6).map((x) => ({ k: "seg", a: { t: x.from, p: x.p }, b: { t: x.t, p: x.p }, color: x.dir > 0 ? G : R, width: 1.4, dash: x.turn ? null : "dash", midLabel: x.turn ? "Turn" : "Break" })),
      ],
      note: s.trend > 0 ? "Trend up: the last break was upwards" : s.trend < 0 ? "Trend down: the last break was downwards" : "No trend yet",
    };
  }
  if (id === "shape") {
    const s = E.shapes(c);
    if (!s) return none;
    const l = s.list.slice(-4);
    const out = [];
    for (const x of l) {
      const bias = x.broke ? x.broke.dir : E.SHAPES[x.k].bias;
      const color = bias > 0 ? G : bias < 0 ? R : Y;
      out.push({ k: "poly", pts: x.pts.map((q) => ({ t: q.t, p: q.p })), color, width: 1.8, dots: true });
      if (x.neck) out.push({ k: "seg", a: x.neck[0], b: x.neck[1], color, width: 1.3, dash: "dash" });
      for (const e of x.edges || []) out.push({ k: "seg", a: e[0], b: e[1], color, width: 1.5 });
      const top = x.pts.reduce((m, q) => (q.p > m.p ? q : m), x.pts[0]);
      const state = { forming: "forming", open: "broke, running", worked: "worked", failed: "failed", neither: "went nowhere" }[x.state];
      out.push({ k: "tag", t: top.t, p: top.p, above: true, text: `${E.SHAPES[x.k].name} · ${state}`, color, big: true });
      if (x.state === "open" && x.target) out.push({ k: "hl", t0: c[x.broke.i].time, p: x.target, color, dash: "dot", label: "Its height from the break" });
    }
    const w = s.list.at(-1);
    return { shapes: out, note: w ? `Latest: ${E.SHAPES[w.k].name.toLowerCase()}` : "No classic pattern on these candles" };
  }
  if (id === "diverge") {
    const d = E.divergences(c);
    if (!d) return none;
    const out = [];
    for (const x of d.list.slice(-5)) {
      const up = x.kind === "up";
      out.push({ k: "seg", a: { t: x.a.t, p: x.a.p }, b: { t: x.b.t, p: x.b.p }, color: up ? G : R, width: 2 });
      out.push({ k: "tag", t: x.b.t, p: x.b.p, above: !up, text: up ? "Selling is tiring" : "Buying is tiring", color: up ? G : R });
    }
    return { shapes: out, note: d.list.length ? `${d.list.length} on this chart` : "No divergence on these candles" };
  }
  if (id === "days") {
    const l = E.periodLevels(c, step);
    const col = { day: B, week: Y, month: P };
    return { shapes: l.map((x) => ({ k: "hl", t0: x.t, p: x.p, color: col[x.kind], dash: "dash", label: x.name })), note: l.length ? `${l.length} lines` : "This chart doesn't reach back a full day yet, or its candles are a day long" };
  }
  if (id === "sessions") {
    const s = E.sessions(c, step);
    if (!s) return { shapes: [], note: "Sessions need candles of 1 hour or less" };
    return { shapes: s.boxes.map((b) => ({ k: "zone", t0: b.t0, t1: b.t1, lo: b.low, hi: b.high, color: E.SESSIONS.find((x) => x.k === b.k).color, fill: 0.09, topLabel: E.SESSIONS.find((x) => x.k === b.k).name })), note: s.now ? `Now: ${s.now.name}` : "" };
  }
  if (id === "volume") {
    const v = volumeProfile(c, 36);
    if (!v) return { shapes: [], note: "No volume in these candles" };
    const sorted = [...v.rows].sort((a, b) => b.vol - a.vol);
    let acc = 0;
    const core = new Set();
    for (const r of sorted) {
      if (acc >= v.total * 0.7) break;
      acc += r.vol;
      core.add(r);
    }
    const rows = [...core];
    return {
      shapes: [
        { k: "profile", rows: v.rows.map((r) => ({ lo: r.from, hi: r.to, v: r.vol, buy: r.buy, core: core.has(r) })), max: sorted[0].vol },
        { k: "hl", t0: c[0].time, p: v.poc, color: Y, width: 1.6, label: "Busiest price" },
        { k: "hl", t0: c[0].time, p: Math.max(...rows.map((r) => r.to)), color: B, dash: "dash", label: "70% traded below" },
        { k: "hl", t0: c[0].time, p: Math.min(...rows.map((r) => r.from)), color: B, dash: "dash", label: "70% traded above" },
      ],
      note: `Busiest price ${f(v.poc)}`,
    };
  }
  if (id === "fib") {
    const seen = o.view?.from > 0 ? c.filter((b) => b.time >= o.view.from && b.time <= o.view.to) : c.slice(-160);
    const l = seen.length > 5 ? seen : c;
    const hi = l.reduce((m, b) => (b.high > m.high ? b : m), l[0]);
    const lo = l.reduce((m, b) => (b.low < m.low ? b : m), l[0]);
    if (!(hi.high > lo.low)) return none;
    const up = hi.time > lo.time;
    const at = (k) => (up ? hi.high - (hi.high - lo.low) * k : lo.low + (hi.high - lo.low) * k);
    const t0 = Math.min(hi.time, lo.time);
    return {
      shapes: [
        { k: "seg", a: up ? { t: lo.time, p: lo.low } : { t: hi.time, p: hi.high }, b: up ? { t: hi.time, p: hi.high } : { t: lo.time, p: lo.low }, color: "#9ca3af", width: 1, dash: "dot" },
        ...[0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].map((k) => ({ k: "hl", t0, p: at(k), color: k === 0.618 || k === 0.5 ? Y : "#9ca3af", width: k === 0.618 ? 1.6 : 1, dash: "dash", label: `${(k * 100).toFixed(k * 1000 % 10 ? 1 : 0)}%` })),
      ],
      note: `Of the ${up ? "rise" : "fall"} from ${f(up ? lo.low : hi.high)} to ${f(up ? hi.high : lo.low)}`,
    };
  }
  if (id === "vwap") {
    const i = o.anchor > 0 ? Math.max(0, c.findIndex((b) => b.time >= o.anchor)) : 0;
    const v = E.vwapFrom(c, i);
    if (v.length < 2) return { shapes: [], note: "No volume since that candle" };
    const now = v.at(-1);
    return {
      shapes: [
        { k: "band", pts: v.map((x) => ({ t: x.t, lo: x.lo, hi: x.hi })), color: P, fill: 0.08 },
        { k: "poly", pts: v.map((x) => ({ t: x.t, p: x.v })), color: P, width: 2, label: "Average paid" },
        { k: "tag", t: c[i].time, p: c[i].low, above: false, text: "From here", color: P },
      ],
      note: `Average paid ${f(now.v)}; the price is ${pct((last.close / now.v - 1) * 100)} from it`,
    };
  }
  if (id === "ahead") {
    const a = E.rangeAhead(c);
    if (!a) return { shapes: [], note: "Needs at least 150 real candles" };
    const start = { t: last.time, lo: last.close, hi: last.close };
    const at = (h) => last.time + h * step;
    const w = a.rows.at(-1);
    return {
      ahead: w.h,
      shapes: [
        { k: "band", pts: [start, ...a.rows.map((r) => ({ t: at(r.h), lo: r.q[0], hi: r.q[3] }))], color: B, fill: 0.12 },
        { k: "band", pts: [start, ...a.rows.map((r) => ({ t: at(r.h), lo: r.q[1], hi: r.q[2] }))], color: B, fill: 0.16 },
        { k: "tag", t: at(w.h), p: w.q[3], above: true, text: f(w.q[3]), color: B },
        { k: "tag", t: at(w.h), p: w.q[0], above: false, text: f(w.q[0]), color: B },
      ],
      note: `In 8 of 10 past cases, ${w.h} candles later price was between ${f(w.q[0])} and ${f(w.q[3])}`,
    };
  }
  if (id === "alike") {
    const len = o.alike?.len || 40;
    const l = E.lookAlikes(c, len, o.alike?.ahead || Math.round(len / 2));
    if (!l?.list.length) return { shapes: [], note: l ? "Nothing on this chart looks like now" : `Needs at least ${len * 3 + len / 2} candles` };
    const go = (path) => path.map((v, k) => ({ t: last.time + k * step, p: last.close * (1 + v / 100) }));
    return {
      ahead: l.ahead,
      shapes: [
        ...l.list.map((x, k) => ({ k: "span", t0: x.t0, t1: x.t1, color: Y, fill: 0.09, topLabel: `${k + 1} · ${Math.round(x.r * 100)}% alike` })),
        { k: "span", t0: c[n - len].time, t1: last.time, color: B, fill: 0.09, topLabel: "Now" },
        ...l.list.map((x) => ({ k: "poly", pts: go(x.path), color: "#9ca3af", width: 1, opacity: 0.55 })),
        { k: "poly", pts: go(l.path), color: Y, width: 2.2, label: "Middle of the look-alikes" },
      ],
      note: `After ${l.list.length} look-alikes: up ${l.list.filter((x) => x.end > 0).length} of ${l.list.length} times, middle ${pct(l.mid)}`,
    };
  }
  return none;
}

/** Automatic drawings as the visitor's own, to keep and edit. */
export function toDrawings(shapes, lastTime, step) {
  const end = lastTime + 6 * step;
  const out = [];
  for (const s of shapes) {
    const look = { color: s.color, ...(s.width ? { width: Math.max(1, Math.round(s.width)) + 0.2 } : {}), ...(s.dash ? { dash: s.dash } : {}) };
    if (s.k === "seg") out.push({ type: s.ext ? "ray" : "trend", pts: [s.a, s.b], ...look, ...(s.label ? { text: s.label } : {}) });
    else if (s.k === "hl") out.push({ type: "hline", pts: [{ t: s.t0, p: s.p }], ...look, ...(s.label ? { text: s.label } : {}) });
    else if (s.k === "zone") out.push({ type: "rect", pts: [{ t: s.t0, p: s.hi }, { t: s.t1 || end, p: s.lo }], color: s.color, width: 1.2, fill: 0.12, ...(s.label || s.topLabel ? { text: (s.label || s.topLabel).split(" · ")[0] } : {}) });
    else if (s.k === "poly" && s.pts.length > 1) out.push({ type: "brush", pts: s.pts.length > 120 ? s.pts.filter((_, i) => i % Math.ceil(s.pts.length / 120) === 0 || i === s.pts.length - 1) : s.pts, ...look });
    else if (s.k === "tag") out.push({ type: "text", pts: [{ t: s.t, p: s.p }], text: s.text, color: s.color, size: 11 });
  }
  return out;
}
