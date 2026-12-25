// Market statistics for Pro Hub's Market pages, worked out here from the market brain's daily candles (years of the
// ~280 biggest coins, api/marketBrain.js) with the live price as today's. Nothing is estimated; every pack says how
// many coins and days it was made from. Packs (route /api/hub-stats?k=…):
//   health   the whole market day by day: coins above their averages, risers and fallers, new highs and lows, money in
//            risers, altcoin season, the typical coin, how much coins move alike, how wild days are, and what followed
//   coins    one row per coin: records, strength against Bitcoin, risk, levels
//   months   best and worst coin of each month, and whether last month's winners kept winning
//   pairs    coins that move alike, and pairs that came apart
//   season   each coin's own record in this calendar month and the next
//   btc      Bitcoin's daily price since August 2010 (Blockchain.com until 16 Aug 2017, Binance after)
// Today's biggest coins are measured: coins that died are not among them, so the far past looks better than it was.
import { registerRobot, beat, easeLevel } from "./robots";
import { cexRow, cexFacts } from "./cexCoins";
import { brainHistory, brainRows } from "./marketBrain";
import EARLY from "./btcEarly.json";

const DAY = 86400000;
const S = (globalThis.__prStats ||= { on: false, busy: false, packs: {}, asked: {}, took: {} });
const today = () => Math.floor(Date.now() / DAY);
const breathe = () => new Promise((r) => setImmediate(r));
const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const rd = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
const sig = (v) => (v > 0 ? Number(v.toPrecision(6)) : null);
const pc = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/* ---------- the whole market, day by day ---------- */
const SHOW = 1100; // days sent to the browser
async function health() {
  const h = brainHistory();
  const btc = h.get("bitcoin")?.cols;
  if (!btc || h.size < 60) throw new Error("the candles are still being read");
  const d0 = btc.day[0];
  const N = btc.day[btc.n - 1] - d0 + 1;
  const mk = () => new Float64Array(N);
  const Z = { n: mk(), up: mk(), eq: mk(), eqN: mk(), upV: mk(), allV: mk(), n20: mk(), o20: mk(), n50: mk(), o50: mk(), n200: mk(), o200: mk(), hi: mk(), lo: mk(), nY: mk(), crash: mk(), s90: mk(), s90N: mk(), big: mk(), bigN: mk(), small: mk(), smallN: mk() };
  const bRet = new Float64Array(N).fill(NaN);
  const b90 = new Float64Array(N).fill(NaN);
  for (let i = 1; i < btc.n; i++) bRet[btc.day[i] - d0] = Math.log(btc.c[i] / btc.c[i - 1]);
  for (let i = 90; i < btc.n; i++) b90[btc.day[i] - d0] = btc.c[i] / btc.c[i - 90];
  const sds = []; // per coin: its 30-day usual move each day
  const cors = [];
  const rank = new Map(brainRows().map((r, i) => [r.id, i]));
  let k = 0;
  for (const [id, x] of h) {
    const { n, day, c, h: hi, l: lo, v } = x.cols;
    let s20 = 0;
    let s50 = 0;
    let s200 = 0;
    const sd = new Float32Array(N).fill(NaN);
    const co = new Float32Array(N).fill(NaN);
    let sq = 0;
    // sliding highs and lows of the year before, by a queue of candidates
    const qh = [];
    const ql = [];
    let hh = 0;
    let lh = 0;
    const top50 = (rank.get(id) ?? 999) < 50 && id !== "bitcoin";
    const large = (rank.get(id) ?? 999) < 30;
    // running sums for the 30-day correlation with Bitcoin
    let sx = 0;
    let sy = 0;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
      const t = day[i] - d0;
      s20 += c[i] - (i >= 20 ? c[i - 20] : 0);
      s50 += c[i] - (i >= 50 ? c[i - 50] : 0);
      s200 += c[i] - (i >= 200 ? c[i - 200] : 0);
      const ok = t >= 0 && t < N;
      if (i) {
        const r = Math.log(c[i] / c[i - 1]);
        sq += r * r;
        if (i > 30) sq -= Math.log(c[i - 30] / c[i - 31]) ** 2;
        const b = ok ? bRet[t] : NaN;
        const old = i > 30 ? [bRet[day[i - 30] - d0], Math.log(c[i - 30] / c[i - 31])] : null;
        if (Number.isFinite(b)) ((sx += b), (sy += r), (sxy += b * r), (sxx += b * b), (syy += r * r));
        if (old && Number.isFinite(old[0])) ((sx -= old[0]), (sy -= old[1]), (sxy -= old[0] * old[1]), (sxx -= old[0] ** 2), (syy -= old[1] ** 2));
        if (ok) {
          Z.n[t]++;
          if (c[i] > c[i - 1]) Z.up[t]++;
          if (c[i] <= c[i - 1] * 0.9) Z.crash[t]++;
          Z.allV[t] += v[i];
          if (c[i] > c[i - 1]) Z.upV[t] += v[i];
          if (i >= 30) {
            sd[t] = Math.sqrt(Math.max(0, sq) / 30);
            const vx = sxx - (sx * sx) / 30;
            const vy = syy - (sy * sy) / 30;
            if (id !== "bitcoin" && vx > 0 && vy > 0) co[t] = (sxy - (sx * sy) / 30) / Math.sqrt(vx * vy);
          }
        }
      }
      if (ok) {
        if (i >= 19) (Z.n20[t]++, c[i] > s20 / 20 && Z.o20[t]++);
        if (i >= 49) (Z.n50[t]++, c[i] > s50 / 50 && Z.o50[t]++);
        if (i >= 199) (Z.n200[t]++, c[i] > s200 / 200 && Z.o200[t]++);
        if (i >= 365) {
          Z.nY[t]++;
          while (hh < qh.length && qh[hh] < i - 365) hh++;
          while (lh < ql.length && ql[lh] < i - 365) lh++;
          if (hi[i] > hi[qh[hh]]) Z.hi[t]++;
          if (lo[i] < lo[ql[lh]]) Z.lo[t]++;
        }
        if (i >= 90 && top50 && Number.isFinite(b90[t])) (Z.s90N[t]++, c[i] / c[i - 90] > b90[t] && Z.s90[t]++);
        if (i >= 30) {
          const m = c[i] / c[i - 30] - 1;
          if (large) ((Z.big[t] += m), Z.bigN[t]++);
          else ((Z.small[t] += m), Z.smallN[t]++);
        }
      }
      while (qh.length > hh && hi[qh[qh.length - 1]] <= hi[i]) qh.pop();
      while (ql.length > lh && lo[ql[ql.length - 1]] >= lo[i]) ql.pop();
      qh.push(i);
      ql.push(i);
    }
    sds.push(sd);
    if (id !== "bitcoin") cors.push(co);
    if (++k % 8 === 0) await breathe();
  }
  // the middle coin's 30-day change on every day
  const mid30 = new Float64Array(N).fill(NaN);
  const lists = Array.from({ length: N }, () => []);
  k = 0;
  for (const x of h.values()) {
    const { n, day, c } = x.cols;
    for (let i = 30; i < n; i++) {
      const t = day[i] - d0;
      if (t >= 0 && t < N) lists[t].push(c[i] / c[i - 30] - 1);
    }
    if (++k % 20 === 0) await breathe();
  }
  for (let t = 0; t < N; t++) if (lists[t].length >= 20) mid30[t] = median(lists[t]) * 100;
  await breathe();
  // the middle coin of those already trading on the first day, that day = 100: over 90 days, a year, three years
  const typical = (days) => {
    const f = N - 1 - days;
    const of = [];
    for (const x of h.values()) {
      const i0 = f - (x.cols.day[0] - d0);
      if (i0 < 0 || x.cols.day[i0] !== d0 + f || x.cols.n - 1 - i0 < days) continue;
      of.push([x.cols.c, i0]);
    }
    if (of.length < 20) return null;
    const step = days > 400 ? 7 : days > 100 ? 2 : 1;
    const out = [];
    for (let q = 0; q <= days; q = q === days ? days + 1 : Math.min(days, q + step)) {
      const b = btcAt.get(f + q);
      out.push([d0 + f + q, rd(median(of.map(([c, i0]) => c[i0 + q] / c[i0])) * 100, 1), b ? rd((b / btcAt.get(f)) * 100, 1) : null]);
    }
    return { n: of.length, l: out };
  };
  const at = (arrs, t) => {
    const l = [];
    for (const a of arrs) if (Number.isFinite(a[t])) l.push(a[t]);
    return l.length >= 20 ? median(l) : null;
  };
  const share = (a, b, t, min = 20) => (b[t] >= min ? (a[t] / b[t]) * 100 : null);
  const from = Math.max(0, N - SHOW);
  const col = (f, d = 1) => Array.from({ length: N - from }, (_, i) => rd(f(from + i), d));
  const o50 = Array.from({ length: N }, (_, t) => share(Z.o50, Z.n50, t));
  // risers minus fallers, added up
  const btcAt = new Map(Array.from(btc.day, (d, i) => [d - d0, btc.c[i]]));
  let ad = 0;
  const adLine = [];
  for (let t = from; t < N; t++) {
    ad += Z.up[t] - (Z.n[t] - Z.up[t]);
    adLine.push(ad);
  }
  // what followed days with about as many coins above their 50-day average as today
  const now50 = o50[N - 1];
  const after = [];
  if (now50 != null) {
    let last = -99;
    for (let t = 0; t + 30 < N; t++) {
      if (o50[t] == null || Z.n50[t] < 40 || Math.abs(o50[t] - now50) > 5 || t - last < 7) continue;
      const a = btcAt.get(t);
      const row = { day: d0 + t, s: rd(o50[t], 0), r: [7, 30, 90].map((q) => (btcAt.get(t + q) ? rd(pc(btcAt.get(t + q), a), 1) : null)) };
      row.typ = rd(mid30[t + 30], 1);
      after.push(row);
      last = t;
    }
  }
  const stat = (l) => {
    const a = l.filter((v) => v != null).sort((x, y) => x - y);
    return a.length >= 10 ? { n: a.length, up: Math.round((a.filter((v) => v > 0).length / a.length) * 100), mid: rd(median(a), 1), lo: rd(a[Math.floor(a.length * 0.1)], 1), hi: rd(a[Math.floor(a.length * 0.9)], 1) } : null;
  };
  // every level of the 50-day share and what the next 30 days brought Bitcoin
  const steps = Array.from({ length: 10 }, (_, b) => {
    const l = [];
    for (let t = 0; t + 30 < N; t++) if (o50[t] != null && Z.n50[t] >= 40 && Math.min(9, Math.floor(o50[t] / 10)) === b && btcAt.get(t) && btcAt.get(t + 30)) l.push(pc(btcAt.get(t + 30), btcAt.get(t)));
    const s = stat(l);
    return s ? { b: b * 10, ...s } : { b: b * 10, n: l.length };
  });
  const T = N - 1;
  const ten = (a, b) => {
    let x = 0;
    let y = 0;
    for (let t = T - 9; t <= T; t++) ((x += a[t]), (y += b[t]));
    return y > 0 ? (x / y) * 100 : null;
  };
  let hiN = 0;
  let loN = 0;
  for (let t = T - 6; t <= T; t++) ((hiN += Z.hi[t]), (loN += Z.lo[t]));
  const rows = brainRows();
  const up30 = rows.filter((r) => r.m30 != null);
  const parts = [
    ["Coins above their 50-day average", now50],
    ["Coins above their 200-day average", share(Z.o200, Z.n200, T)],
    ["Coins higher than 30 days ago", up30.length ? (up30.filter((r) => r.m30 > 0).length / up30.length) * 100 : null],
    ["Risers among all coins, last 10 days", ten(Z.up, Z.n)],
    ["Money traded in rising coins, last 10 days", ten(Z.upV, Z.allV)],
    ["New 1-year highs against new lows, last 7 days", hiN + loN >= 3 ? (hiN / (hiN + loN)) * 100 : null],
  ].map(([name, v]) => ({ name, v: rd(v, 0) }));
  const known = parts.filter((p) => p.v != null);
  return {
    day0: d0 + from,
    coins: h.size,
    counted: Z.n[T],
    since: d0,
    a20: col((t) => share(Z.o20, Z.n20, t)),
    a50: col((t) => o50[t]),
    a200: col((t) => share(Z.o200, Z.n200, t)),
    up: col((t) => share(Z.up, Z.n, t)),
    ad: adLine,
    hi: col((t) => (Z.nY[t] >= 20 ? Z.hi[t] : null), 0),
    lo: col((t) => (Z.nY[t] >= 20 ? Z.lo[t] : null), 0),
    upV: col((t) => share(Z.upV, Z.allV, t, 1)),
    crash: col((t) => share(Z.crash, Z.n, t)),
    season: col((t) => share(Z.s90, Z.s90N, t, 15), 0),
    big: col((t) => (Z.bigN[t] >= 10 ? (Z.big[t] / Z.bigN[t]) * 100 : null)),
    small: col((t) => (Z.smallN[t] >= 20 ? (Z.small[t] / Z.smallN[t]) * 100 : null)),
    typical: { 90: typical(90), 365: typical(365), 1095: typical(1095) },
    btc: Array.from({ length: N - from }, (_, i) => sig(btcAt.get(from + i))),
    alike: col((t) => at(cors, t), 2),
    wild: col((t) => {
      const m = at(sds, t);
      return m == null ? null : m * 100;
    }, 2),
    now50: rd(now50, 0),
    after: { n: after.length, stat: [0, 1, 2].map((q) => stat(after.map((r) => r.r[q]))), typ: stat(after.map((r) => r.typ)), last: after.slice(-5).reverse() },
    steps,
    score: known.length >= 4 ? Math.round(mean(known.map((p) => p.v))) : null,
    parts,
  };
}

/* ---------- one row per coin ---------- */
function coinRow(r, cols, btc, bi) {
  const { n, day, c, h: hi, l: lo, v } = cols;
  const p = r.p;
  const N = n + 1;
  const C = new Float64Array(N);
  C.set(c);
  C[n] = p; // today, live
  const o = { id: r.id, sym: r.sym, name: r.name, img: r.img, live: r.live, p, h24: r.h24, mcap: r.mcap, vol: r.vol, m7: r.m7, m30: r.m30, m90: r.m90, y1: r.y1, days: n };
  /* records */
  if (r.h24 != null && n > 60) {
    let k = 0;
    while (k < n - 1 && (r.h24 > 0 ? pc(c[n - 1 - k], c[n - 2 - k]) < r.h24 : pc(c[n - 1 - k], c[n - 2 - k]) > r.h24)) k++;
    o.since = k; // no day as strong (or as weak) for this many days
    o.sinceAll = k >= n - 1;
    // what followed this coin's own days of at least such a move
    const a1 = [];
    const a7 = [];
    if (Math.abs(r.h24) >= 1)
      for (let i = 1; i < n; i++) {
        const m = pc(c[i], c[i - 1]);
        if (r.h24 > 0 ? m < r.h24 : m > r.h24) continue;
        if (i + 1 < n) a1.push(pc(c[i + 1], c[i]));
        if (i + 7 < n) a7.push(pc(c[i + 7], c[i]));
      }
    if (a7.length >= 12) o.aft = [a7.length, Math.round((a1.filter((x) => x > 0).length / a1.length) * 100), rd(median(a1), 1), Math.round((a7.filter((x) => x > 0).length / a7.length) * 100), rd(median(a7), 1)];
  }
  let run = 0;
  let bestUp = 0;
  let bestDown = 0;
  for (let i = 1; i < n; i++) {
    const s = Math.sign(c[i] - c[i - 1]);
    run = s && Math.sign(run) === s ? run + s : s;
    if (run > bestUp) bestUp = run;
    if (run < bestDown) bestDown = run;
  }
  let bd = null;
  let wd = null;
  for (let i = Math.max(1, n - 30); i < n; i++) {
    const m = pc(c[i], c[i - 1]);
    if (!bd || m > bd[0]) bd = [rd(m, 1), day[i]];
    if (!wd || m < wd[0]) wd = [rd(m, 1), day[i]];
  }
  o.best = bd;
  o.worst = wd;
  o.streak = r.streak;
  o.recUp = bestUp;
  o.recDown = -bestDown;
  let k = 1;
  while (k < n && v[n - 1 - k] < v[n - 1]) k++;
  o.volD = k - 1 >= 14 ? k - 1 : 0; // days without a busier day
  o.volx = r.volx;
  // the 30-day usual move: how long since it was calmer, or wilder
  const lr = (i) => Math.log(C[i] / C[i - 1]);
  if (N > 62) {
    let s = 0;
    for (let i = N - 30; i < N; i++) s += lr(i) ** 2;
    const now = s;
    let calm = 0;
    let wild = 0;
    let goC = true;
    let goW = true;
    for (let e = N - 1; e > 30 && (goC || goW); e--) {
      s += lr(e - 30) ** 2 - lr(e) ** 2;
      if (goC) (s > now ? calm++ : (goC = false));
      if (goW) (s < now ? wild++ : (goW = false));
    }
    o.calm = calm;
    o.wild = wild;
    o.move = rd(Math.sqrt(now / 30) * 100, 2);
  }
  const rg = (i) => (hi[i] - lo[i]) / c[i];
  let nr = 1;
  while (nr < n && rg(n - 1 - nr) > rg(n - 1)) nr++;
  o.tight = nr - 1 >= 7 ? nr - 1 : 0;
  const f = cexFacts(r.id);
  if (f?.athUsd > 0) {
    o.ath = rd(Math.min(0, pc(p, Math.max(f.athUsd, p))), 1);
    o.athAt = p >= f.athUsd ? Date.now() : f.athAt;
  }
  if (r.a50 != null && n > 260) {
    // how far from the 50-day average, against every day this coin has had
    let s = 0;
    let more = 0;
    let all = 0;
    for (let i = 0; i < n; i++) {
      s += c[i] - (i >= 50 ? c[i - 50] : 0);
      if (i < 49) continue;
      all++;
      if (c[i] / (s / 50) - 1 < r.a50 / 100) more++;
    }
    o.str = Math.round((more / all) * 100);
    o.a50 = r.a50;
  }
  /* strength against Bitcoin */
  if (r.id !== "bitcoin" && n > 125) {
    const bAt = (d) => (d >= today() ? btc.live : btc.c[bi.get(d)]);
    const ratio = [];
    for (let i = N - 105; i < N; i++) ratio.push(C[i] / (i === n ? btc.live : bAt(day[i])));
    if (ratio.every((x) => x > 0)) {
      const rel = (e) => (ratio[e] / mean(ratio.slice(e - 89, e + 1)) - 1) * 100;
      const T = ratio.length - 1;
      o.rs = [rd(rel(T), 1), rd(rel(T) - rel(T - 7), 1), rd(rel(T - 7), 1), rd(rel(T - 14), 1)];
      const xs = [];
      const ys = [];
      for (let i = n - 90; i < n; i++) {
        const b = bi.get(day[i]);
        if (b > 0) (xs.push(Math.log(btc.c[b] / btc.c[b - 1])), ys.push(Math.log(c[i] / c[i - 1])));
      }
      const mx = mean(xs);
      const my = mean(ys);
      let xy = 0;
      let xx = 0;
      let yy = 0;
      let uX = 0;
      let uY = 0;
      let dX = 0;
      let dY = 0;
      for (let i = 0; i < xs.length; i++) {
        xy += (xs[i] - mx) * (ys[i] - my);
        xx += (xs[i] - mx) ** 2;
        yy += (ys[i] - my) ** 2;
        if (xs[i] > 0) ((uX += xs[i]), (uY += ys[i]));
        else ((dX += xs[i]), (dY += ys[i]));
      }
      if (xs.length >= 80 && xx > 0 && yy > 0) {
        o.beta = rd(xy / xx, 2);
        o.cor = rd(xy / Math.sqrt(xx * yy), 2);
        o.upc = rd((uY / uX) * 100, 0);
        o.dnc = rd((dY / dX) * 100, 0);
      }
    }
  }
  if (n > 91) {
    // how straight the last 90 days were: 1 = a steady line
    const Y = Array.from({ length: 91 }, (_, i) => Math.log(C[N - 91 + i]));
    const my = mean(Y);
    let xy = 0;
    let xx = 0;
    let yy = 0;
    Y.forEach((y, i) => ((xy += (i - 45) * (y - my)), (xx += (i - 45) ** 2), (yy += (y - my) ** 2)));
    o.r2 = yy > 0 ? rd((xy * xy) / (xx * yy), 2) : null;
    let s2 = 0;
    for (let i = N - 90; i < N; i++) s2 += lr(i) ** 2;
    o.vol90 = rd(Math.sqrt(s2 / 90) * 100, 2);
    let top = 0;
    let dd = 0;
    for (let i = N - 91; i < N; i++) ((top = Math.max(top, C[i])), (dd = Math.min(dd, C[i] / top - 1)));
    o.dd90 = rd(dd * 100, 1);
    o.r30was = rd(pc(C[N - 8], C[N - 38]), 1); // the 30-day change a week ago
  }
  /* levels */
  const maxH = (q) => (n >= q ? Math.max(...hi.subarray(n - q)) : null);
  const minL = (q) => (n >= q ? Math.min(...lo.subarray(n - q)) : null);
  const H365 = maxH(Math.min(n, 365));
  const L365 = minL(Math.min(n, 365));
  o.hi1 = Math.max(H365, p);
  o.lo1 = Math.min(L365, p);
  const H20 = maxH(20);
  const L20 = minL(20);
  const H55 = maxH(55);
  const L55 = minL(55);
  o.brk = n >= 365 && p > H365 ? 365 : H55 && p > H55 ? 55 : H20 && p > H20 ? 20 : 0;
  o.brd = n >= 365 && p < L365 ? 365 : L55 && p < L55 ? 55 : L20 && p < L20 ? 20 : 0;
  o.h55 = H55 && rd(pc(H55, p), 1); // the rise still needed to pass the 55-day high
  o.l55 = L55 && rd(pc(L55, p), 1);
  // price crossing its 50-day average in the last 3 days
  if (N > 54) {
    const side = (e) => {
      let s = 0;
      for (let i = e - 49; i <= e; i++) s += C[i];
      return Math.sign(C[e] - s / 50);
    };
    const a = side(N - 1);
    for (let q = 1; q <= 3 && !o.x50; q++) if (side(N - 1 - q) === -a) o.x50 = a * q;
  }
  // how narrow the 20-day band is, and since when it wasn't narrower
  if (n > 40) {
    const w = (e) => {
      let s = 0;
      for (let i = e - 19; i <= e; i++) s += C[i];
      const m = s / 20;
      let q = 0;
      for (let i = e - 19; i <= e; i++) q += (C[i] - m) ** 2;
      return (4 * Math.sqrt(q / 20)) / m;
    };
    const now = w(N - 1);
    let d = 0;
    for (let e = N - 2; e >= Math.max(19, N - 400) && w(e) > now; e--) d++;
    o.sq = d;
    o.bw = rd(now * 100, 1);
  }
  let tr = 0;
  for (let i = n - 14; i < n; i++) tr += Math.max(hi[i], c[i - 1]) / Math.min(lo[i], c[i - 1]) - 1;
  o.atr = n > 20 ? rd((tr / 14) * 100, 1) : null;
  if (f?.high > 0 && f?.low > 0 && f.high >= f.low) o.rng = rd((Math.max(f.high, p) / Math.min(f.low, p) - 1) * 100, 1);
  // yesterday's candle, for pivot prices
  o.y = [rd(hi[n - 1], 10), rd(lo[n - 1], 10), rd(c[n - 1], 10)];
  return o;
}
async function coins() {
  const h = brainHistory();
  const b = h.get("bitcoin")?.cols;
  const live = num(cexRow("bitcoin")?.priceUsd);
  const rows = brainRows();
  if (!b || !(live > 0) || rows.length < 40) throw new Error("the candles are still being read");
  const btc = { c: b.c, live };
  const bi = new Map(Array.from(b.day, (d, i) => [d, i]));
  const out = [];
  let k = 0;
  for (const r of rows) {
    const cols = h.get(r.id)?.cols;
    if (cols) out.push(coinRow(r, cols, btc, bi));
    if (++k % 10 === 0) await breathe();
  }
  return { rows: out };
}

/* ---------- months ---------- */
const ymOf = (d) => {
  const x = new Date(d * DAY);
  return x.getUTCFullYear() * 12 + x.getUTCMonth();
};
/** A coin's closes at the end of each month: Map(month -> close); `whole` only months it traded from start to end. */
function monthCloses(cols) {
  const m = new Map();
  for (let i = 0; i < cols.n; i++) m.set(ymOf(cols.day[i]), cols.c[i]);
  return m;
}
async function months() {
  const h = brainHistory();
  if (h.size < 60) throw new Error("the candles are still being read");
  const info = new Map(brainRows().map((r) => [r.id, r]));
  const now = ymOf(today());
  const by = new Map();
  const mc = new Map();
  for (const [id, x] of h) mc.set(id, monthCloses(x.cols));
  await breathe();
  for (const [id, m] of mc) {
    for (const [ym, close] of m) {
      const was = m.get(ym - 1);
      if (!was || !info.has(id)) continue;
      const cl = ym === now ? info.get(id).p : close;
      if (!by.has(ym)) by.set(ym, []);
      by.get(ym).push([id, pc(cl, was)]);
    }
  }
  const face = ([id, v]) => ({ id, sym: info.get(id).sym, img: info.get(id).img, v: rd(v, 1) });
  const list = [];
  for (let ym = now; ym > now - 25; ym--) {
    const l = (by.get(ym) || []).sort((a, b) => b[1] - a[1]);
    if (l.length < 30) continue;
    list.push({ y: Math.floor(ym / 12), m: ym % 12, n: l.length, best: l.slice(0, 3).map(face), worst: l.slice(-3).reverse().map(face), mid: rd(median(l.map((x) => x[1])), 1), up: Math.round((l.filter((x) => x[1] > 0).length / l.length) * 100), btc: rd(l.find((x) => x[0] === "bitcoin")?.[1], 1), now: ym === now });
  }
  // do last month's winners keep winning? every whole month since there are 60 coins to rank
  const test = [];
  for (const ym of [...by.keys()].sort((a, b) => a - b)) {
    const l = by.get(ym);
    const next = new Map(by.get(ym + 1) || []);
    if (ym + 1 >= now || l.length < 60 || !next.size) continue;
    const s = l.filter((x) => next.has(x[0])).sort((a, b) => b[1] - a[1]);
    const q = Math.floor(s.length / 5);
    const of = (a) => median(a.map((x) => next.get(x[0])));
    test.push({ y: Math.floor((ym + 1) / 12), m: (ym + 1) % 12, top: rd(of(s.slice(0, q)), 1), low: rd(of(s.slice(-q)), 1), all: rd(of(s), 1) });
  }
  const win = (a, b) => (test.length ? Math.round((test.filter((t) => t[a] > t[b]).length / test.length) * 100) : null);
  return { list, test: { n: test.length, from: test[0] ? [test[0].y, test[0].m] : null, topBeats: win("top", "all"), lowBeats: win("low", "all"), top: rd(median(test.map((t) => t.top)), 1), all: rd(median(test.map((t) => t.all)), 1), low: rd(median(test.map((t) => t.low)), 1), last: test.slice(-24) } };
}
/** How each coin did in this calendar month and the next one, every year it traded the whole month. */
async function season() {
  const h = brainHistory();
  if (h.size < 60) throw new Error("the candles are still being read");
  const info = new Map(brainRows().map((r) => [r.id, r]));
  const now = ymOf(today());
  const pick = (cal) => {
    const out = [];
    for (const [id, x] of h) {
      const r = info.get(id);
      if (!r) continue;
      const m = monthCloses(x.cols);
      const l = [];
      for (const ym of m.keys()) if (ym % 12 === cal && ym < now && m.get(ym - 1)) l.push([Math.floor(ym / 12), pc(m.get(ym), m.get(ym - 1))]);
      if (l.length < 4) continue;
      const v = l.map((q) => q[1]);
      out.push({ id, sym: r.sym, name: r.name, img: r.img, n: l.length, up: v.filter((q) => q > 0).length, mid: rd(median(v), 1), l: l.sort((a, b) => a[0] - b[0]).map((q) => [q[0], rd(q[1], 0)]) });
    }
    return out.sort((a, b) => b.up / b.n - a.up / a.n || b.mid - a.mid);
  };
  const a = pick(now % 12);
  await breathe();
  const b = pick((now + 1) % 12);
  const trim = (l) => ({ n: l.length, best: l.slice(0, 12), worst: l.slice(-6).reverse(), up: l.length ? Math.round((l.filter((x) => x.mid > 0).length / l.length) * 100) : null });
  return { month: now % 12, this: trim(a), next: trim(b) };
}

/* ---------- pairs ---------- */
async function pairs() {
  const h = brainHistory();
  const rows = brainRows().filter((r) => (r.vol || 0) >= 3e6 && (h.get(r.id)?.cols.n || 0) >= 370).slice(0, 110);
  if (rows.length < 30) throw new Error("the candles are still being read");
  const end = today() - 1;
  const D = 365;
  // daily moves of the last year in one frame of days (0 where a day is missing: those coins are left out)
  const S1 = [];
  for (const r of rows) {
    const { n, day, c } = h.get(r.id).cols;
    if (day[n - 1] < end - 1) continue;
    const e = day[n - 1];
    const m = new Float64Array(D).fill(NaN);
    const p = new Float64Array(D).fill(NaN);
    for (let i = Math.max(1, n - D - 3); i < n; i++) {
      const t = D - 1 - (end - day[i]);
      if (t >= 0) ((m[t] = Math.log(c[i] / c[i - 1])), (p[t] = Math.log(c[i])));
    }
    if (e !== end) continue;
    let miss = 0;
    for (const x of m) if (!Number.isFinite(x)) miss++;
    if (miss > 2) continue;
    S1.push({ r, m, p });
  }
  await breathe();
  const norm = (x, from) => {
    const a = x.m.slice(from).map((v) => (Number.isFinite(v) ? v : 0));
    const mu = mean([...a]);
    let s = 0;
    for (let i = 0; i < a.length; i++) ((a[i] -= mu), (s += a[i] * a[i]));
    const q = Math.sqrt(s) || 1;
    for (let i = 0; i < a.length; i++) a[i] /= q;
    return a;
  };
  const Q = S1.map((x) => norm(x, D - 90));
  const Y = S1.map((x) => norm(x, 0));
  const dot = (a, b) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  };
  const face = (x) => ({ id: x.r.id, sym: x.r.sym, img: x.r.img, m30: x.r.m30 });
  const twins = [];
  const split = [];
  for (let i = 0; i < S1.length; i++) {
    for (let j = i + 1; j < S1.length; j++) {
      const c90 = dot(Q[i], Q[j]);
      if (c90 >= 0.8) twins.push({ a: i, b: j, c: c90 });
      const c1 = dot(Y[i], Y[j]);
      if (c1 < 0.78) continue;
      // the gap between the two prices against its own last 90 days
      const g = [];
      for (let t = D - 90; t < D; t++) if (Number.isFinite(S1[i].p[t]) && Number.isFinite(S1[j].p[t])) g.push(S1[i].p[t] - S1[j].p[t]);
      const live = Math.log(S1[i].r.p) - Math.log(S1[j].r.p);
      const mu = mean(g);
      const sd = Math.sqrt(mean(g.map((v) => (v - mu) ** 2)));
      const z = sd > 0 ? (live - mu) / sd : 0;
      if (Math.abs(z) >= 1.8) split.push({ a: i, b: j, c: c1, z, gap: (Math.exp(live - mu) - 1) * 100 });
    }
    if (i % 10 === 0) await breathe();
  }
  const say = (x) => ({ a: face(S1[x.a]), b: face(S1[x.b]), c: rd(x.c, 2), ...(x.z != null ? { z: rd(x.z, 1), gap: rd(x.gap, 1) } : {}) });
  return { coins: S1.length, twins: twins.sort((a, b) => b.c - a.c).slice(0, 14).map(say), split: split.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 14).map(say) };
}

/* ---------- Bitcoin since 2010 ---------- */
export function bitcoinDays() {
  const h = brainHistory().get("bitcoin")?.cols;
  const from = EARLY.from;
  const c = EARLY.c.slice();
  if (!h) return null;
  for (let i = 0; i < h.n; i++) {
    const at = h.day[i] - from;
    if (at < c.length) continue; // Binance's first days: the longer record is kept
    while (c.length < at) c.push(null); // a day nobody has: left empty
    c.push(Number(h.c[i].toPrecision(6)));
  }
  return { from, c };
}
async function btc() {
  const d = bitcoinDays();
  if (!d || d.c.length < 5000) throw new Error("the candles are still being read");
  return { ...d, p: num(cexRow("bitcoin")?.priceUsd), supply: cexFacts("bitcoin")?.supply || null };
}

/* ---------- kept ready ---------- */
// kind -> [maker, made again after (ms) while someone looks]
const KINDS = { health: [health, 15 * 60000], coins: [coins, 90000], months: [months, 30 * 60000], season: [season, 6 * 3600000], pairs: [pairs, 60 * 60000], btc: [btc, 60 * 60000] };
const jobs = new Map();
const sizeNow = () => brainHistory(true).size + brainRows().length;
function make(kind) {
  if (!jobs.has(kind)) {
    const t0 = Date.now();
    jobs.set(
      kind,
      KINDS[kind][0]()
        .then((v) => {
          S.packs[kind] = { at: Date.now(), day: today(), size: sizeNow(), ...v };
          S.took[kind] = Date.now() - t0;
          return S.packs[kind];
        })
        .catch((e) => ({ error: String(e?.message || e).slice(0, 120) }))
        .finally(() => jobs.delete(kind))
    );
  }
  return jobs.get(kind);
}
/** Is the kept pack out of date? A new day, many more coins read since, or its time is up. */
const old = (kind) => {
  const p = S.packs[kind];
  return !p || p.day !== today() || sizeNow() > p.size * 1.1 || Date.now() - p.at > KINDS[kind][1];
};
export async function hubStats(kinds) {
  const out = {};
  for (const k of kinds.filter((x) => KINDS[x]).slice(0, 6)) {
    S.asked[k] = Date.now();
    const p = S.packs[k];
    // yesterday's figures are shown at once while today's are made
    if (p && old(k)) make(k);
    out[k] = p || (await Promise.race([make(k), new Promise((r) => setTimeout(() => r({ error: "Working it out now…" }), 9000))]));
  }
  return out;
}
let turn = 0;
async function tick() {
  if (S.busy || easeLevel() >= 2) return;
  S.busy = true;
  try {
    const names = Object.keys(KINDS);
    // one pack a turn: those people look at, and the first copy of each so nobody waits
    for (let i = 0; i < names.length; i++) {
      const k = names[(turn + i) % names.length];
      const seen = Date.now() - (S.asked[k] || 0) < 10 * 60000;
      if ((!S.packs[k] && brainHistory(true).size >= 100) || (seen && old(k)) || (S.packs[k] && Date.now() - S.packs[k].at > 6 * 3600000)) {
        turn = (turn + i + 1) % names.length;
        await make(k);
        break;
      }
    }
    beat("stats");
  } catch (e) {
    beat("stats", e);
  } finally {
    S.busy = false;
  }
}
const TICK_MS = 15000;
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  if (S.timer) clearInterval(S.timer);
  S.timer = setInterval(tick, TICK_MS);
  S.timer.unref?.();
}
export function startMarketStats() {
  registerRobot({ id: "stats", name: "Market statistics robot", job: "Works out market health, records, strength, levels and seasons from years of daily candles", everyMs: TICK_MS, restart: () => start(true) });
  start(false);
}
export const statsStatus = () => ({ running: S.on, packs: Object.fromEntries(Object.keys(KINDS).map((k) => [k, S.packs[k] ? { minutesOld: Math.round((Date.now() - S.packs[k].at) / 60000), ms: S.took[k] } : null])) });
