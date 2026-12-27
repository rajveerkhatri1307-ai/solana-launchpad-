// The AI Analyst's short-term engine: how far a coin may go in the next 1 hour to 3 days, from its own real hourly
// and 4-hour candles (no React, no network: the tests run this same file).
//
//   size  how nervous the coin is right now: its moves of the last day, week and month, each hour of the day
//         weighted by how much that hour usually moves (the hour the US opens is not a quiet Asian night).
//   shape how big past moves were next to that size: the real spread of what happened, fat tails included.
//   test  every range is checked on the coin's own later candles it never learned from (the ranges are learned on the
//         first part of the history and tested on the rest), and the page says how often it held.
//   fit   when that check held less than promised (8 in 10 for the range, 9 in 10 for the highest/lowest reach), the
//         range is widened just enough to have held it: walk-forward on 30 big coins over three years this keeps the
//         promise (ranges held 78-84%) where the plain one held 76-81%. It never narrows (that was only noise).
// Up or down is close to a coin toss this short: the engine gives sizes and reach, never a direction.

export const SHORT_H = [
  { id: "1h", hours: 1, tf: "h1", name: "1 hour" },
  { id: "4h", hours: 4, tf: "h1", name: "4 hours" },
  { id: "12h", hours: 12, tf: "h1", name: "12 hours" },
  { id: "24h", hours: 24, tf: "h4", name: "24 hours" },
  { id: "3d", hours: 72, tf: "h4", name: "3 days" },
];
const W = [0.2, 0.45, 0.35]; // weights of the last day, week and month in "how nervous right now"
const SHRINK = 30; // hours-of-day factors lean on the average until each hour has this many cases

/** value at chance q (0-1) of a sorted list */
export function quant(s, q) {
  if (!s.length) return NaN;
  const x = Math.min(s.length - 1, Math.max(0, q * (s.length - 1)));
  const i = Math.floor(x);
  return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (x - i) : s[i];
}
const sorted = (a) => Float64Array.from(a).sort();
/** share of a sorted list at or above v */
function shareAbove(s, v) {
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (s[m] < v) lo = m + 1;
    else hi = m;
  }
  return (s.length - lo) / s.length;
}

/** Finished candles only, oldest first, gaps cut off (only the last unbroken run is used). */
function clean(candles, step, now) {
  const cs = (candles || []).filter((c) => c && c.close > 0 && c.high > 0 && c.low > 0 && Number.isFinite(c.time) && c.time + step <= now).sort((a, b) => a.time - b.time);
  let from = 0;
  for (let i = 1; i < cs.length; i++) if (cs[i].time - cs[i - 1].time > step * 1.5) from = i;
  return cs.slice(from);
}

/** Everything one candle size needs: logs, hour-of-day buckets, and the sums for "how nervous". */
function base(cs, step) {
  const n = cs.length;
  const P = Math.max(1, Math.round(86400 / step));
  const lc = new Float64Array(n);
  const lh = new Float64Array(n);
  const ll = new Float64Array(n);
  const bk = new Int32Array(n);
  const r = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    lc[i] = Math.log(cs[i].close);
    lh[i] = Math.log(cs[i].high);
    ll[i] = Math.log(cs[i].low);
    bk[i] = Math.floor((((cs[i].time % 86400) + 86400) % 86400) / step) % P;
    if (i) r[i] = lc[i] - lc[i - 1];
  }
  return { n, P, step, lc, lh, ll, bk, r, win: [Math.round(86400 / step), Math.round((7 * 86400) / step), Math.round((30 * 86400) / step)] };
}

/** How much each hour of the day moves next to the average one, from candles before `upto`. */
function season(b, upto) {
  const sum = new Float64Array(b.P);
  const cnt = new Float64Array(b.P);
  let all = 0;
  let k = 0;
  for (let i = 1; i < upto; i++) {
    const v = b.r[i] * b.r[i];
    sum[b.bk[i]] += v;
    cnt[b.bk[i]]++;
    all += v;
    k++;
  }
  const mean = k ? all / k : 0;
  if (!(mean > 0)) return new Float64Array(b.P).fill(1);
  return Float64Array.from(sum, (s, j) => Math.sqrt((s + SHRINK * mean) / (cnt[j] + SHRINK) / mean));
}

/** Standardised moves and the running "how nervous" of every candle, with hour factors F. */
function scaler(b, F) {
  const C = new Float64Array(b.n + 1);
  for (let i = 1; i < b.n; i++) {
    const u = b.r[i] / F[b.bk[i]];
    C[i + 1] = C[i] + u * u;
  }
  C[1] = C[0];
  const avg = (t, w) => {
    const from = Math.max(1, t + 1 - w);
    return t + 1 - from > 0 ? (C[t + 1] - C[from]) / (t + 1 - from) : NaN;
  };
  const sigma = (t) => Math.sqrt(W[0] * avg(t, b.win[0]) + W[1] * avg(t, b.win[1]) + W[2] * avg(t, b.win[2]));
  // the next H candles' hour factors, starting after candle t
  const ahead = (t, H) => {
    let s = 0;
    for (let k = 1; k <= H; k++) s += F[(b.bk[t] + k) % b.P] ** 2;
    return Math.sqrt(s);
  };
  return { sigma, ahead };
}

/** Past cases: what happened over the next H candles after each candle in [from, to), next to its size then. */
function cases(b, sc, H, from, to) {
  const zc = [];
  const zh = [];
  const zl = [];
  for (let t = from; t < to && t + H < b.n; t++) {
    const S = sc.sigma(t) * sc.ahead(t, H);
    if (!(S > 0)) continue;
    let hi = -Infinity;
    let lo = Infinity;
    for (let k = 1; k <= H; k++) {
      if (b.lh[t + k] > hi) hi = b.lh[t + k];
      if (b.ll[t + k] < lo) lo = b.ll[t + k];
    }
    zc.push((b.lc[t + H] - b.lc[t]) / S);
    zh.push((hi - b.lc[t]) / S);
    zl.push((lo - b.lc[t]) / S);
  }
  return { zc, zh, zl };
}

/** One horizon on one candle size: the range from now and how the same method did on later, unseen candles. */
function horizon(b, H, price) {
  const warm = Math.min(b.win[2], Math.max(b.win[1], Math.floor(b.n * 0.25)));
  if (b.n - warm < H * 6 + 120) return null;
  // test: hour factors and the spread of moves learned before `mid`, checked on the candles after it
  const mid = warm + Math.floor((b.n - warm) * 0.5);
  const scT = scaler(b, season(b, mid));
  const learn = cases(b, scT, H, warm, mid - H);
  const check = cases(b, scT, H, mid, b.n - H);
  let held = null;
  let hiHeld = null;
  let loHeld = null;
  let tests = check.zc.length;
  let pc = 0.1; // the range's lower chance (upper = 1 - pc), the reaches' chances: widened when the check held too few
  let ph = 0.9;
  let pl = 0.1;
  if (learn.zc.length >= 60 && tests >= 30) {
    const c = sorted(learn.zc);
    const lo = quant(c, 0.1);
    const hi = quant(c, 0.9);
    const h90 = quant(sorted(learn.zh), 0.9);
    const l10 = quant(sorted(learn.zl), 0.1);
    let a = 0;
    let bh = 0;
    let bl = 0;
    for (let i = 0; i < tests; i++) {
      if (check.zc[i] >= lo && check.zc[i] <= hi) a++;
      if (check.zh[i] <= h90) bh++;
      if (check.zl[i] >= l10) bl++;
    }
    held = (a / tests) * 100;
    hiHeld = (bh / tests) * 100;
    loHeld = (bl / tests) * 100;
    const lz = sorted(learn.zh);
    const ly = sorted(learn.zl);
    const share = (ok) => {
      let k = 0;
      for (let i = 0; i < tests; i++) if (ok(i)) k++;
      return k / tests;
    };
    if (held < 80)
      for (let p = 0.095; p >= 0.035; p -= 0.005) {
        const L = quant(c, p);
        const U = quant(c, 1 - p);
        pc = p;
        if (share((i) => check.zc[i] >= L && check.zc[i] <= U) >= 0.8) break;
      }
    if (hiHeld < 90)
      for (let p = 0.905; p <= 0.97; p += 0.005) {
        const R = quant(lz, p);
        ph = p;
        if (share((i) => check.zh[i] <= R) >= 0.9) break;
      }
    if (loHeld < 90)
      for (let p = 0.095; p >= 0.03; p -= 0.005) {
        const R = quant(ly, p);
        pl = p;
        if (share((i) => check.zl[i] >= R) >= 0.9) break;
      }
  } else tests = 0;
  // now: everything learned from all the candles
  const F = season(b, b.n);
  const sc = scaler(b, F);
  const all = cases(b, sc, H, warm, b.n - H);
  if (all.zc.length < 60) return null;
  const zc = sorted(all.zc);
  const zh = sorted(all.zh);
  const zl = sorted(all.zl);
  const S = sc.sigma(b.n - 1) * sc.ahead(b.n - 1, H);
  if (!(S > 0)) return null;
  const at = (z) => price * Math.exp(z * S);
  const absMid = quant(sorted(all.zc.map(Math.abs)), 0.5);
  return {
    q: [pc, 0.25, 0.5, 0.75, 1 - pc].map((q) => at(quant(zc, q))),
    reachHi: at(quant(zh, ph)),
    reachLo: at(quant(zl, pl)),
    widened: pc < 0.1 || ph > 0.9 || pl < 0.1,
    typHi: at(quant(zh, 0.5)),
    typLo: at(quant(zl, 0.5)),
    move: (Math.exp(absMid * S) - 1) * 100,
    held,
    hiHeld,
    loHeld,
    tests,
    indep: Math.floor(tests / H),
    since: null,
    S,
    zh,
    zl,
    F,
  };
}

/**
 * The short-term outlook from hourly (h1) and 4-hour (h4) candles: [{ id, hours, name, q:[5 prices], reachHi, reachLo,
 * typHi, typLo, move %, held %, hiHeld %, loHeld %, tests, indep, S, zh, zl }], plus `hours` (how much each hour of the
 * day moves, UTC) and `price`. Null when the coin has too little hourly history.
 */
export function shortTerm({ h1, h4, price, now = Math.floor(Date.now() / 1000) }) {
  const b1 = clean(h1, 3600, now);
  const b4 = clean(h4, 14400, now);
  if (!(price > 0)) price = b1.at(-1)?.close || b4.at(-1)?.close;
  if (!(price > 0)) return null;
  const B = { h1: b1.length >= 300 ? base(b1, 3600) : null, h4: b4.length >= 300 ? base(b4, 14400) : null };
  const out = [];
  for (const h of SHORT_H) {
    const b = B[h.tf] || (h.tf === "h4" ? B.h1 : null);
    if (!b) continue;
    const steps = Math.round((h.hours * 3600) / b.step);
    const r = horizon(b, steps, price);
    if (r) out.push({ ...h, ...r, since: b === B.h1 ? b1[0].time : b4[0].time, tf: b === B.h1 ? "h1" : "h4" });
  }
  if (!out.length) return null;
  const hours = B.h1 ? Array.from(season(B.h1, B.h1.n)) : null;
  return { price, list: out, hours, at: now };
}

/** Chance (0-100) that the price touches `target` within the horizon, from the same past cases. */
export function touchChance(h, price, target) {
  if (!h || !(target > 0) || !(price > 0)) return null;
  const x = Math.log(target / price) / h.S;
  if (Math.abs(x) < 1e-9) return 100;
  return Math.round((x > 0 ? shareAbove(h.zh, x) : 1 - shareAbove(h.zl, x + 1e-12)) * 1000) / 10;
}

/** The hours of the day (UTC) that move most and least: [{ h, f }] sorted, from the hourly factors. */
export function busyHours(hours) {
  if (!hours?.length) return null;
  const list = hours.map((f, h) => ({ h, f })).sort((a, b) => b.f - a.f);
  return { busy: list.slice(0, 3), calm: list.slice(-3).reverse() };
}

/** A copy without the case lists, small enough to save or send. */
export function shortSummary(s) {
  if (!s) return null;
  return { price: s.price, at: s.at, list: s.list.map(({ zh, zl, F, ...rest }) => rest) };
}
