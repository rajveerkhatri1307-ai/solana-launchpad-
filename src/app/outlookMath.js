// The outlook engine's sums (no React, no network). The market brain robot (api/marketBrain.js), the training
// script (scripts/train-outlook.mjs) and the tests all use this one file, so what was tested is what runs.
//
// What it does, for a coin today: how far does a coin like this usually move over the next day … year, and how
// often is it higher afterwards? Learned from every daily candle of every coin Binance ever listed against USDT,
// dead and delisted ones included (leaving those out would make the past look better than it was).
//   size   how big the moves will be, from how much it moved lately (7, 30, 90 days, a year), how busy it is, how
//          big it is and how nervous Bitcoin is. This part of the future really can be told in advance.
//   lean   a small tilt up or down from what the coin and Bitcoin did lately. It is worth little (tested), so half
//          of it is used, up to 30 days ahead, and nothing beyond.
//   rank   which coins did better than the others afterwards (weakly, but in most past months).
// `outlookModel.json` holds the numbers learned and how the method did on past dates using only what was known then.

export const HORIZONS = [1, 3, 7, 14, 30, 90, 180, 365];
export const RANK_H = [7, 14, 30, 90];
export const SIZE_WINDOWS = [7, 14, 30, 90, 180]; // how far ahead "how big will the moves be" is learned
export const SIZE_OF = [0, 0, 1, 1, 2, 3, 4, 4]; // horizon -> window
// long ranges are learned from few separate years (all coins fall and rise together), so they are kept wider
export const WIDEN = [1, 1, 1, 1, 1.03, 1.08, 1.15, 1.3];
export const LEAN = [0.5, 0.5, 0.5, 0.5, 0.5, 0, 0, 0];
export const MIN_DAYS = 100;

const clip = (v, m) => (v > m ? m : v < -m ? -m : v);

/** rows [[UTC day number, open, high, low, close, volume]…] cut where trading stopped or the coin was swapped for a
 *  new one (days missing, or an open far from the last close): each piece is one honest run of prices. */
export function cutRuns(rows, minLen = 1) {
  const runs = [];
  let from = 0;
  for (let i = 1; i <= rows.length; i++) {
    const cut = i < rows.length && (rows[i][0] - rows[i - 1][0] > 2 || Math.abs(rows[i][1] / rows[i - 1][4] - 1) > 0.25);
    if (i === rows.length || cut) {
      if (i - from >= minLen) runs.push(rows.slice(from, i));
      from = i;
    }
  }
  return runs;
}

/** Typed columns of one run (32-bit: years of 300 coins fit in a few MB). */
export function columns(run) {
  const n = run.length;
  const o = { n, day: new Int32Array(n), c: new Float32Array(n), h: new Float32Array(n), l: new Float32Array(n), v: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    o.day[i] = run[i][0];
    o.h[i] = run[i][2];
    o.l[i] = run[i][3];
    o.c[i] = run[i][4];
    o.v[i] = run[i][5];
  }
  return o;
}

/** Everything a day's inputs need, worked out once per run: usual daily move, averages, highs. */
export function prepare(s) {
  const { n, c, v } = s;
  const lc = new Float64Array(n);
  for (let i = 0; i < n; i++) lc[i] = Math.log(c[i]);
  const R = new Float64Array(n + 1); // running sums of daily moves and their squares
  const Q = new Float64Array(n + 1);
  const sumC = new Float64Array(n + 1);
  const sumV = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const r = i ? lc[i] - lc[i - 1] : 0;
    R[i + 1] = R[i] + r;
    Q[i + 1] = Q[i] + r * r;
    sumC[i + 1] = sumC[i] + c[i];
    sumV[i + 1] = sumV[i] + v[i];
  }
  /** spread of the last w daily moves up to day i */
  const sd = (i, w) => {
    const from = Math.max(1, i + 1 - w);
    const k = i + 1 - from;
    if (k < Math.min(w, 5)) return NaN;
    const m = (R[i + 1] - R[from]) / k;
    return Math.sqrt(Math.max(0, (Q[i + 1] - Q[from]) / k - m * m));
  };
  const mean = (S, i, w) => {
    const from = Math.max(0, i + 1 - w);
    return (S[i + 1] - S[from]) / (i + 1 - from);
  };
  const hi = new Float64Array(n); // highest close of the last 365 days
  const dq = [];
  let head = 0;
  for (let i = 0; i < n; i++) {
    while (dq.length > head && c[dq[dq.length - 1]] <= c[i]) dq.pop();
    dq.push(i);
    if (dq[head] <= i - 365) head++;
    hi[i] = c[dq[head]];
  }
  return { ...s, lc, sd, hi, avgC: (i, w) => mean(sumC, i, w), avgV: (i, w) => mean(sumV, i, w) };
}

const moved = (p, i, k, s) => clip((p.lc[i] - p.lc[i - k]) / (s * Math.sqrt(k)), 3.5);

/** What the engine looks at on day i of a coin (bi: the same day in Bitcoin's history). Null without enough history. */
export function inputs(p, i, btc, bi) {
  if (i < MIN_DAYS || !(bi >= 200)) return null;
  const s7 = Math.max(0.003, p.sd(i, 7));
  const s30 = Math.max(0.005, p.sd(i, 30));
  const s90 = Math.max(0.006, p.sd(i, 90));
  const s365 = Math.max(0.006, p.sd(i, 365));
  const bs = Math.max(0.008, btc.sd(bi, 30));
  const V = p.avgV(i, 60);
  if (!(V > 0)) return null;
  const busy = clip(Math.log(Math.max(1, p.avgV(i, 5)) / V), 2);
  const size = clip(Math.log(V / btc.avgV(bi, 60)) / 3 + 1.3, 3);
  return {
    s30,
    size: [1, Math.log(s7), Math.log(s30), Math.log(s90), Math.log(s365), busy, Math.log(bs), size],
    lean: [
      1,
      moved(btc, bi, 30, bs),
      moved(btc, bi, 90, bs),
      clip((btc.lc[bi] - Math.log(btc.avgC(bi, 200))) / (bs * 10), 3),
      moved(p, i, 7, s30),
      moved(p, i, 30, s30),
      moved(p, i, 90, s30),
      clip((p.lc[i] - Math.log(p.avgC(i, 200))) / (s30 * 10), 3.5),
      clip((p.lc[i] - Math.log(p.hi[i])) / (s90 * 13), 4),
      Math.log(s30 / 0.05),
      Math.log(s7 / s90),
      busy,
      size,
    ],
  };
}
export const N_SIZE = 8;
export const N_LEAN = 13;
export const N_RANK = 12;
export const rankInputs = (x) => [1, x.lean[4], x.lean[5], x.lean[6], x.lean[7], x.lean[8], x.lean[9], x.lean[10], x.lean[11], x.lean[12], (x.lean[5] * x.lean[1]) / 2, (x.lean[9] * x.lean[1]) / 2];
/** calm, ordinary or wild coin (its usual daily move over 30 days) */
export const calmGroup = (s30) => (s30 < 0.038 ? 0 : s30 < 0.06 ? 1 : 2);

const dot = (b, x) => {
  let s = 0;
  for (let i = 0; i < b.length; i++) s += b[i] * x[i];
  return s;
};
/** value at chance q (0-1) of 99 percentiles */
export const at = (p99, q) => {
  const x = Math.min(98, Math.max(0, q * 100 - 1));
  const i = Math.floor(x);
  return i + 1 < 99 ? p99[i] + (p99[i + 1] - p99[i]) * (x - i) : p99[i];
};
/** share of the 99 percentiles above v */
const above = (p99, v) => {
  if (v <= p99[0]) return 0.99;
  if (v >= p99[98]) return 0.01;
  let i = 0;
  while (p99[i + 1] < v) i++;
  return 1 - (i + 1 + (v - p99[i]) / Math.max(1e-12, p99[i + 1] - p99[i])) / 100;
};

/**
 * The outlook of day i: for each horizon the move (in %, from that day's close) at the chances asked for, and the
 * chance of being higher. `model` is outlookModel.json (or a copy trained only up to some past date, in the tests).
 */
export function outlook(x, model, qs = [0.1, 0.25, 0.5, 0.75, 0.9]) {
  const g = calmGroup(x.s30);
  return HORIZONS.map((h, j) => {
    const m = model.h[j];
    if (!m) return null;
    const scale = Math.exp(dot(m.size, x.size)) * Math.sqrt(h);
    const tilt = m.lean ? LEAN[j] * (dot(m.lean, x.lean) - m.mean) : 0;
    const tab = m.groups ? m.p.map((v, k) => (v + m.groups[g][k]) / 2) : m.p;
    const mid = tab[49];
    const w = WIDEN[j];
    const val = (q) => (Math.exp((mid + (at(tab, q) - mid) * w + tilt) * scale) - 1) * 100;
    return { h, q: qs.map(val), up: above(tab, mid + (-tilt - mid) / w), usual: (Math.exp(scale) - 1) * 100 };
  });
}
/** How a coin compares with the others over the next 7 / 14 / 30 / 90 days (a score to sort by, not a price). */
export const rankScores = (x, model) => {
  const r = rankInputs(x);
  return RANK_H.map((_, k) => dot(model.rank[k], r));
};

/* ---------- days that looked like today (shown as real examples, and how the user can check the engine) ---------- */
const LIKE = [4, 5, 6, 7, 8, 9, 10, 1, 3]; // of the lean inputs: 7d, 30d, 90d, 200-day avg, high, wildness, calm/wild now, Bitcoin
const LIKE_W = [0.6, 1, 1, 1, 0.8, 1.5, 0.8, 0.8, 0.8];
export const likeVector = (x) => LIKE.map((k) => x.lean[k]);
export const likeness = (a, b) => {
  let s = 0;
  for (let k = 0; k < LIKE.length; k++) {
    const d = a[k] - b[k];
    s += LIKE_W[k] * d * d;
  }
  return s;
};
export const LIKE_N = LIKE.length;
