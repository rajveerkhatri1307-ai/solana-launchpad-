// Sums of the AI Analyst's extra parts (no React, no window): every one counts what really happened in the coins'
// own daily history. Nothing here predicts; a result always says how many past cases stand behind it.
const DAY = 86400;

export const quantile = (xs, q) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const i = (a.length - 1) * q;
  const lo = Math.floor(i);
  return a[lo] + (a[Math.min(a.length - 1, lo + 1)] - a[lo]) * (i - lo);
};

/** Did a move from `now` to `target` happen within `days`, starting from each past day?
 *  hist: [[time s, high, low, close], …] oldest first. Counted on the days' real highs and lows. */
export function targetCases(hist, now, target, days) {
  if (!(now > 0) || !(target > 0) || hist.length <= days + 5) return null;
  const up = target >= now;
  const ratio = target / now;
  const n = hist.length;
  const recentFrom = n - 730;
  const out = { up, move: (ratio - 1) * 100, days, n: 0, hit: 0, ended: 0, waits: [], against: [], recentN: 0, recentHit: 0, since: hist[0][0], lastHit: null };
  for (let i = 0; i + days < n; i++) {
    const c = hist[i][3];
    if (!(c > 0)) continue;
    const goal = c * ratio;
    let worst = c;
    let at = 0;
    for (let k = 1; k <= days; k++) {
      const d = hist[i + k];
      if (up ? d[1] >= goal : d[2] <= goal) {
        at = k;
        break;
      }
      worst = up ? Math.min(worst, d[2]) : Math.max(worst, d[1]);
    }
    out.n++;
    if (i >= recentFrom) out.recentN++;
    if (at) {
      out.hit++;
      if (i >= recentFrom) out.recentHit++;
      out.waits.push(at);
      out.against.push((worst / c - 1) * 100);
      out.lastHit = hist[i + at][0];
    }
    if (up ? hist[i + days][3] >= goal : hist[i + days][3] <= goal) out.ended++;
  }
  if (!out.n) return null;
  return {
    up, move: out.move, days, n: out.n, since: out.since, lastHit: out.lastHit,
    hit: out.hit,
    share: (out.hit / out.n) * 100,
    stayed: (out.ended / out.n) * 100, // still there (or beyond) on the last day
    recentShare: out.recentN > 60 ? (out.recentHit / out.recentN) * 100 : null,
    recentN: out.recentN,
    wait: quantile(out.waits, 0.5),
    against: quantile(out.against, 0.5),
    againstBad: quantile(out.against, up ? 0.1 : 0.9),
  };
}

/** The yearly return that turns the payments into the final value (money put in on its own date). flows: [[t s, amount < 0], …] */
export function yearly(flows, endT, value) {
  if (!flows.length || !(value > 0)) return null;
  const put = flows.reduce((s, f) => s - f[1], 0);
  if (endT - flows[0][0] < 30 * DAY) return null; // a few days stretched to a year say nothing
  const at = (r) => flows.reduce((s, [t, a]) => s + a * Math.pow(1 + r, (endT - t) / (365 * DAY)), 0) + value;
  let lo = -0.9999;
  let hi = 100;
  if (at(lo) < 0 || at(hi) > 0) return value > put ? null : -100;
  for (let i = 0; i < 90; i++) {
    const m = (lo + hi) / 2;
    if (at(m) > 0) lo = m;
    else hi = m;
  }
  return ((lo + hi) / 2) * 100;
}

const ymd = (t) => {
  const d = new Date(t * 1000);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};
/** Putting `amount` rupees in every week (Monday) or month (its first day), at each day's real closing price and that
 *  day's official dollar rate. closes: [[t s, $], …], rates: [[yyyymmdd, ₹ per $], …], now: { price $, rate }. */
export function sipRun(closes, rates, { amount, every = "month", from = 0, fd = 0, now }) {
  if (!closes?.length || !rates?.length || !(amount > 0)) return null;
  let r = 0;
  let coins = 0;
  let put = 0;
  let last = null;
  let first = null;
  let low = { v: 0, t: 0 };
  let bank = 0;
  const flows = [];
  const line = [];
  for (const [t, c] of closes) {
    if (t < from || !(c > 0)) continue;
    const d = ymd(t);
    while (r + 1 < rates.length && rates[r + 1][0] <= d) r++;
    if (rates[r][0] > d) continue;
    const fx = rates[r][1];
    if (!first) first = { t, c, fx };
    const slot = every === "week" ? Math.floor((t / DAY + 3) / 7) : Math.floor(d / 100);
    if (slot !== last) {
      last = slot;
      coins += amount / fx / c;
      put += amount;
      flows.push([t, -amount]);
    }
    const value = coins * c * fx;
    line.push({ t: t * 1000, put, value });
    if (value / put - 1 < low.v) low = { v: value / put - 1, t };
  }
  if (!flows.length) return null;
  const end = Math.max(closes[closes.length - 1][0] + DAY, now?.t || 0);
  const price = now?.price > 0 ? now.price : closes[closes.length - 1][1];
  const rate = now?.rate > 0 ? now.rate : rates[rates.length - 1][1];
  const value = coins * price * rate;
  for (const [t, a] of flows) bank += -a * Math.pow(1 + fd / 100, Math.max(0, end - t) / (365 * DAY));
  const gain = value - put;
  return {
    put, value, gain, pct: (gain / put) * 100, coins, buys: flows.length, line, low: { pct: low.v * 100, t: low.t },
    avg: put / coins, // average ₹ paid per coin
    yearly: yearly(flows, end, value),
    once: (put / first.fx / first.c) * price * rate, // the same money put in on the first day
    bank,
    tax: Math.max(0, gain) * 0.312, // India: 30% on the gain + 4% cess, if everything were sold now
    from: first.t,
    end,
  };
}

/** How today's basket would have done over past stretches of `days` (its weights now, bought and left alone).
 *  closes: { id: [[t s, $], …] }, weights: { id: share of the value } */
export function basketPast(closes, weights, days, btc = null) {
  const ids = Object.keys(weights).filter((id) => closes[id]?.length > 60);
  if (!ids.length) return null;
  const maps = ids.map((id) => new Map(closes[id].map(([t, c]) => [Math.round(t / DAY), c])));
  const B = btc ? new Map(btc.map(([t, c]) => [Math.round(t / DAY), c])) : null;
  const start = Math.max(...ids.map((id) => Math.round(closes[id][0][0] / DAY)));
  const end = Math.min(...ids.map((id) => Math.round(closes[id][closes[id].length - 1][0] / DAY)));
  const tot = ids.reduce((s, id) => s + weights[id], 0) || 1;
  const list = [];
  for (let d = start; d + days <= end; d++) {
    let v = 0;
    let ok = true;
    for (let i = 0; i < ids.length; i++) {
      const a = maps[i].get(d);
      const b = maps[i].get(d + days);
      if (!(a > 0) || !(b > 0)) {
        ok = false;
        break;
      }
      v += (weights[ids[i]] / tot) * (b / a);
    }
    if (!ok) continue;
    const x = B?.get(d);
    const y = B?.get(d + days);
    list.push({ d, r: (v - 1) * 100, b: x > 0 && y > 0 ? (y / x - 1) * 100 : null });
  }
  if (list.length < 30) return null;
  const rs = list.map((x) => x.r);
  const worst = list.reduce((m, x) => (x.r < m.r ? x : m), list[0]);
  const best = list.reduce((m, x) => (x.r > m.r ? x : m), list[0]);
  const falls = list.filter((x) => x.b != null && x.b <= -15 && x.b >= -30);
  const rises = list.filter((x) => x.b != null && x.b >= 15 && x.b <= 30);
  const mid = (l) => (l.length >= 20 ? { n: l.length, mid: quantile(l.map((x) => x.r), 0.5), bad: quantile(l.map((x) => x.r), 0.1) } : null);
  return {
    days, n: list.length, since: start * DAY, up: (rs.filter((r) => r > 0).length / rs.length) * 100,
    q: [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => quantile(rs, q)),
    worst: { r: worst.r, t: worst.d * DAY }, best: { r: best.r, t: best.d * DAY },
    btcDown: mid(falls), btcUp: mid(rises), used: ids,
  };
}

/** Each coin's share of the basket's ups and downs, and how alike the coins move (daily moves, last `days` days). */
export function basketRisk(closes, weights, days = 180) {
  const ids = Object.keys(weights).filter((id) => closes[id]?.length > 40);
  if (!ids.length) return null;
  const rets = ids.map((id) => {
    const l = closes[id].slice(-days - 1);
    const m = new Map();
    for (let i = 1; i < l.length; i++) m.set(Math.round(l[i][0] / DAY), Math.log(l[i][1] / l[i - 1][1]));
    return m;
  });
  const common = [...rets[0].keys()].filter((d) => rets.every((m) => m.has(d)));
  if (common.length < 25) return null;
  const cols = rets.map((m) => common.map((d) => m.get(d)));
  const mean = cols.map((c) => c.reduce((s, v) => s + v, 0) / c.length);
  const cov = cols.map((a, i) => cols.map((b, j) => a.reduce((s, v, k) => s + (v - mean[i]) * (b[k] - mean[j]), 0) / (common.length - 1)));
  const tot = ids.reduce((s, id) => s + weights[id], 0) || 1;
  const w = ids.map((id) => weights[id] / tot);
  const each = w.map((wi, i) => wi * w.reduce((s, wj, j) => s + wj * cov[i][j], 0));
  const all = each.reduce((s, v) => s + v, 0);
  if (!(all > 0)) return null;
  let pairs = 0;
  let sum = 0;
  let most = null;
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const c = cov[i][j] / Math.sqrt(cov[i][i] * cov[j][j]);
      pairs++;
      sum += c;
      if (!most || c > most.c) most = { a: ids[i], b: ids[j], c };
    }
  return {
    days: common.length, ids,
    share: Object.fromEntries(ids.map((id, i) => [id, (each[i] / all) * 100])),
    weight: Object.fromEntries(ids.map((id, i) => [id, w[i] * 100])),
    year: Math.sqrt(all * 365) * 100,
    alike: pairs ? sum / pairs : null,
    most,
    like: 1 / w.reduce((s, v) => s + v * v, 0), // "as spread as N equal coins"
  };
}

const f1 = (x) => (x == null || !Number.isFinite(x) ? "n/a" : `${x >= 0 ? "+" : ""}${x.toFixed(1)}%`);
const SPAN = { 1: "1 day", 3: "3 days", 7: "7 days", 14: "14 days", 30: "30 days", 90: "90 days", 180: "180 days", 365: "1 year" };
/** The outlook as lines for the AI (it may use only these figures). */
export function outlookLines(o, fmt) {
  if (!o?.horizons) return "";
  const p = (q) => fmt(o.close * (1 + q / 100));
  const own = Object.fromEntries((o.own || []).map((x) => [x.h, x]));
  const rec = Object.fromEntries((o.record?.h || []).map((x) => [x.h, x]));
  const rows = o.horizons.map(
    (h) =>
      `- ${SPAN[h.h]}: 8 in 10 past cases like today ended between ${p(h.q[0])} and ${p(h.q[4])} (${f1(h.q[0])} to ${f1(h.q[4])}), half between ${p(h.q[1])} and ${p(h.q[3])}, middle case ${p(h.q[2])} (${f1(h.q[2])})${h.up != null ? `; chance of being higher ${h.up}%` : ""}${rec[h.h] ? `; on past dates this range held ${rec[h.h].in8}% of the time` : ""}${own[h.h] ? `; this coin's own past stretches of ${SPAN[h.h]} ended higher ${own[h.h].up}% of the time, middle ${f1(own[h.h].mid)} (${own[h.h].n} cases)` : ""}`
  );
  const r = o.rank || {};
  const rk = (o.record?.rank || []).map((x) => `${x.h} days: strongest fifth beat the middle coin ${x.top}% of the time, weakest fifth ${x.low}%`).join("; ");
  const like = o.like?.stat?.length
    ? `Closest past days to today in any coin's history (${o.like.n} of ${Number(o.like.looked || 0).toLocaleString("en-US")} looked at): ${o.like.stat.map((s) => `${s.h} days later ${s.up}% were higher, middle ${f1(s.mid)}, 8 in 10 between ${f1(s.lo)} and ${f1(s.hi)}`).join("; ")}.`
    : "";
  return [
    `TESTED PRICE OUTLOOK (learned from ${o.record?.coins} coins' full daily history, ${Number(o.record?.candles || 0).toLocaleString("en-US")} candles, ${o.record?.dead} of the coins no longer traded; checked on past dates it had never seen, 2020 to today). Counted from the last daily close ${fmt(o.close)}:`,
    ...rows,
    `How far to trust it: the ranges are the reliable part (they held about 8 in 10 times, as promised). Up or down is close to a coin toss: right ${rec[1]?.right}% of the time for 1 day${rec[14] ? `, ${rec[14].right}% for 14 days` : ""}.`,
    Object.keys(r).length ? `Strength rank among ${o.rankOf} big coins (1 = strongest): ${Object.entries(r).map(([h, v]) => `${h} days #${v}`).join(", ")}. In tests: ${rk}.` : "",
    like,
  ]
    .filter(Boolean)
    .join("\n");
}
