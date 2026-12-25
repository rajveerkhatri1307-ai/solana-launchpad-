// Chart Lab's older measurements, all from the chart's real candles: classic indicator signals and what followed them,
// how wild the coin is against its own past, where it traded most, longer candles joined from the chart's own, and how
// two coins moved together. Pure: no React, no window.
import { atr, bollinger, ema, macd, rsi, volumeProfile } from "../analyzerMath";
import { mid } from "./engine";

/* ---------- signals ---------- */
export const SIGNALS = {
  rsiUp: { name: "RSI back above 30", bias: 1, short: "RSI" },
  rsiDown: { name: "RSI back below 70", bias: -1, short: "RSI" },
  macdUp: { name: "MACD crosses up", bias: 1, short: "MACD" },
  macdDown: { name: "MACD crosses down", bias: -1, short: "MACD" },
  emaUp: { name: "EMA 9 crosses above 21", bias: 1, short: "EMA" },
  emaDown: { name: "EMA 9 crosses below 21", bias: -1, short: "EMA" },
  brkUp: { name: "Close above the 20-candle high", bias: 1, short: "BREAK" },
  brkDown: { name: "Close below the 20-candle low", bias: -1, short: "BREAK" },
  volUp: { name: "3× volume on a green candle", bias: 1, short: "VOL" },
  volDown: { name: "3× volume on a red candle", bias: -1, short: "VOL" },
};
export function signalScan(c) {
  if (c.length < 40) return null;
  const closes = c.map((b) => b.close);
  const r = rsi(closes);
  const md = macd(closes);
  const e9 = ema(closes, 9);
  const e21 = ema(closes, 21);
  const hits = [];
  const crossUp = (a, b, i) => a[i] != null && b[i] != null && a[i - 1] != null && b[i - 1] != null && a[i] > b[i] && a[i - 1] <= b[i - 1];
  for (let i = 21; i < c.length; i++) {
    const found = [];
    if (r[i] != null && r[i - 1] != null) {
      if (r[i] > 30 && r[i - 1] <= 30) found.push("rsiUp");
      if (r[i] < 70 && r[i - 1] >= 70) found.push("rsiDown");
    }
    if (crossUp(md.line, md.signal, i)) found.push("macdUp");
    if (crossUp(md.signal, md.line, i)) found.push("macdDown");
    if (crossUp(e9, e21, i)) found.push("emaUp");
    if (crossUp(e21, e9, i)) found.push("emaDown");
    let hi = -Infinity;
    let lo = Infinity;
    let vs = 0;
    let vn = 0;
    for (let k = i - 20; k < i; k++) {
      hi = Math.max(hi, c[k].high);
      lo = Math.min(lo, c[k].low);
      if (c[k].volume > 0) (vs += c[k].volume), vn++;
    }
    if (c[i].close > hi && c[i - 1].close <= hi) found.push("brkUp");
    if (c[i].close < lo && c[i - 1].close >= lo) found.push("brkDown");
    if (vn >= 15 && c[i].volume > 3 * (vs / vn)) found.push(c[i].close >= c[i].open ? "volUp" : "volDown");
    const after = (k) => (c[i + k] ? (c[i + k].close / c[i].close - 1) * 100 : null);
    for (const k of found) hits.push({ k, i, time: c[i].time, r5: after(5), r10: after(10) });
  }
  const stats = Object.keys(SIGNALS).map((k) => {
    const all = hits.filter((h) => h.k === k);
    const d5 = all.map((h) => h.r5).filter((v) => v != null);
    const won = d5.filter((v) => (SIGNALS[k].bias > 0 ? v > 0 : v < 0)).length;
    return { k, seen: all.length, n: d5.length, won, rate: d5.length ? (won / d5.length) * 100 : 0, med5: mid(d5), ago: all.length ? c.length - 1 - all.at(-1).i : null };
  });
  return { hits, stats };
}

/* ---------- how wild ---------- */
const rankOf = (arr, v) => {
  const a = arr.filter((x) => x != null && Number.isFinite(x));
  return a.length ? Math.round((a.filter((x) => x <= v).length / a.length) * 100) : null;
};
const spread = (x) => {
  if (x.length < 2) return null;
  const m = x.reduce((t, v) => t + v, 0) / x.length;
  return Math.sqrt(x.reduce((t, v) => t + (v - m) ** 2, 0) / (x.length - 1));
};
export function volatilityStats(c) {
  if (c.length < 30) return null;
  const closes = c.map((b) => b.close);
  const a = atr(c);
  const atrPct = a.map((v, i) => (v != null && closes[i] ? (v / closes[i]) * 100 : null));
  const bb = bollinger(closes);
  const bw = bb.mid.map((m, i) => (m && bb.upper[i] != null ? ((bb.upper[i] - bb.lower[i]) / m) * 100 : null));
  const moves = c.slice(1).map((b, i) => (closes[i] ? (b.close / closes[i] - 1) * 100 : null)).filter((v) => v != null);
  let peak = closes[0];
  let dd = 0;
  let up = 0;
  let down = 0;
  let streakUp = 0;
  let streakDown = 0;
  for (let i = 0; i < closes.length; i++) {
    peak = Math.max(peak, closes[i]);
    dd = Math.max(dd, (1 - closes[i] / peak) * 100);
    if (!i) continue;
    if (closes[i] > closes[i - 1]) (up++, (down = 0));
    else if (closes[i] < closes[i - 1]) (down++, (up = 0));
    streakUp = Math.max(streakUp, up);
    streakDown = Math.max(streakDown, down);
  }
  const now = atrPct.at(-1);
  const band = bw.at(-1);
  return {
    last: closes.at(-1),
    atrAbs: a.at(-1),
    atrPct: now,
    atrRank: now != null ? rankOf(atrPct, now) : null,
    bw: band,
    bwRank: band != null ? rankOf(bw, band) : null,
    range: mid(c.map((b) => (b.open > 0 ? ((b.high - b.low) / b.open) * 100 : null)).filter((v) => v != null)),
    sd20: spread(moves.slice(-20)),
    sdAll: spread(moves),
    bigUp: moves.length ? Math.max(...moves) : null,
    bigDown: moves.length ? Math.min(...moves) : null,
    maxDd: dd,
    streakUp,
    streakDown,
  };
}

/* ---------- where it traded most ---------- */
export function volumeSummary(c) {
  if (c.length < 10) return null;
  const vp = volumeProfile(c, 24);
  if (!vp || !(vp.total > 0)) return null;
  const core = new Set();
  let sum = 0;
  for (const r of [...vp.rows].sort((a, b) => b.vol - a.vol)) {
    if (sum >= vp.total * 0.7) break;
    sum += r.vol;
    core.add(r);
  }
  const rows = vp.rows.filter((r) => core.has(r));
  return { vp, core, hi: Math.max(...rows.map((r) => r.to)), lo: Math.min(...rows.map((r) => r.from)) };
}

/* ---------- longer candles, joined from the chart's own ---------- */
export function joinCandles(c, sec) {
  const out = [];
  for (const b of c) {
    const t = Math.floor(b.time / sec) * sec;
    const l = out[out.length - 1];
    if (l && l.time === t) {
      l.high = Math.max(l.high, b.high);
      l.low = Math.min(l.low, b.low);
      l.close = b.close;
      l.volume += b.volume || 0;
    } else out.push({ time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 });
  }
  return out;
}

/* ---------- two coins together ---------- */
/** pairs = [[time, coin's close, other's close]]: moves since the first, how closely they moved, and how hard. */
export function together(pairs) {
  if (pairs.length < 10) return null;
  const a = [];
  const b = [];
  for (let i = 1; i < pairs.length; i++) (a.push(pairs[i][1] / pairs[i - 1][1] - 1), b.push(pairs[i][2] / pairs[i - 1][2] - 1));
  const ma = a.reduce((s, v) => s + v, 0) / a.length;
  const mb = b.reduce((s, v) => s + v, 0) / b.length;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  let same = 0;
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
    if (Math.sign(a[i]) === Math.sign(b[i])) same++;
  }
  const move = (k) => (pairs.at(-1)[k] / pairs[0][k] - 1) * 100;
  return { n: pairs.length, coin: move(1), other: move(2), corr: aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : null, beta: bb > 0 ? ab / bb : null, same: (same / a.length) * 100 };
}
