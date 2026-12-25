// Candle patterns, the pattern of hours and weekdays, and "what matters right now" in plain sentences, all from the
// chart's own real candles. Pure: no React.
import { keyLevels, rsi } from "../analyzerMath";
import * as E from "./engine";

/* ---------- candle patterns ---------- */
export const PATTERNS = {
  bullEngulf: { name: "Bullish engulfing", short: "Engulf", bias: 1, what: "A green candle that covers the red one before it" },
  bearEngulf: { name: "Bearish engulfing", short: "Engulf", bias: -1, what: "A red candle that covers the green one before it" },
  hammer: { name: "Hammer", short: "Hammer", bias: 1, what: "Fell far, then closed back near the top, after a fall" },
  star: { name: "Shooting star", short: "Star", bias: -1, what: "Rose far, then closed back near the bottom, after a rise" },
  soldiers: { name: "3 green in a row", short: "3 up", bias: 1, what: "Three candles in a row, each closing higher" },
  crows: { name: "3 red in a row", short: "3 down", bias: -1, what: "Three candles in a row, each closing lower" },
  doji: { name: "Doji", short: "Doji", bias: 0, what: "Closed where it opened: nobody won" },
};
export const AHEAD = 5;
export function scanPatterns(c) {
  const hits = [];
  for (let i = 2; i < c.length; i++) {
    const b = c[i], p = c[i - 1], q = c[i - 2];
    const range = b.high - b.low;
    if (!(range > 0)) continue;
    const body = Math.abs(b.close - b.open);
    const upW = b.high - Math.max(b.open, b.close), loW = Math.min(b.open, b.close) - b.low;
    const green = b.close > b.open, pGreen = p.close > p.open, qGreen = q.close > q.open;
    const pBody = Math.abs(p.close - p.open);
    const found = [];
    if (green && !pGreen && pBody > 0 && b.close >= p.open && b.open <= p.close && body > pBody) found.push("bullEngulf");
    else if (!green && pGreen && pBody > 0 && b.open >= p.close && b.close <= p.open && body > pBody) found.push("bearEngulf");
    if (body <= range * 0.08) found.push("doji");
    else if (loW >= body * 2 && upW <= range * 0.15 && p.close < q.close) found.push("hammer");
    else if (upW >= body * 2 && loW <= range * 0.15 && p.close > q.close) found.push("star");
    if (green && pGreen && qGreen && b.close > p.close && p.close > q.close && !(c[i - 3] && c[i - 3].close > c[i - 3].open)) found.push("soldiers");
    if (!green && !pGreen && !qGreen && b.close < p.close && p.close < q.close && !(c[i - 3] && c[i - 3].close < c[i - 3].open)) found.push("crows");
    for (const k of found) {
      const after = c[i + AHEAD];
      hits.push({ k, i, time: b.time, price: b.close, ret: after ? (after.close / b.close - 1) * 100 : null });
    }
  }
  const stats = Object.keys(PATTERNS).map((k) => {
    const done = hits.filter((h) => h.k === k && h.ret != null);
    const bias = PATTERNS[k].bias;
    const won = done.filter((h) => (bias > 0 ? h.ret > 0 : h.ret < 0)).length;
    return { k, seen: hits.filter((h) => h.k === k).length, n: done.length, won: bias ? won : null, rate: done.length && bias ? (won / done.length) * 100 : null, mid: E.mid(done.map((h) => h.ret)), size: E.mid(done.map((h) => Math.abs(h.ret))) };
  });
  return { hits, stats };
}

/* ---------- hours and weekdays (the visitor's own clock) ---------- */
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function seasonality(c, by) {
  const n = by === "hour" ? 24 : 7;
  const B = Array.from({ length: n }, () => []);
  for (const b of c) {
    if (!(b.open > 0)) continue;
    const d = new Date(b.time * 1000);
    B[by === "hour" ? d.getHours() : by === "day" ? d.getUTCDay() : d.getDay()].push((b.close / b.open - 1) * 100);
  }
  return B.map((l, k) => ({ k, label: by === "hour" ? String(k).padStart(2, "0") : WEEKDAYS[k], n: l.length, avg: l.length ? l.reduce((s, v) => s + v, 0) / l.length : null, up: l.length ? (l.filter((v) => v > 0).length / l.length) * 100 : null }));
}

/* ---------- what matters right now ---------- */
const near = (v) => `${Math.abs(v) < 0.05 ? "right at the price" : `${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}% ${v > 0 ? "above" : "below"}`}`;
/** Plain sentences about the chart's last candles; `layer` = what to draw to see it. */
export function nowFacts(c, { step, price, when }) {
  const n = c.length;
  if (n < 40) return [];
  const last = c[n - 1].close;
  const dist = (p) => (p / last - 1) * 100;
  const out = [];
  const st = E.structure(c);
  if (st?.last) {
    const e = st.last;
    out.push({ up: st.trend, layer: "structure", text: `The trend is ${st.trend > 0 ? "up" : "down"}: the last break went ${e.dir > 0 ? "above" : "below"} ${price(e.p)} (${when(e.t)})${e.turn ? ", and it turned the trend" : ""}.` });
  }
  const close = c.map((b) => b.close);
  const r = rsi(close).at(-1);
  if (r != null) out.push({ up: r >= 55 ? 1 : r <= 45 ? -1 : 0, ind: "rsi", text: `RSI is ${Math.round(r)}: ${r >= 70 ? "buyers have pushed hard, the move is stretched" : r <= 30 ? "sellers have pushed hard, the fall is stretched" : r >= 55 ? "buyers are the stronger side" : r <= 45 ? "sellers are the stronger side" : "neither side is ahead"}.` });
  const avg = n >= 200 ? ["200-candle average", E.series(c, { k: "sma", n: 200 }).at(-1), "sma200"] : ["50-candle average", E.series(c, { k: "sma", n: 50 }).at(-1), "sma50"];
  if (avg[1] > 0) {
    const d = -dist(avg[1]);
    out.push({ up: last >= avg[1] ? 1 : -1, ind: avg[2], text: Math.abs(d) < 0.05 ? `Price is right at its ${avg[0]} (${price(avg[1])}).` : `Price is ${Math.abs((last / avg[1] - 1) * 100).toFixed(1)}% ${last >= avg[1] ? "above" : "below"} its ${avg[0]} (${price(avg[1])}).` });
  }
  const lv = keyLevels(c);
  const s1 = lv.support[0];
  const r1 = lv.resistance[0];
  if (s1 || r1) out.push({ up: 0, layer: "levels", text: [s1 && `Nearest support ${price(s1.price)}, ${near(dist(s1.price))}${s1.touches > 1 ? ` (turned there ${s1.touches} times)` : ""}`, r1 && `${s1 ? "nearest" : "Nearest"} resistance ${price(r1.price)}, ${near(dist(r1.price))}${r1.touches > 1 ? ` (${r1.touches} times)` : ""}`].filter(Boolean).join("; ") + "." });
  const line = E.trendLines(c).find((l) => l.broke < 0);
  if (line) out.push({ up: line.up ? 1 : -1, layer: "trend", text: `A ${line.up ? "support" : "resistance"} line with ${line.touches} touches is at ${price(line.now)} now, ${near(dist(line.now))}.` });
  const sh = E.shapes(c)?.list.filter((s) => n - 1 - (s.broke?.i ?? s.end) <= 60).at(-1);
  if (sh) out.push({ up: sh.broke ? sh.broke.dir : 0, layer: "shape", text: `Latest pattern: ${E.SHAPES[sh.k].name.toLowerCase()}, ${{ forming: "still forming", open: `broke ${sh.broke?.dir > 0 ? "up" : "down"} and is still running`, worked: "it reached its target", failed: "it failed", neither: "it went nowhere" }[sh.state]}.` });
  const dv = E.divergences(c)?.list.filter((d) => n - 1 - d.b.i <= 25).at(-1);
  if (dv) out.push({ up: dv.kind === "up" ? 1 : -1, layer: "diverge", text: dv.kind === "up" ? `Price made a lower low but RSI didn't (${when(dv.b.t)}): selling is getting tired.` : `Price made a higher high but RSI didn't (${when(dv.b.t)}): buying is getting tired.` });
  const a = E.atrAll(c);
  const rel = a.map((v, i) => v / close[i]).slice(14);
  const rank = Math.round((rel.filter((v) => v <= rel.at(-1)).length / rel.length) * 100);
  out.push({ up: 0, tool: "volat", text: `A usual candle now moves ${((a[n - 1] / last) * 100).toFixed(2)}%: ${rank >= 85 ? `wilder than ${rank}% of the time on this chart` : rank <= 15 ? `calmer than ${100 - rank}% of the time on this chart` : "about normal for this chart"}.` });
  const v = c.map((b) => b.volume || 0);
  const vAll = v.slice(-120, -10).reduce((x, y) => x + y, 0) / Math.max(1, Math.min(110, n - 10));
  const vNow = v.slice(-10).reduce((x, y) => x + y, 0) / 10;
  if (vAll > 0 && (vNow / vAll >= 1.5 || vNow / vAll <= 0.6)) out.push({ up: 0, ind: "vol", text: `The last 10 candles traded ${(vNow / vAll).toFixed(1)}× the usual volume.` });
  return out;
}
