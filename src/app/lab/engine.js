// Chart Lab's eyes: finds lines, shapes, zones and look-alikes on a chart, and counts what this coin really did after
// each of them. Everything is computed from the chart's own real candles ({ time (s), open, high, low, close, volume },
// oldest first). No React and no window, so it runs in Node tests too.
//
// Two rules keep the counts honest: a result is measured only from the candle on which the thing could be known (a swing
// high exists once later candles confirmed it), and "worked" always means "went that far its way before going the same
// distance the other way", so a coin toss would score about half.
import { ema, macd, rsi } from "../analyzerMath";

const DAY = 86400;
const pc = (now, was) => (was > 0 ? (now / was - 1) * 100 : 0);
export const mid = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** The value below which a share q of the sorted numbers lies. */
export const at = (sorted, q) => {
  if (!sorted.length) return null;
  const x = q * (sorted.length - 1);
  const i = Math.floor(x);
  return i + 1 < sorted.length ? sorted[i] + (sorted[i + 1] - sorted[i]) * (x - i) : sorted[i];
};

/** Average true range at every candle (the first ones: the average so far). */
export function atrAll(c, period = 14) {
  const out = new Array(c.length);
  let a = 0;
  for (let i = 0; i < c.length; i++) {
    const t = i ? Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)) : c[i].high - c[i].low;
    a = i < period ? (a * i + t) / (i + 1) : (a * (period - 1) + t) / period;
    out[i] = a || c[i].close * 1e-4;
  }
  return out;
}

/** Swing highs and lows: candles higher (lower) than `w` candles on each side. Known `w` candles later. */
export function pivots(c, w = 3) {
  const out = [];
  for (let i = w; i < c.length - w; i++) {
    let h = true;
    let l = true;
    for (let k = 1; k <= w && (h || l); k++) {
      if (c[i - k].high > c[i].high || c[i + k].high >= c[i].high) h = false;
      if (c[i - k].low < c[i].low || c[i + k].low <= c[i].low) l = false;
    }
    if (h) out.push({ i, t: c[i].time, p: c[i].high, hi: true });
    if (l) out.push({ i, t: c[i].time, p: c[i].low, hi: false });
  }
  return out;
}

/** The chart's legs: turning points after which price came back at least `mult` typical candles. The last one is still open. */
export function zigzag(c, mult = 3, a = atrAll(c)) {
  const out = [];
  if (c.length < 5) return out;
  const point = (i, hi, open) => ({ i, t: c[i].time, p: hi ? c[i].high : c[i].low, hi, ...(open ? { open: true } : {}) });
  let up = null;
  let hi = 0;
  let lo = 0;
  for (let i = 1; i < c.length; i++) {
    const gap = mult * a[i];
    if (up === null) {
      if (c[i].high > c[hi].high) hi = i;
      if (c[i].low < c[lo].low) lo = i;
      if (i > lo && c[i].high - c[lo].low > gap) (out.push(point(lo, false)), (up = true), (hi = i));
      else if (i > hi && c[hi].high - c[i].low > gap) (out.push(point(hi, true)), (up = false), (lo = i));
    } else if (up) {
      if (c[i].high >= c[hi].high) hi = i;
      else if (c[hi].high - c[i].low > gap) (out.push(point(hi, true)), (up = false), (lo = i));
    } else if (c[i].low <= c[lo].low) lo = i;
    else if (c[i].high - c[lo].low > gap) (out.push(point(lo, false)), (up = true), (hi = i));
  }
  if (up !== null) out.push(point(up ? hi : lo, up, true));
  return out;
}

/** After candle i, did price go `d` the way of `dir` before going `d` against it? */
function race(c, i, dir, d, from = c[i].close, limit = 200) {
  for (let k = i + 1; k < c.length; k++) {
    if (dir > 0 ? c[k].low <= from - d : c[k].high >= from + d) return { state: "failed", i: k };
    if (dir > 0 ? c[k].high >= from + d : c[k].low <= from - d) return { state: "worked", i: k };
    if (k - i >= limit) return { state: "neither", i: k };
  }
  return { state: "open", i: c.length - 1 };
}
const score = (list) => {
  const won = list.filter((x) => x.state === "worked").length;
  const lost = list.filter((x) => x.state === "failed").length;
  return { n: won + lost, won, rate: won + lost ? (won / (won + lost)) * 100 : null };
};

/* ---------- trend lines and the channel ---------- */
/** Lines through at least three swing lows (support) or highs (resistance) that no close has cut. */
export function trendLines(c, { span = 420, want = 2 } = {}) {
  const n = c.length;
  if (n < 30) return [];
  const a = atrAll(c);
  const from = Math.max(0, n - span);
  const piv = pivots(c, 3).filter((p) => p.i >= from);
  const last = c[n - 1].close;
  const A = a[n - 1];
  const side = (pts, up) => {
    const found = [];
    for (let x = 0; x < pts.length - 1; x++) {
      for (let y = x + 1; y < pts.length; y++) {
        const p = pts[x];
        const q = pts[y];
        const len = q.i - p.i;
        if (len < 10) continue;
        const k = (q.p - p.p) / len;
        if (Math.abs(k) > 0.45 * a[q.i]) continue; // that steep it is one move, not a trend line
        const line = (i) => p.p + k * (i - p.i);
        const now = line(n - 1);
        if (!(now > 0) || Math.abs(now - last) > 12 * A) continue;
        let cut = false;
        let out = 0;
        let broke = -1;
        for (let i = p.i; i < n; i++) {
          const over = up ? line(i) - c[i].close : c[i].close - line(i);
          if (over > 0.25 * a[i]) {
            if (i <= q.i) {
              cut = true;
              break;
            }
            if (++out >= 2) {
              broke = i - 1;
              break;
            }
          } else out = 0;
        }
        if (cut || (broke >= 0 && n - 1 - broke > 12)) continue;
        const end = broke < 0 ? n - 1 : broke;
        let touches = 0;
        let lastTouch = p.i;
        for (const z of pts) if (z.i >= p.i && z.i <= end && Math.abs(z.p - line(z.i)) <= 0.3 * a[z.i]) (touches++, (lastTouch = z.i));
        if (touches < 3) continue;
        found.push({ up, i0: p.i, t0: p.t, p0: p.p, i1: q.i, t1: q.t, p1: q.p, k, now, touches, lastTouch, broke, score: touches * 2 + ((lastTouch - p.i) / span) * 5 + ((lastTouch - from) / (n - from)) * 2 - (broke >= 0 ? 1.5 : 0) });
      }
    }
    found.sort((x, y) => y.score - x.score);
    const keep = [];
    for (const l of found) {
      const v = (o, i) => o.p0 + o.k * (i - o.i0);
      if (keep.some((o) => Math.abs(v(o, n - 1) - v(l, n - 1)) < 0.9 * A && Math.abs(v(o, n - 40) - v(l, n - 40)) < 1.2 * A)) continue;
      keep.push(l);
      if (keep.length >= want) break;
    }
    return keep;
  };
  return [...side(piv.filter((p) => !p.hi), true), ...side(piv.filter((p) => p.hi), false)].map((l) => ({ ...l, slopePct: (l.k / last) * 100, away: pc(l.now, last) }));
}

/** The best trend line with a parallel on the other side that price also turned at. */
export function channel(c, lines = trendLines(c)) {
  const n = c.length;
  const a = atrAll(c);
  const piv = pivots(c, 3);
  let best = null;
  for (const l of lines) {
    if (l.broke >= 0) continue;
    const line = (i) => l.p0 + l.k * (i - l.i0);
    const other = piv.filter((p) => p.hi === l.up && p.i >= l.i0);
    for (const p of other) {
      const off = p.p - line(p.i);
      if (l.up ? off < 2 * a[p.i] : off > -2 * a[p.i]) continue;
      let touches = 0;
      for (const z of other) if (Math.abs(z.p - line(z.i) - off) <= 0.4 * a[z.i]) touches++;
      let out = 0;
      for (let i = l.i0; i < n; i++) if (l.up ? c[i].close > line(i) + off + 0.25 * a[i] : c[i].close < line(i) + off - 0.25 * a[i]) out++;
      const inside = 1 - out / (n - l.i0);
      if (touches < 2 || inside < 0.94) continue;
      const s = touches + l.touches + inside * 4;
      if (!best || s > best.s) best = { s, line: l, off, touches: touches + l.touches, inside: inside * 100 };
    }
  }
  if (!best) return null;
  const now = best.line.now;
  const lo = Math.min(now, now + best.off);
  const hi = Math.max(now, now + best.off);
  return { ...best, lo, hi, where: hi > lo ? ((c[n - 1].close - lo) / (hi - lo)) * 100 : 50, dir: best.line.slopePct > 0.02 ? "rising" : best.line.slopePct < -0.02 ? "falling" : "flat" };
}

/* ---------- market structure ---------- */
/** Higher highs, lower lows and the moments the trend broke or turned. */
export function structure(c, mult = 2.5) {
  if (c.length < 30) return null;
  const z = zigzag(c, mult);
  const labels = [];
  const lastOf = { true: null, false: null };
  for (const p of z) {
    const was = lastOf[p.hi];
    if (was) labels.push({ ...p, text: p.hi ? (p.p > was.p ? "HH" : "LH") : p.p < was.p ? "LL" : "HL" });
    lastOf[p.hi] = p;
  }
  // a close beyond the last finished swing: with the trend = the trend goes on, against it = the trend turned
  const events = [];
  let trend = 0;
  let k = 0;
  let hi = null;
  let lo = null;
  const done = z.filter((p) => !p.open);
  const a = atrAll(c);
  const known = done.map((p) => {
    // the candle on which the swing was confirmed
    for (let i = p.i + 1; i < c.length; i++) if (p.hi ? p.p - c[i].low > mult * a[i] : c[i].high - p.p > mult * a[i]) return i;
    return c.length;
  });
  for (let i = 0; i < c.length; i++) {
    while (k < done.length && known[k] <= i) {
      if (done[k].hi) hi = done[k];
      else lo = done[k];
      k++;
    }
    if (hi && c[i].close > hi.p) {
      events.push({ i, t: c[i].time, p: hi.p, from: hi.t, dir: 1, turn: trend === -1 });
      trend = 1;
      hi = null;
    } else if (lo && c[i].close < lo.p) {
      events.push({ i, t: c[i].time, p: lo.p, from: lo.t, dir: -1, turn: trend === 1 });
      trend = -1;
      lo = null;
    }
  }
  const d = events.map((e) => ({ ...e, ...race(c, e.i, e.dir, 3 * a[e.i]) }));
  return { trend, labels, events: d, last: d.at(-1) || null, goOn: score(d.filter((e) => !e.turn)), turns: score(d.filter((e) => e.turn)), hi: lastOf.true, lo: lastOf.false };
}

/* ---------- chart patterns ---------- */
export const SHAPES = {
  dtop: { name: "Double top", bias: -1 },
  dbot: { name: "Double bottom", bias: 1 },
  hs: { name: "Head and shoulders", bias: -1 },
  ihs: { name: "Upside-down head and shoulders", bias: 1 },
  asc: { name: "Ascending triangle", bias: 1 },
  desc: { name: "Descending triangle", bias: -1 },
  sym: { name: "Triangle", bias: 0 },
  rwedge: { name: "Rising wedge", bias: -1 },
  fwedge: { name: "Falling wedge", bias: 1 },
  box: { name: "Sideways box", bias: 0 },
  bflag: { name: "Bull flag", bias: 1 },
  sflag: { name: "Bear flag", bias: -1 },
};
/** Classic shapes made by the swings, and whether each one went its own height on after it broke. */
export function shapes(c) {
  if (c.length < 40) return null;
  const a = atrAll(c);
  const n = c.length;
  const out = [];
  const line = (p, q) => (i) => p.p + ((q.p - p.p) / (q.i - p.i || 1)) * (i - p.i);
  // the first close beyond a price (or line) after candle i
  const breaks = (i, upper, lower, until) => {
    for (let k = i + 1; k < Math.min(n, until); k++) {
      if (upper && c[k].close > upper(k) + 0.1 * a[k]) return { i: k, dir: 1 };
      if (lower && c[k].close < lower(k) - 0.1 * a[k]) return { i: k, dir: -1 };
    }
    return null;
  };
  const add = (k, pts, height, br, extra) => {
    const end = pts.at(-1).i;
    if (!(height > 0)) return;
    if (!br && n - 1 - end > Math.max(30, end - pts[0].i)) return; // never broke: nothing to judge
    const r = br ? race(c, br.i, br.dir, height) : { state: "forming" };
    out.push({ k, pts, height, start: pts[0].i, end, broke: br, target: br ? c[br.i].close + br.dir * height : null, state: r.state, doneAt: r.i ?? null, ...extra });
  };
  for (const mult of [2.2, 4]) {
    const z = zigzag(c, mult, a).filter((p) => !p.open);
    for (let x = 0; x < z.length; x++) {
      const p = z.slice(x, x + 5);
      // two tops or two bottoms at the same price
      if (p.length >= 3) {
        const [s1, m, s2] = p;
        const h = Math.abs((s1.p + s2.p) / 2 - m.p);
        const before = z[x - 1];
        if (Math.abs(s1.p - s2.p) <= Math.min(0.6 * a[s2.i], 0.18 * h) && h >= 3 * a[s2.i] && s2.i - s1.i >= 6 && before && Math.abs(s1.p - before.p) >= 0.8 * h) {
          const neck = () => m.p;
          const past = () => (s1.hi ? Math.max(s1.p, s2.p) : Math.min(s1.p, s2.p));
          const br = s1.hi ? breaks(s2.i, past, neck, s2.i + 3 * (s2.i - s1.i)) : breaks(s2.i, neck, past, s2.i + 3 * (s2.i - s1.i));
          const good = !br || br.dir === (s1.hi ? -1 : 1);
          if (good) add(s1.hi ? "dtop" : "dbot", [s1, m, s2], h, br, { neck: [{ t: s1.t, p: m.p }, { t: (br ? c[br.i] : c[Math.min(n - 1, s2.i + (s2.i - s1.i))]).time, p: m.p }] });
        }
      }
      if (p.length >= 5) {
        const [s1, l1, hd, l2, s2] = p;
        const sign = hd.hi ? 1 : -1;
        const over = Math.min(sign * (hd.p - s1.p), sign * (hd.p - s2.p));
        const nk = line(l1, l2);
        const h = Math.abs(hd.p - nk(hd.i));
        // the head stands out, the shoulders match, the neckline is nearly flat
        if (over >= 0.22 * h && h >= 3.5 * a[hd.i] && Math.abs(s1.p - s2.p) <= 0.3 * h && Math.abs(l1.p - l2.p) <= 0.3 * h) {
          const top = () => hd.p;
          const until = s2.i + 1.5 * (s2.i - s1.i);
          const br = hd.hi ? breaks(s2.i, top, nk, until) : breaks(s2.i, nk, top, until);
          if (!br || br.dir === -sign) add(hd.hi ? "hs" : "ihs", [s1, l1, hd, l2, s2], h, br, { neck: [{ t: l1.t, p: l1.p }, { t: (br ? c[br.i] : c[Math.min(n - 1, s2.i + 5)]).time, p: nk(br ? br.i : Math.min(n - 1, s2.i + 5)) }] });
        }
        // two lines closing in on each other, or running level
        const hs = p.filter((q) => q.hi);
        const ls = p.filter((q) => !q.hi);
        const H = line(hs[0], hs.at(-1));
        const L = line(ls[0], ls.at(-1));
        const i0 = p[0].i;
        const i1 = p[4].i;
        const A = a[i1];
        const w0 = H(i0) - L(i0);
        const w1 = H(i1) - L(i1);
        const dh = (H(i1) - H(i0)) / A;
        const dl = (L(i1) - L(i0)) / A;
        const midH = hs.length === 3 ? Math.abs(hs[1].p - H(hs[1].i)) : 0;
        const midL = ls.length === 3 ? Math.abs(ls[1].p - L(ls[1].i)) : 0;
        if (i1 - i0 >= 15 && w0 >= 3 * A && w1 > 0.8 * A && Math.max(midH, midL) <= 0.8 * A) {
          const flat = Math.max(1, 0.2 * (w0 / A));
          let k = null;
          if (w1 < 0.72 * w0) k = Math.abs(dh) <= flat && dl > flat ? "asc" : Math.abs(dl) <= flat && dh < -flat ? "desc" : dh < 0 && dl > 0 ? "sym" : dh > flat && dl > flat ? "rwedge" : dh < -flat && dl < -flat ? "fwedge" : null;
          else if (Math.abs(dh) <= flat && Math.abs(dl) <= flat && w1 < 1.25 * w0) k = "box";
          if (k) {
            const apex = w1 < w0 ? i1 + (w1 / (w0 - w1)) * (i1 - i0) : i1 + (i1 - i0);
            const br = breaks(i1, H, L, Math.min(apex, i1 + (i1 - i0)) + 1);
            add(k, p, Math.min(w0, 2 * w1 + 2 * A), br, { edges: [[{ t: c[i0].time, p: H(i0) }, { t: c[br ? br.i : Math.min(n - 1, i1 + 3)].time, p: H(br ? br.i : Math.min(n - 1, i1 + 3)) }], [{ t: c[i0].time, p: L(i0) }, { t: c[br ? br.i : Math.min(n - 1, i1 + 3)].time, p: L(br ? br.i : Math.min(n - 1, i1 + 3)) }]] });
          }
        }
      }
      // a fast move, then a small slide back
      if (p.length >= 3) {
        const [s0, s1, s2] = p;
        const pole = Math.abs(s1.p - s0.p);
        const back = Math.abs(s1.p - s2.p);
        if (pole >= 6 * a[s0.i] && s1.i - s0.i <= 14 && back >= 0.12 * pole && back <= 0.5 * pole && s2.i - s1.i >= 4 && s2.i - s1.i <= 30) {
          const top = () => s1.p;
          const low = () => (s1.hi ? Math.min(s2.p, s1.p - 0.62 * pole) : Math.max(s2.p, s1.p + 0.62 * pole));
          const br = s1.hi ? breaks(s2.i, top, low, s2.i + 30) : breaks(s2.i, low, top, s2.i + 30);
          if (!br || br.dir === (s1.hi ? 1 : -1)) add(s1.hi ? "bflag" : "sflag", [s0, s1, s2], back, br, { neck: [{ t: s1.t, p: s1.p }, { t: (br ? c[br.i] : c[Math.min(n - 1, s2.i + 6)]).time, p: s1.p }] });
        }
      }
    }
  }
  // the same stretch found at both sizes counts once: the bigger one stays
  out.sort((x, y) => y.end - y.start - (x.end - x.start));
  const keep = [];
  for (const s of out) if (!keep.some((o) => Math.min(o.end, s.end) - Math.max(o.start, s.start) > 0.55 * (s.end - s.start) && (o.k === s.k || SHAPES[o.k].bias === SHAPES[s.k].bias))) keep.push(s);
  keep.sort((x, y) => x.end - y.end);
  const stats = Object.keys(SHAPES)
    .map((k) => ({ k, seen: keep.filter((s) => s.k === k).length, ...score(keep.filter((s) => s.k === k)) }))
    .filter((s) => s.seen);
  return { list: keep, stats, all: score(keep) };
}

/* ---------- supply and demand zones ---------- */
/** The last candle before a strong move: where the buyers (or sellers) who made it stepped in. */
export function zones(c, want = 3) {
  const n = c.length;
  if (n < 40) return null;
  const a = atrAll(c);
  const all = [];
  for (let i = 12; i < n - 4; i++) {
    const A = a[i];
    let hi10 = -Infinity;
    let lo10 = Infinity;
    for (let k = i - 11; k <= i; k++) {
      hi10 = Math.max(hi10, c[k].high);
      lo10 = Math.min(lo10, c[k].low);
    }
    const top = Math.max(c[i + 1].close, c[i + 2].close, c[i + 3].close);
    const low = Math.min(c[i + 1].close, c[i + 2].close, c[i + 3].close);
    if (c[i].close <= c[i].open && top - c[i].high >= 1.8 * A && top > hi10) all.push({ i, t: c[i].time, up: true, lo: c[i].low, hi: Math.max(c[i].open, c[i].close), made: i + 3 });
    else if (c[i].close >= c[i].open && c[i].low - low >= 1.8 * A && low < lo10) all.push({ i, t: c[i].time, up: false, lo: Math.min(c[i].open, c[i].close), hi: c[i].high, made: i + 3 });
  }
  // two candles in a row can both qualify: the later one is the one the move started from
  const list = all.filter((z, k) => !(all[k + 1] && all[k + 1].i - z.i <= 2 && all[k + 1].up === z.up) && z.hi > z.lo);
  for (const z of list) {
    z.tests = 0;
    z.gone = -1;
    let away = true;
    for (let k = z.made + 1; k < n; k++) {
      const inside = z.up ? c[k].low <= z.hi : c[k].high >= z.lo;
      if (z.up ? c[k].close < z.lo : c[k].close > z.hi) {
        if (!z.tests) z.first = "failed";
        z.gone = k;
        break;
      }
      if (inside && away) {
        z.tests++;
        if (z.tests === 1) z.first = race(c, k, z.up ? 1 : -1, 1.5 * a[k], z.up ? z.hi : z.lo).state;
        away = false;
      } else if (!inside && (z.up ? c[k].low > z.hi + 0.5 * a[k] : c[k].high < z.lo - 0.5 * a[k])) away = true;
    }
  }
  const last = c[n - 1].close;
  const open = list.filter((z) => z.gone < 0);
  const near = (up) =>
    open
      .filter((z) => z.up === up && (up ? z.lo < last : z.hi > last))
      .sort((x, y) => (up ? y.hi - x.hi : x.lo - y.lo))
      .filter((z, k, l) => !l.slice(0, k).some((o) => Math.min(o.hi, z.hi) > Math.max(o.lo, z.lo)))
      .slice(0, want);
  return { demand: near(true), supply: near(false), seen: list.length, first: score(list.filter((z) => z.first).map((z) => ({ state: z.first }))) };
}

/* ---------- price gaps left by fast moves ---------- */
/** Three candles where the first and third don't touch: prices that were jumped over. */
export function gaps(c, want = 4) {
  const n = c.length;
  if (n < 30) return null;
  const a = atrAll(c);
  const list = [];
  for (let i = 1; i < n - 1; i++) {
    const up = c[i + 1].low > c[i - 1].high;
    const down = c[i + 1].high < c[i - 1].low;
    if (!up && !down) continue;
    const lo = up ? c[i - 1].high : c[i + 1].high;
    const hi = up ? c[i + 1].low : c[i - 1].low;
    if (hi - lo < 0.35 * a[i]) continue;
    const g = { i, t: c[i].time, up, lo, hi, filled: -1 };
    for (let k = i + 2; k < n; k++)
      if (up ? c[k].low <= lo : c[k].high >= hi) {
        g.filled = k;
        break;
      }
    list.push(g);
  }
  const last = c[n - 1].close;
  const old = list.filter((g) => n - 1 - g.i > 50);
  const within = (k) => old.filter((g) => g.filled >= 0 && g.filled - g.i <= k).length;
  return {
    open: list.filter((g) => g.filled < 0).sort((x, y) => Math.abs((x.lo + x.hi) / 2 - last) - Math.abs((y.lo + y.hi) / 2 - last)).slice(0, want),
    seen: list.length,
    old: old.length,
    in20: old.length ? (within(20) / old.length) * 100 : null,
    in50: old.length ? (within(50) / old.length) * 100 : null,
  };
}

/* ---------- divergences ---------- */
/** Price made a new low (high) but momentum didn't. Measured from the candle that confirmed the swing. */
export function divergences(c, w = 3) {
  const n = c.length;
  if (n < 50) return null;
  const r = rsi(c.map((b) => b.close));
  const a = atrAll(c);
  const list = [];
  for (const hi of [false, true]) {
    const p = pivots(c, w).filter((x) => x.hi === hi && r[x.i] != null);
    for (let k = 1; k < p.length; k++) {
      for (let j = k - 1; j >= Math.max(0, k - 3); j--) {
        const A = p[j];
        const B = p[k];
        const len = B.i - A.i;
        if (len < 5) continue;
        if (len > 60) break;
        const price = (B.p - A.p) / a[B.i];
        const mom = r[B.i] - r[A.i];
        let kind = null;
        if (!hi && price < -0.3 && mom > 3 && r[A.i] < 42) kind = "up";
        if (hi && price > 0.3 && mom < -3 && r[A.i] > 58) kind = "down";
        if (!kind) continue;
        // the straight line between the two swings must be clean
        let clean = true;
        for (let q = A.i + 1; q < B.i && clean; q++) {
          const l = A.p + ((B.p - A.p) / len) * (q - A.i);
          if (hi ? c[q].high > l + 0.4 * a[q] : c[q].low < l - 0.4 * a[q]) clean = false;
        }
        if (!clean) continue;
        const known = B.i + w;
        list.push({ kind, a: A, b: B, ra: r[A.i], rb: r[B.i], known, ...(known < n ? race(c, known, kind === "up" ? 1 : -1, 2 * a[known]) : { state: "open" }) });
        break;
      }
    }
  }
  list.sort((x, y) => x.b.i - y.b.i);
  return { list, up: score(list.filter((d) => d.kind === "up")), down: score(list.filter((d) => d.kind === "down")) };
}

/* ---------- the biggest candles ---------- */
export function bigMoves(c, want = 8, ahead = 10) {
  const n = c.length;
  if (n < 30) return null;
  const a = atrAll(c);
  const rows = [];
  for (let i = 15; i < n; i++) {
    const move = c[i].close - c[i - 1].close;
    let v = 0;
    let vn = 0;
    for (let k = Math.max(0, i - 20); k < i; k++) if (c[k].volume > 0) (v += c[k].volume), vn++;
    rows.push({ i, t: c[i].time, move: pc(c[i].close, c[i - 1].close), size: Math.abs(move) / a[i - 1], vol: vn >= 10 && c[i].volume > 0 ? c[i].volume / (v / vn) : null, next: i + ahead < n ? pc(c[i + ahead].close, c[i].close) : null });
  }
  const after = (up) => {
    const l = rows.filter((x) => x.size >= 2.5 && x.next != null && (up ? x.move > 0 : x.move < 0));
    return { n: l.length, up: l.length ? (l.filter((x) => x.next > 0).length / l.length) * 100 : null, mid: mid(l.map((x) => x.next)) };
  };
  return { ahead, rows: [...rows].sort((x, y) => Math.abs(y.move) - Math.abs(x.move)).slice(0, want), afterUp: after(true), afterDown: after(false) };
}

/* ---------- has this happened before? ---------- */
/** How alike two paths are (1 = the same shape, 0 = nothing in common), whatever their size. */
function likeness(x, i, y, j, len) {
  let sx = 0;
  let sy = 0;
  for (let k = 0; k < len; k++) {
    sx += x[i + k];
    sy += y[j + k];
  }
  const mx = sx / len;
  const my = sy / len;
  let xy = 0;
  let xx = 0;
  let yy = 0;
  for (let k = 0; k < len; k++) {
    const dx = x[i + k] - mx;
    const dy = y[j + k] - my;
    xy += dx * dy;
    xx += dx * dx;
    yy += dy * dy;
  }
  return xx > 0 && yy > 0 ? { r: xy / Math.sqrt(xx * yy), size: Math.sqrt(yy / xx) } : { r: 0, size: 0 };
}
/** Past stretches of this chart shaped like its last `len` candles, and what came next each time. */
export function lookAlikes(c, len = 40, ahead = 20, want = 6) {
  const n = c.length;
  if (n < len * 3 + ahead) return null;
  const x = c.map((b) => Math.log(b.close));
  const from = n - len;
  const hits = [];
  for (let s = 0; s + len + ahead <= from; s++) {
    const l = likeness(x, from, x, s, len);
    if (l.r > 0.6 && l.size > 0.33 && l.size < 3) hits.push({ s, r: l.r, size: l.size });
  }
  hits.sort((p, q) => q.r - p.r);
  const keep = [];
  for (const h of hits) {
    if (keep.some((k) => Math.abs(k.s - h.s) < len * 0.7)) continue;
    const e = h.s + len - 1;
    keep.push({ ...h, e, t0: c[h.s].time, t1: c[e].time, path: Array.from({ length: ahead + 1 }, (_, k) => pc(c[e + k].close, c[e].close)), end: pc(c[e + ahead].close, c[e].close) });
    if (keep.length >= want) break;
  }
  // what usually happens over as many candles, alike or not
  const usual = [];
  for (let i = len; i + ahead < n; i++) usual.push(pc(c[i + ahead].close, c[i].close));
  const ends = keep.map((k) => k.end);
  return {
    len, ahead, list: keep, tried: Math.max(0, from - len - ahead + 1),
    up: ends.length ? (ends.filter((v) => v > 0).length / ends.length) * 100 : null,
    mid: mid(ends),
    path: keep.length ? Array.from({ length: ahead + 1 }, (_, k) => mid(keep.map((h) => h.path[k]))) : [],
    usualUp: usual.length ? (usual.filter((v) => v > 0).length / usual.length) * 100 : null,
    usualMid: mid(usual),
  };
}

/* ---------- the range ahead ---------- */
/** Where price ended after 5 to 40 candles in this chart's past, scaled to how wild it is now; checked on later candles. */
export function rangeAhead(c, hs = [5, 10, 20, 40]) {
  const n = c.length;
  if (n < 150) return null;
  const x = c.map((b) => Math.log(b.close));
  // how wild the last candles were (recent ones weigh more)
  const vol = new Array(n).fill(0);
  let v = 0;
  for (let i = 1; i < n; i++) {
    const r = x[i] - x[i - 1];
    v = i < 20 ? (v * (i - 1) + r * r) / i : 0.94 * v + 0.06 * r * r;
    vol[i] = Math.sqrt(v);
  }
  if (!(vol[n - 1] > 0)) return null;
  const rows = [];
  for (const h of hs) {
    const z = [];
    for (let i = 30; i + h < n; i++) if (vol[i] > 0) z.push(Math.abs((x[i + h] - x[i]) / (vol[i] * Math.sqrt(h))));
    if (z.length < 90) continue;
    const cutAt = Math.floor(z.length * 0.6);
    const early = z.slice(0, cutAt - h).sort((p, q) => p - q);
    const late = z.slice(cutAt);
    const held = late.filter((q) => q <= at(early, 0.8)).length;
    const all = z.slice().sort((p, q) => p - q);
    const s = vol[n - 1] * Math.sqrt(h);
    // [8 in 10 low, half low, half high, 8 in 10 high], centred on the price now: on 1,060 later stretches of 7 real
    // charts this held 79-80% of the time, better than ranges that lean the way the chart drifted before
    rows.push({ h, q: [-at(all, 0.8), -at(all, 0.5), at(all, 0.5), at(all, 0.8)].map((k) => c[n - 1].close * Math.exp(k * s)), held: (held / late.length) * 100, tests: late.length });
  }
  return rows.length ? { rows, last: c[n - 1].close, wild: (vol[n - 1] / (mid(vol.slice(30)) || 1)) } : null;
}

/* ---------- average price paid since a moment ---------- */
export function vwapFrom(c, i0) {
  let pv = 0;
  let p2 = 0;
  let vv = 0;
  const out = [];
  for (let i = Math.max(0, i0); i < c.length; i++) {
    const p = (c[i].high + c[i].low + c[i].close) / 3;
    const w = c[i].volume || 0;
    pv += p * w;
    p2 += p * p * w;
    vv += w;
    if (vv > 0) {
      const m = pv / vv;
      const sd = Math.sqrt(Math.max(0, p2 / vv - m * m));
      out.push({ t: c[i].time, v: m, lo: m - sd, hi: m + sd });
    }
  }
  return out;
}

/* ---------- yesterday, last week, last month ---------- */
/** The highs, lows and opens traders watch. Days are UTC days, like every exchange's. Only periods the candles cover. */
export function periodLevels(c, step) {
  if (c.length < 10 || step >= DAY) return [];
  const now = c.at(-1).time;
  const first = c[0].time;
  const day = Math.floor(now / DAY) * DAY;
  const week = day - ((Math.floor(now / DAY) + 3) % 7) * DAY; // Monday
  const d = new Date(now * 1000);
  const month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
  const lastMonth = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1) / 1000;
  const cut = (from, to) => (first <= from + step ? c.filter((b) => b.time >= from && b.time < to) : []);
  const out = [];
  const add = (rows, kind, name, get) => rows.length && out.push({ kind, name, p: get(rows), t: rows[0].time });
  const hi = (r) => Math.max(...r.map((b) => b.high));
  const lo = (r) => Math.min(...r.map((b) => b.low));
  add(cut(day, Infinity), "day", "Today's open", (r) => r[0].open);
  add(cut(day - DAY, day), "day", "Yesterday's high", hi);
  add(cut(day - DAY, day), "day", "Yesterday's low", lo);
  add(cut(week, Infinity), "week", "This week's open", (r) => r[0].open);
  add(cut(week - 7 * DAY, week), "week", "Last week's high", hi);
  add(cut(week - 7 * DAY, week), "week", "Last week's low", lo);
  add(cut(month, Infinity), "month", "This month's open", (r) => r[0].open);
  add(cut(lastMonth, month), "month", "Last month's high", hi);
  add(cut(lastMonth, month), "month", "Last month's low", lo);
  return out;
}

/* ---------- the day's sessions ---------- */
// UTC hours, chosen so they don't overlap; the names say who is at their desk
export const SESSIONS = [
  { k: "asia", name: "Asia", from: 0, to: 7, color: "#5b8def" },
  { k: "europe", name: "Europe", from: 7, to: 13, color: "#c98500" },
  { k: "us", name: "America", from: 13, to: 21, color: "#0ea271" },
  { k: "night", name: "Late night", from: 21, to: 24, color: "#8a7be8" },
];
export function sessions(c, step) {
  if (step > 3600 || c.length < 48) return null;
  const by = new Map();
  for (const b of c) {
    const day = Math.floor(b.time / DAY);
    const h = (b.time % DAY) / 3600;
    const s = SESSIONS.find((x) => h >= x.from && h < x.to);
    const key = `${day}:${s.k}`;
    const e = by.get(key) || { day, k: s.k, t0: b.time, open: b.open, high: b.high, low: b.low, vol: 0, n: 0 };
    e.high = Math.max(e.high, b.high);
    e.low = Math.min(e.low, b.low);
    e.close = b.close;
    e.t1 = b.time + step;
    e.vol += b.volume || 0;
    e.n++;
    by.set(key, e);
  }
  const need = (k) => ((SESSIONS.find((s) => s.k === k).to - SESSIONS.find((s) => s.k === k).from) * 3600) / step;
  const full = [...by.values()].filter((e) => e.n >= need(e.k) * 0.9);
  const total = full.reduce((s, e) => s + e.vol, 0);
  const rows = SESSIONS.map((s) => {
    const l = full.filter((e) => e.k === s.k);
    if (!l.length) return null;
    const mv = l.map((e) => pc(e.close, e.open));
    return { ...s, n: l.length, move: mid(mv), up: (mv.filter((v) => v > 0).length / l.length) * 100, range: mid(l.map((e) => pc(e.high, e.low))), vol: total > 0 ? (l.reduce((a, e) => a + e.vol, 0) / total) * 100 : null };
  }).filter(Boolean);
  return rows.length ? { rows, boxes: [...by.values()].slice(-14), now: SESSIONS.find((s) => { const h = (c.at(-1).time % DAY) / 3600; return h >= s.from && h < s.to; }) } : null;
}

/* ---------- the chart in plain words ---------- */
/** The chart's biggest legs, oldest first, with what stood out. `when(t)` writes a time, `price(p)` a price. */
export function story(c, { when, price }) {
  const n = c.length;
  if (n < 40) return null;
  const a = atrAll(c);
  let z = [];
  for (const m of [4, 6, 9, 13, 20]) {
    z = zigzag(c, m, a);
    if (z.length <= 9) break;
  }
  const pts = [{ i: 0, t: c[0].time, p: c[0].open }, ...z.filter((p) => p.i > 0)];
  const last = c[n - 1];
  if (pts.at(-1).i < n - 1) pts.push({ i: n - 1, t: last.time, p: last.close, now: true });
  const avgVol = c.reduce((s, b) => s + (b.volume || 0), 0) / n;
  const legs = [];
  for (let k = 1; k < pts.length; k++) {
    const A = pts[k - 1];
    const B = pts[k];
    const len = B.i - A.i;
    if (!len) continue;
    let v = 0;
    let big = A.i + 1;
    for (let i = A.i + 1; i <= B.i; i++) {
      v += c[i].volume || 0;
      if (Math.abs(c[i].close - c[i - 1].close) > Math.abs(c[big].close - c[big - 1].close)) big = i;
    }
    legs.push({ a: A, b: B, len, move: pc(B.p, A.p), vol: avgVol > 0 ? v / len / avgVol : null, big, bigMove: pc(c[big].close, c[big - 1].close) });
  }
  // a tiny first leg is only where the chart happens to start
  if (legs.length > 2 && Math.abs(legs[0].move) < 0.25 * Math.max(...legs.map((l) => Math.abs(l.move)))) legs.shift();
  const lines = [];
  legs.forEach((l, k) => {
    const up = l.move >= 0;
    const m = `${Math.abs(l.move).toFixed(Math.abs(l.move) < 10 ? 1 : 0)}%`;
    const fast = Math.abs(l.b.p - l.a.p) / (a[l.b.i] * l.len) > 0.55;
    const still = Math.abs(l.move) < 0.8;
    const now = k === legs.length - 1;
    const verb = still ? "hardly moved" : `${fast ? (up ? "jumped" : "dropped") : up ? "climbed" : "slid"} ${m}`;
    let s = now ? `Since ${when(l.a.t)} it has ${verb} and is now at ${price(last.close)}` : k === 0 ? `Price ${verb} from ${price(l.a.p)} (${when(l.a.t)}) to ${price(l.b.p)} (${when(l.b.t)})` : `Then it ${verb} to ${price(l.b.p)} by ${when(l.b.t)}`;
    if (l.vol != null && l.vol >= 1.6) s += `, on ${l.vol.toFixed(1)}× the usual trading`;
    else if (l.vol != null && l.vol <= 0.55 && l.len > 10) s += ", in quiet trading";
    s += ".";
    if (l.len > 3 && Math.abs(l.bigMove) >= 1 && Math.abs(l.bigMove) >= 0.4 * Math.abs(l.move)) s += ` Its biggest candle: ${l.bigMove >= 0 ? "+" : "-"}${Math.abs(l.bigMove).toFixed(1)}% on ${when(c[l.big].time)}.`;
    lines.push({ text: s, up, still, t0: l.a.t, t1: l.b.t, i0: l.a.i, i1: l.b.i });
  });
  return { legs, lines };
}

/* ---------- the quick mark-up ---------- */
/** What is worth a line on this chart right now, most useful first. */
export function markup(c, step) {
  const out = [];
  const lines = trendLines(c);
  if (lines.length) out.push("trend");
  const st = structure(c);
  const sh = shapes(c);
  const fresh = sh?.list.filter((s) => c.length - 1 - (s.broke?.i ?? s.end) <= 60).at(-1);
  if (fresh) out.push("shape");
  const dv = divergences(c);
  if (dv?.list.some((d) => c.length - 1 - d.b.i <= 25)) out.push("diverge");
  out.push("levels");
  return { layers: out, lines, structure: st, shape: fresh || null, step };
}

/* ---------- building and testing a strategy ---------- */
// What a rule can look at. `n` = its length, where it has one.
export const PARTS = {
  close: { name: "Price" },
  open: { name: "Candle's open" },
  rsi: { name: "RSI", n: 14, plain: true },
  ema: { name: "EMA", n: 21 },
  sma: { name: "SMA", n: 50 },
  bbU: { name: "Bollinger top", n: 20 },
  bbM: { name: "Bollinger middle", n: 20 },
  bbL: { name: "Bollinger bottom", n: 20 },
  hh: { name: "Highest high of last", n: 20 },
  ll: { name: "Lowest low of last", n: 10 },
  macd: { name: "MACD line" },
  macdS: { name: "MACD signal" },
  macdH: { name: "MACD histogram", plain: true },
  stoch: { name: "Stochastic", n: 14, plain: true },
  chg: { name: "Change % over", n: 5, plain: true },
  vol: { name: "Volume" },
  volA: { name: "Average volume of", n: 20 },
  volX: { name: "Volume ÷ average of", n: 20, plain: true },
  body: { name: "Candle's move %", plain: true },
  num: { name: "Number", plain: true },
};
export const OPS = { above: "is above", below: "is below", up: "crosses above", down: "crosses below" };

/** Every value of one part, candle by candle (null until it has enough candles). */
export function series(c, part, memo = new Map()) {
  const { k } = part;
  const n = Math.max(1, Math.min(400, Math.round(part.n || PARTS[k]?.n || 1)));
  const key = k === "num" ? `num:${part.v}` : `${k}:${n}`;
  if (memo.has(key)) return memo.get(key);
  const close = c.map((b) => b.close);
  const roll = (get, fold, start, skip = 0) => c.map((_, i) => {
    if (i - skip - n + 1 < 0) return null;
    let v = start;
    for (let j = i - skip - n + 1; j <= i - skip; j++) v = fold(v, get(c[j]));
    return v;
  });
  const smaOf = (vals) => {
    const out = new Array(vals.length).fill(null);
    let s = 0;
    for (let i = 0; i < vals.length; i++) {
      s += vals[i];
      if (i >= n) s -= vals[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  };
  let out;
  if (k === "num") out = c.map(() => Number(part.v));
  else if (k === "close") out = close;
  else if (k === "open") out = c.map((b) => b.open);
  else if (k === "rsi") out = rsi(close, n);
  else if (k === "ema") out = ema(close, n);
  else if (k === "sma") out = smaOf(close);
  else if (k === "bbU" || k === "bbM" || k === "bbL") {
    const m = smaOf(close);
    out = m.map((v, i) => {
      if (v == null || k === "bbM") return v;
      let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += (close[j] - v) ** 2;
      return v + (k === "bbU" ? 2 : -2) * Math.sqrt(s / n);
    });
  } else if (k === "hh") out = roll((b) => b.high, Math.max, -Infinity, 1); // the candles before this one
  else if (k === "ll") out = roll((b) => b.low, Math.min, Infinity, 1);
  else if (k === "macd" || k === "macdS" || k === "macdH") {
    const m = macd(close);
    out = k === "macd" ? m.line : k === "macdS" ? m.signal : m.hist;
  } else if (k === "stoch") {
    const hi = roll((b) => b.high, Math.max, -Infinity);
    const lo = roll((b) => b.low, Math.min, Infinity);
    out = close.map((v, i) => (hi[i] == null ? null : hi[i] > lo[i] ? ((v - lo[i]) / (hi[i] - lo[i])) * 100 : 50));
  } else if (k === "chg") out = close.map((v, i) => (i >= n ? pc(v, close[i - n]) : null));
  else if (k === "vol") out = c.map((b) => b.volume || 0);
  else if (k === "volA" || k === "volX") {
    const v = c.map((b) => b.volume || 0);
    const s = smaOf(v);
    out = k === "volA" ? s : v.map((x, i) => (i > 0 && s[i - 1] > 0 ? x / s[i - 1] : null));
  } else if (k === "body") out = c.map((b) => pc(b.close, b.open));
  else out = c.map(() => null);
  memo.set(key, out);
  return out;
}
export const holds = (rule, i, A, B) => {
  const a = A[i];
  const b = B[i];
  if (a == null || b == null) return false;
  if (rule.op === "above") return a > b;
  if (rule.op === "below") return a < b;
  const a0 = A[i - 1];
  const b0 = B[i - 1];
  if (a0 == null || b0 == null) return false;
  return rule.op === "up" ? a > b && a0 <= b0 : a < b && a0 >= b0;
};

/**
 * Runs a strategy over the candles: { side, in: [rule], out: [rule], stop, take, trail, hold, fee }.
 * It trades the way a person could: a rule is read when a candle closes and the order fills at the next candle's open.
 * When a candle touches both the stop and the target, the stop counts.
 */
export function runStrategy(c, s, from = 0, to = c.length) {
  const memo = new Map();
  const pair = (r) => [r, series(c, r.a, memo), series(c, r.b, memo)];
  const ins = (s.in || []).map(pair);
  const outs = (s.out || []).map(pair);
  if (!ins.length || to - from < 30) return null;
  const long = s.side !== "short";
  const fee = Math.max(0, Number(s.fee) || 0) / 100;
  const stop = s.stop > 0 ? s.stop / 100 : 0;
  const take = s.take > 0 ? s.take / 100 : 0;
  const trail = s.trail > 0 ? s.trail / 100 : 0;
  const trades = [];
  const curve = [];
  let eq = 1;
  let pos = null;
  let peak = 1;
  let dd = 0;
  let busy = 0;
  const gain = (p) => (long ? p / pos.p : 2 - p / pos.p); // a short's gain on the money put in
  const close = (i, p, why) => {
    const r = gain(p) * (1 - fee) ** 2 - 1;
    eq *= Math.max(0, 1 + r);
    trades.push({ i0: pos.i, i1: i, t0: c[pos.i].time, t1: c[i].time, p0: pos.p, p1: p, ret: r * 100, why });
    pos = null;
  };
  for (let i = Math.max(1, from); i < to; i++) {
    const b = c[i];
    // orders decided on the last close fill at this open
    if (pos?.leave) close(i, b.open, "rule");
    else if (!pos && i - 1 >= from && ins.every(([r, A, B]) => holds(r, i - 1, A, B))) {
      pos = { i, p: b.open, best: b.open };
    }
    if (pos) {
      busy++;
      const sl = Math.max(stop ? (long ? pos.p * (1 - stop) : -pos.p * (1 + stop)) : -Infinity, trail ? (long ? pos.best * (1 - trail) : -pos.best * (1 + trail)) : -Infinity);
      const slP = Math.abs(sl);
      const tp = take ? (long ? pos.p * (1 + take) : pos.p * (1 - take)) : null;
      if (sl !== -Infinity && (long ? b.low <= slP : b.high >= slP)) close(i, long ? Math.min(slP, i === pos.i ? slP : b.open) : Math.max(slP, i === pos.i ? slP : b.open), "stop");
      else if (tp != null && (long ? b.high >= tp : b.low <= tp)) close(i, long ? Math.max(tp, i === pos.i ? tp : b.open) : Math.min(tp, i === pos.i ? tp : b.open), "target");
      else {
        pos.best = long ? Math.max(pos.best, b.high) : Math.min(pos.best, b.low);
        if ((s.hold > 0 && i - pos.i + 1 >= s.hold) || outs.some(([r, A, B]) => holds(r, i, A, B))) pos.leave = true;
      }
    }
    const now = pos ? eq * Math.max(0, gain(b.close)) * (1 - fee) : eq;
    peak = Math.max(peak, now);
    dd = Math.max(dd, (1 - now / peak) * 100);
    curve.push({ t: b.time, v: now });
  }
  const open = pos ? { t0: c[pos.i].time, p0: pos.p, ret: (gain(c[to - 1].close) * (1 - fee) ** 2 - 1) * 100 } : null;
  const won = trades.filter((t) => t.ret > 0);
  const lost = trades.filter((t) => t.ret <= 0);
  const sum = (l) => l.reduce((x, t) => x + t.ret, 0);
  return {
    trades, open, curve,
    total: ((curve.at(-1)?.v ?? 1) - 1) * 100,
    hold: pc(c[to - 1].close, c[Math.max(1, from)].open),
    dd,
    winRate: trades.length ? (won.length / trades.length) * 100 : null,
    avgWin: won.length ? sum(won) / won.length : null,
    avgLoss: lost.length ? sum(lost) / lost.length : null,
    factor: lost.length && sum(lost) < 0 ? sum(won) / -sum(lost) : null,
    busy: (busy / Math.max(1, to - from)) * 100,
    len: mid(trades.map((t) => t.i1 - t.i0 + 1)),
  };
}

/** Are all the entry rules true on this candle (the last one unless told otherwise)? */
export function meets(c, s, i = c.length - 1) {
  const memo = new Map();
  return Boolean(s.in?.length) && s.in.every((r) => holds(r, i, series(c, r.a, memo), series(c, r.b, memo)));
}

const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Could luck explain it? The same number of trades, each held as long, entered at random moments of the same candles. */
export function luck(c, s, res, runs = 500) {
  const l = res.trades.map((t) => Math.max(1, t.i1 - t.i0));
  if (l.length < 5) return null;
  const long = s.side !== "short";
  const fee = Math.max(0, Number(s.fee) || 0) / 100;
  const rnd = dice(l.length * 7919 + c.length);
  const total = l.reduce((a, b) => a + b, 0);
  const free = c.length - 2 - total - l.length;
  if (free < 5) return null;
  const mine = res.trades.reduce((e, t) => e * Math.max(0, 1 + t.ret / 100), 1);
  let below = 0;
  const all = [];
  for (let r = 0; r < runs; r++) {
    // random gaps between the trades that add up to the idle time
    const cuts = Array.from({ length: l.length }, () => rnd() * free).sort((a, b) => a - b);
    const order = [...l];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let e = 1;
    let used = 0;
    for (let k = 0; k < order.length; k++) {
      const i = 1 + Math.floor(cuts[k]) + used + k;
      const j = i + order[k];
      const g = long ? c[j].open / c[i].open : 2 - c[j].open / c[i].open;
      e *= Math.max(0, g * (1 - fee) ** 2);
      used += order[k];
    }
    all.push(e);
    if (e < mine) below++;
  }
  all.sort((a, b) => a - b);
  return { beats: (below / runs) * 100, mid: (at(all, 0.5) - 1) * 100, runs };
}

/** Ready-made strategies to start from. */
export const READY = [
  { id: "cross", name: "EMA 9 / 21 cross", s: { side: "long", in: [{ a: { k: "ema", n: 9 }, op: "up", b: { k: "ema", n: 21 } }], out: [{ a: { k: "ema", n: 9 }, op: "down", b: { k: "ema", n: 21 } }] } },
  { id: "dip", name: "RSI dip in an uptrend", s: { side: "long", in: [{ a: { k: "rsi", n: 14 }, op: "below", b: { k: "num", v: 35 } }, { a: { k: "close" }, op: "above", b: { k: "sma", n: 200 } }], out: [{ a: { k: "rsi", n: 14 }, op: "above", b: { k: "num", v: 60 } }], stop: 8 } },
  { id: "band", name: "Bollinger bounce", s: { side: "long", in: [{ a: { k: "close" }, op: "up", b: { k: "bbL", n: 20 } }], out: [{ a: { k: "close" }, op: "above", b: { k: "bbM", n: 20 } }], stop: 6 } },
  { id: "break", name: "20-candle breakout", s: { side: "long", in: [{ a: { k: "close" }, op: "above", b: { k: "hh", n: 20 } }], out: [{ a: { k: "close" }, op: "below", b: { k: "ll", n: 10 } }] } },
  { id: "macd", name: "MACD with the trend", s: { side: "long", in: [{ a: { k: "macd" }, op: "up", b: { k: "macdS" } }, { a: { k: "close" }, op: "above", b: { k: "ema", n: 50 } }], out: [{ a: { k: "macd" }, op: "down", b: { k: "macdS" } }] } },
  { id: "burst", name: "Volume burst", s: { side: "long", in: [{ a: { k: "volX", n: 20 }, op: "above", b: { k: "num", v: 3 } }, { a: { k: "body" }, op: "above", b: { k: "num", v: 0 } }], out: [], stop: 5, take: 10, hold: 20 } },
];

/** The candles as a table for a spreadsheet. */
export const toCsv = (c) => ["time_utc,open,high,low,close,volume", ...c.map((b) => [new Date(b.time * 1000).toISOString().replace(".000Z", "Z"), b.open, b.high, b.low, b.close, b.volume || 0].join(","))].join("\n");
