// Turns the chart editor's actions (actions.js) into drawings, describes the chart to the AI in a few lines, and says in
// plain words what was done. Pure: no React, no window.
import { atrAll, series } from "./engine";
import { COLORS, DRAW, INDICATORS, LAYERS, TYPES, namedPrice, pointOf, priceOf, ruleText, strategyText } from "./actions";

const colorName = (hex) => Object.keys(COLORS).find((k) => COLORS[k] === hex) || hex;

/** A clean "draw" action as a drawing (without its id), or null when its place isn't on this chart. */
export function toDrawing(a, ctx) {
  const { c, step } = ctx;
  const last = c.at(-1);
  const look = { color: a.color || { hline: "#facc15", long: "#0ecb81", short: "#f6465d" }[a.k] || "#38bdf8" };
  for (const k of ["width", "dash", "text"]) if (a[k]) look[k] = a[k];
  if (a.k === "hline") {
    const p = priceOf(a.p, ctx);
    return p ? { type: "hline", pts: [{ t: last.time, p }], ...look } : null;
  }
  const A = pointOf(a.a, ctx);
  if (!A) return null;
  if (a.k === "vline") return { type: "vline", pts: [A], ...look };
  if (a.k === "text") return { type: "text", pts: [A], ...look, size: 13 };
  if (a.k === "long" || a.k === "short") {
    const up = a.k === "long" ? 1 : -1;
    const entry = (a.entry && priceOf(a.entry, ctx)) || A.p;
    const at = (spec, dir) => (!spec ? null : spec.of === "entry" ? entry * (1 + (dir * spec.pct) / 100) : priceOf(spec, ctx));
    const atr = atrAll(c).at(-1);
    let stop = at(a.stop, -up);
    let take = at(a.take, up);
    // what wasn't said: the stop two usual candles away, the target twice as far as the stop
    if (!(stop > 0) || (stop - entry) * up >= 0) stop = Math.max(entry * 0.02, entry - up * 2 * atr);
    if (!(take > 0) || (take - entry) * up <= 0) take = Math.max(entry * 0.02, entry + 2 * (entry - stop));
    const end = Math.max(A.t, last.time) + 24 * step;
    return { type: a.k, pts: [{ t: A.t, p: entry }, { t: end, p: take }, { t: end, p: stop }], color: look.color };
  }
  const B = pointOf(a.b, ctx);
  if (!B || (A.t === B.t && A.p === B.p)) return null;
  if (a.k === "channel") {
    // the parallel through the candle that stands farthest from the line
    const k = (B.p - A.p) / (B.t - A.t || 1);
    let off = 0;
    for (const b of c)
      if (b.time >= Math.min(A.t, B.t) && b.time <= Math.max(A.t, B.t)) {
        const l = A.p + k * (b.time - A.t);
        for (const v of [b.high - l, b.low - l]) if (Math.abs(v) > Math.abs(off)) off = v;
      }
    return { type: "channel", pts: [A, B, { t: A.t, p: A.p + (off || A.p * 0.03) }], ...look };
  }
  return { type: a.k, pts: [A, B], ...look, ...(a.extend ? { extend: true } : {}) };
}

const picks = (list, which) => {
  if (which === "all") return list.map((_, i) => i);
  if (which === "last") return list.length ? [list.length - 1] : [];
  if (which[0] === "#") return list[Number(which.slice(1)) - 1] ? [Number(which.slice(1)) - 1] : [];
  return list.map((d, i) => (d.type === which ? i : -1)).filter((i) => i >= 0);
};
/** The visitor's drawings after an "edit" or "erase", and how many it touched. */
export function editDrawings(list, a, ctx) {
  const hit = new Set(picks(list, a.which));
  if (!hit.size) return { list, n: 0 };
  if (a.do === "erase") return { list: list.filter((_, i) => !hit.has(i)), n: hit.size };
  const out = list.map((d, i) => {
    if (!hit.has(i)) return d;
    const x = { ...d };
    for (const k of ["color", "width", "dash", "text", "extend", "hidden", "locked"]) if (a[k] !== undefined) x[k] = a[k];
    if (a.p && d.type === "hline") {
      const p = priceOf(a.p, ctx);
      if (p) x.pts = [{ ...d.pts[0], p }];
    }
    if (a.movePct) x.pts = x.pts.map((q) => ({ ...q, p: q.p * (1 + a.movePct / 100) }));
    return x;
  });
  return { list: out, n: hit.size };
}

/** Prices the AI may use as bare numbers: what the visitor wrote, and the figures it was given. */
export function realPrices({ c, refs, step, drawings, said }) {
  const set = [...said];
  for (const r of Object.values(refs)) set.push(r.p);
  for (const k of ["last", "ema9", "ema21", "ema50", "sma20", "sma50", "sma200", "bbU", "bbL", "vwap", "poc", "dayOpen", "dayHigh", "dayLow", "weekOpen", "weekHigh", "weekLow", "monthOpen"]) {
    const p = namedPrice(k, c, step);
    if (p) set.push(p);
  }
  for (const d of drawings) for (const q of d.pts) set.push(q.p);
  // a round number (two digits, like 50,000 or 0.05) is nobody's invention
  return (n) => set.some((p) => Math.abs(p / n - 1) < 0.0006) || Number(n.toPrecision(2)) === n;
}

/** The chart in a few lines, for the AI. Every figure in it is the chart's own. */
export function brief({ coin, c, step, tf, refs, view, look, layers, tool, drawings, facts, lines, price, when }) {
  const seen = view?.from ? `${when(view.from)} to ${when(view.to)}` : "the newest candles";
  const ref = (re) => Object.entries(refs).filter(([k]) => re.test(k)).map(([k, r]) => `${k} ${price(r.p)} (${when(r.t)})`).join(", ");
  const turned = (re) => Object.entries(refs).filter(([k]) => re.test(k)).map(([k, r]) => `${k} ${price(r.p)}${r.touches > 1 ? ` (turned there ${r.touches} times)` : ""}`).join(", ") || "none";
  const own = (k, name) => {
    const p = namedPrice(k, c, step);
    return p ? `${name} ${price(p)}` : null;
  };
  const rsi = series(c, { k: "rsi", n: 14 }).at(-1);
  const last = c.at(-1);
  return [
    `COIN: ${coin}. CANDLES: ${c.length} of ${tf}, ${when(c[0].time)} to ${when(last.time)}. ON SCREEN: ${seen}. PRICE NOW: ${price(last.close)}`,
    `SWING HIGHS, newest first: ${ref(/^H\d/)}`,
    `SWING LOWS, newest first: ${ref(/^L\d/)}`,
    `HIGHEST ON SCREEN ${ref(/^HI$/)}. LOWEST ON SCREEN ${ref(/^LO$/)}`,
    `SUPPORT, nearest first: ${turned(/^S\d/)}. RESISTANCE, nearest first: ${turned(/^R\d/)}`,
    `FIGURES: ${[own("ema9", "ema9"), own("ema21", "ema21"), own("ema50", "ema50"), own("sma200", "sma200"), own("bbU", "bbU"), own("bbL", "bbL"), own("poc", "poc (busiest price)"), own("dayOpen", "dayOpen"), own("dayHigh", "dayHigh (yesterday)"), own("dayLow", "dayLow (yesterday)"), own("weekHigh", "weekHigh (last week)"), own("weekLow", "weekLow (last week)"), rsi != null ? `RSI ${rsi.toFixed(0)}` : null].filter(Boolean).join(", ")}`,
    `CHART LOOK: ${TYPES[look.style] || look.style}, scale ${["auto", "log", "percent"][look.scale] || "auto"}; indicators on: ${Object.entries({ ...look.on, ...look.panes }).filter(([k, v]) => v && INDICATORS[k]).map(([k]) => k).join(", ") || "none"}; automatic drawings on: ${layers.join(", ") || "none"}; open tool: ${tool}`,
    `VISITOR'S DRAWINGS: ${drawings.slice(-24).map((d, i) => `#${Math.max(0, drawings.length - 24) + i + 1} ${DRAW[d.type] || d.type}${d.text ? ` "${d.text}"` : ""} ${d.pts.slice(0, 3).map((q) => price(q.p)).join(" → ")} ${colorName(d.color)}`).join("; ") || "none"}`,
    lines?.length ? `WHAT HAPPENED: ${lines.join(" ")}` : "",
    facts?.length ? `RIGHT NOW: ${facts.join(" ")}` : "",
  ].filter(Boolean).join("\n");
}

const names = (l, set) => l.map((k) => set[k]).join(", ").replace(/, ([^,]*)$/, " and $1");
const placeText = (p, f) => (typeof p === "number" ? f(p) : p ? `${{ last: "the price", poc: "the busiest price", dayHigh: "yesterday's high", dayLow: "yesterday's low", HI: "the highest point", LO: "the lowest point", NOW: "the price" }[p.of] || p.of}${p.pct ? ` ${p.pct > 0 ? "+" : ""}${p.pct}%` : ""}` : "");
/** What an action did, in a few words. */
export function sayAction(a, f = String) {
  switch (a.do) {
    case "coin": return `opened ${a.name || a.q}`;
    case "tf": return `${a.v} candles`;
    case "type": return TYPES[a.v];
    case "scale": return `${{ auto: "normal", log: "log", percent: "percent" }[a.v]} scale`;
    case "ind": return [a.on.length && `${names(a.on, INDICATORS)} on`, a.off.length && `${a.off.length > 5 ? "indicators" : names(a.off, INDICATORS)} off`].filter(Boolean).join(", ");
    case "layer": return [a.on.length && `${names(a.on, LAYERS)} on`, a.off.length && `${a.off.length > 5 ? "automatic drawings" : names(a.off, LAYERS)} off`].filter(Boolean).join(", ");
    case "zoom": return a.v ? { in: "zoomed in", out: "zoomed out", all: "whole chart", now: "newest candles" }[a.v] : "zoomed";
    case "draw": return `${colorName(a.color) && a.color ? `${colorName(a.color)} ` : ""}${DRAW[a.k]}${a.k === "hline" ? ` at ${placeText(a.p, f)}` : a.text ? ` "${a.text}"` : ""}`;
    case "mark": return `marked ${a.n != null ? `${a.n} candles` : "every candle"} where ${a.if.map((r) => ruleText(r, f)).join(" and ")}`;
    case "edit": return `changed ${a.n ?? 1} drawing${a.n === 1 ? "" : "s"}`;
    case "erase": return a.which === "layers" ? "automatic drawings cleared" : `removed ${a.n ?? 1} drawing${a.n === 1 ? "" : "s"}`;
    case "vwap": return "average price paid since that candle";
    case "test": return `testing: ${strategyText(a.s, f)}`;
    case "tool": return "opened the tool";
    case "compare": return `comparing with ${a.q}`;
    case "alert": return `alert at ${placeText(a.p, f)}`;
    case "replay": return `replay from ${a.n} candles back`;
    case "undo": return "undone";
    case "markup": return "marked up the chart";
    case "picture": return "saved the picture";
    case "csv": return "saved the candles";
    case "full": return "full screen";
    default: return "";
  }
}
