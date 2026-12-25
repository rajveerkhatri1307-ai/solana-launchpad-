// Chart Lab's searches through years of daily candles of every big coin (kept by the market brain robot):
//   twins   the days, of any coin, whose shape was closest to a coin's last days, and what really followed
//   test    one strategy on every coin at once, against simply holding each one and against random moments
// Both work coin by coin and let the server breathe in between; one job at a time, answers kept until the next day closes.
import { brainHistory } from "./marketBrain";
import { cexRow } from "./cexCoins";
import { easeLevel } from "./robots";
import { meets, mid, runStrategy } from "../lab/engine";

const S = (globalThis.__prLabBrain ||= { kept: new Map(), line: Promise.resolve(), waiting: 0, twins: 0, tests: 0, lastMs: null });
const breathe = () => new Promise((r) => setImmediate(r));
const today = () => Math.floor(Date.now() / 86400000);
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(1)));
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(2)));
const say = (text) => Object.assign(new Error(text), { say: true });
const face = (id) => {
  const c = cexRow(id);
  return { id, sym: c?.baseToken?.symbol || id.toUpperCase(), name: c?.baseToken?.name || id, img: c?.info?.imageUrl || null };
};

/** Runs one job after another; the same question asked again gets the kept answer. */
async function once(key, job) {
  const k = `${today()}:${key}`;
  const old = S.kept.get(k);
  if (old) return old;
  if (easeLevel() >= 2) throw say("The server is busy right now. Please try again in a minute.");
  if (S.waiting >= 6) throw say("Many people are searching right now. Please try again in a moment.");
  S.waiting++;
  const run = S.line.then(async () => {
    const t = Date.now();
    const out = await job();
    S.lastMs = Date.now() - t;
    return out;
  });
  S.line = run.catch(() => {});
  const p = run.finally(() => S.waiting--);
  S.kept.set(k, p);
  p.catch(() => S.kept.delete(k));
  if (S.kept.size > 150) S.kept.delete(S.kept.keys().next().value);
  return p;
}
const ready = () => {
  const h = brainHistory();
  if (h.size < 60) throw say("The coins' histories are still being read after a restart. Please try again in a few minutes.");
  return h;
};

/* ---------- twins ---------- */
const WANT = 12;
/** closes = the coin's last days, oldest first; id = its CoinGecko id when it has one. */
export function twins(id, closes) {
  const len = closes.length;
  const ahead = Math.round(len / 2);
  return once(`t:${id}:${len}:${closes[0].toPrecision(5)}:${closes[len >> 1].toPrecision(5)}`, async () => {
    const H = ready();
    S.twins++;
    // the shape: log closes around their own middle
    const x = closes.map(Math.log);
    const mx = x.reduce((a, b) => a + b, 0) / len;
    const X = Float64Array.from(x, (v) => v - mx);
    let xx = 0;
    for (const v of X) xx += v * v;
    if (!(xx > 1e-9)) throw say("This coin's price hardly moved in those days, so there is no shape to look for.");
    // a stretch counts only when it was over before these days began: nothing of today's own move is in it
    const lastEnd = today() - len - 1;
    const found = [];
    const usual = [];
    let tried = 0;
    let coins = 0;
    let k = 0;
    for (const [cid, { cols }] of H) {
      const { n, day, c } = cols;
      if (n < len + ahead + 10) continue;
      coins++;
      const L = new Float64Array(n);
      for (let i = 0; i < n; i++) L[i] = Math.log(c[i]);
      let sum = 0;
      for (let i = 0; i < len; i++) sum += L[i];
      const best = [];
      for (let s = 0; s + len + ahead <= n && day[s + len - 1] <= lastEnd; s++) {
        if (s) sum += L[s + len - 1] - L[s - 1];
        tried++;
        const e = s + len - 1;
        if (s % 5 === 0) usual.push((c[e + ahead] / c[e] - 1) * 100);
        const m = sum / len;
        let xy = 0;
        let yy = 0;
        for (let i = 0; i < len; i++) {
          const y = L[s + i] - m;
          xy += X[i] * y;
          yy += y * y;
        }
        if (!(yy > 0)) continue;
        const r = xy / Math.sqrt(xx * yy);
        const size = Math.sqrt(yy / xx);
        if (r < 0.8 || size < 0.4 || size > 2.5) continue;
        best.push([r, s]);
      }
      best.sort((a, b) => b[0] - a[0]);
      const mine = [];
      for (const [r, s] of best) {
        if (mine.some((q) => Math.abs(q.s - s) < len)) continue;
        mine.push({ cid, s, r, at: day[s + len - 1] });
        if (mine.length >= 2) break;
      }
      found.push(...mine);
      if (++k % 6 === 0) await breathe();
    }
    found.sort((a, b) => b.r - a.r);
    // coins move together: at most two from the same weeks, or one market move would be counted many times
    const keep = [];
    for (const f of found) {
      if (keep.filter((q) => Math.abs(q.at - f.at) < len * 0.75).length >= 2) continue;
      keep.push(f);
      if (keep.length >= WANT) break;
    }
    const list = keep.map((f) => {
      const { day, c } = H.get(f.cid).cols;
      const e = f.s + len - 1;
      return { ...face(f.cid), r: r2(f.r), t0: day[f.s] * 86400, t1: day[e] * 86400, path: Array.from({ length: len + ahead }, (_, i) => Number(c[f.s + i].toPrecision(6))), end: r1((c[e + ahead] / c[e] - 1) * 100) };
    });
    const U = Float64Array.from(usual).sort();
    const path = Array.from({ length: ahead + 1 }, (_, i) => (list.length ? r2(mid(list.map((t) => (t.path[len - 1 + i] / t.path[len - 1] - 1) * 100))) : 0));
    return { list, ahead, coins, tried, up: list.filter((t) => t.end > 0).length, end: r1(mid(list.map((t) => t.end))), mid: path, usual: { up: r1((U.filter((v) => v > 0).length / U.length) * 100), mid: r1(U[U.length >> 1]) } };
  });
}

/* ---------- one strategy on every coin ---------- */
const MIN_DAYS = 200;
/** A coin's days as candles; a day opens where the day before closed (these markets never shut). */
function candles({ n, day, c, h, l, v }) {
  const out = new Array(n - 1);
  for (let i = 1; i < n; i++) {
    const o = c[i - 1];
    out[i - 1] = { time: day[i] * 86400, open: o, high: Math.max(o, h[i], c[i]), low: Math.min(o, l[i], c[i]), close: c[i], volume: v[i] };
  }
  return out;
}
/** s = a checked strategy (lab/actions.js cleanStrategy) with `fee`, % each side. */
export function testEverywhere(s) {
  return once(`s:${JSON.stringify(s)}`, async () => {
    const H = ready();
    S.tests++;
    const rows = [];
    const now = [];
    const years = new Map();
    let trades = 0;
    let sum = 0;
    let won = 0;
    let days = 0;
    let first = Infinity;
    let random = 0;
    let idle = 0;
    const sign = s.side === "short" ? -1 : 1;
    const cost = 1 - (1 - (s.fee || 0) / 100) ** 2;
    for (const [id, { cols }] of H) {
      if (cols.n < MIN_DAYS) continue;
      const c = candles(cols);
      const r = runStrategy(c, s);
      await breathe();
      if (!r) continue;
      days += c.length;
      first = Math.min(first, c[0].time);
      const row = { ...face(id), n: r.trades.length, years: c.length / 365, total: r1(r.total), hold: r1(r.hold) };
      if (c[c.length - 1].time >= (today() - 2) * 86400 && meets(c, s)) now.push(row);
      if (!r.trades.length) {
        idle++;
        continue;
      }
      rows.push(row);
      // the same number of days held, at any moment of this coin's life
      const usual = new Map();
      for (const t of r.trades) {
        trades++;
        sum += t.ret;
        if (t.ret > 0) won++;
        const y = new Date(t.t0 * 1000).getUTCFullYear();
        const a = years.get(y) || { n: 0, sum: 0 };
        a.n++;
        a.sum += t.ret;
        years.set(y, a);
        const L = Math.max(1, t.i1 - t.i0);
        if (!usual.has(L)) {
          let m = 0;
          let k = 0;
          for (let i = 0; i + L < c.length; i++) (m += c[i + L].close / c[i].close - 1), k++;
          usual.set(L, k ? (m / k) * 100 : 0);
        }
        random += sign * usual.get(L) - cost * 100;
      }
    }
    const best = [...rows].sort((a, b) => b.total - a.total);
    const max = now.sort((a, b) => b.years - a.years).slice(0, 12);
    return {
      coins: rows.length,
      idle,
      beat: rows.filter((r) => r.total > r.hold).length,
      won: rows.filter((r) => r.total > 0).length,
      mid: r1(mid(rows.map((r) => r.total))),
      midHold: r1(mid(rows.map((r) => r.hold))),
      trades,
      trade: trades ? r2(sum / trades) : null,
      random: trades ? r2(random / trades) : null,
      winRate: trades ? r1((won / trades) * 100) : null,
      years: [...years].sort((a, b) => a[0] - b[0]).map(([y, a]) => ({ y, n: a.n, avg: r2(a.sum / a.n) })),
      now: max,
      nowMore: Math.max(0, now.length - max.length),
      best: best.slice(0, 5),
      worst: best.slice(-5).reverse(),
      since: Number.isFinite(first) ? new Date(first * 1000).getUTCFullYear() : null,
      days,
    };
  });
}
export const labBrainStatus = () => ({ coins: brainHistory().size, twins: S.twins, tests: S.tests, lastMs: S.lastMs, waiting: S.waiting, kept: S.kept.size });
