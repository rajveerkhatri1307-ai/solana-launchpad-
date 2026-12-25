// Trains the outlook engine and measures it on past dates. Run: node scripts/train-outlook.mjs <folder for candles>
// 1. Downloads every daily candle of every USDT pair Binance ever listed (data-api.binance.vision, free), delisted
//    ones included. Files already in the folder are kept.
// 2. Walks through the past in 90-day steps: learns only from what was known on that date, forecasts the next 90
//    days, checks what really happened. That record is what the site shows as "how it did on past dates".
// 3. Learns once more from everything and writes src/app/api/outlookModel.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2];
if (!dir) throw new Error("Give a folder for the candles");
fs.mkdirSync(dir, { recursive: true });
// the site's own maths, loaded as a module (Node reads .js in this repo as CommonJS)
const tmp = path.join(dir, "..", "outlookMath.train.mjs");
fs.copyFileSync(path.join(here, "../src/app/outlookMath.js"), tmp);
const O = await import(pathToFileURL(tmp).href);
const { HORIZONS: H, RANK_H } = O;

/* ---------- candles ---------- */
const HOST = "https://data-api.binance.vision";
const get = async (u) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(HOST + u, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(String(r.status));
      return await r.json();
    } catch (e) {
      if (i > 4) throw e;
      await new Promise((ok) => setTimeout(ok, 2000 * (i + 1)));
    }
  }
};
if (!process.argv.includes("--offline")) {
  const info = await get("/api/v3/exchangeInfo?permissions=SPOT");
  const pairs = info.symbols.filter((s) => s.quoteAsset === "USDT").map((s) => s.symbol);
  for (const p of pairs) {
    const f = path.join(dir, p + ".json");
    if (fs.existsSync(f)) continue;
    let rows = [];
    let end = "";
    for (let k = 0; k < 8; k++) {
      const l = await get(`/api/v3/klines?symbol=${encodeURIComponent(p)}&interval=1d&limit=1000${end}`);
      if (!l.length) break;
      rows = [...l, ...rows];
      end = `&endTime=${l[0][0] - 1}`;
      if (l.length < 1000) break;
    }
    fs.writeFileSync(f, JSON.stringify(rows.map((r) => [Math.floor(r[0] / 864e5), +r[1], +r[2], +r[3], +r[4], +r[7]])));
  }
}
// currencies, stablecoins, gold and copies of another coin aren't coins with an outlook of their own
const NOT = /^(USDC|BUSD|TUSD|PAX|USDP|USDS|USDSB|FDUSD|DAI|SUSD|UST|USTC|USD1|XUSD|USDE|BFUSD|RLUSD|AEUR|EUR|EURI|GBP|AUD|BIDR|USDSOLD|PAXG|XAUT|WBTC|WBETH|BNSOL|WBTCOLD)USDT$/;
const LEVERAGED = (p) => /(UP|DOWN|BULL|BEAR)USDT$/.test(p) && p !== "JUPUSDT" && p !== "SYRUPUSDT";
const load = (p) => JSON.parse(fs.readFileSync(path.join(dir, p + ".json"), "utf8")).filter((r) => r[1] > 0 && r[4] > 0);
const btc = O.prepare(O.columns(load("BTCUSDT")));
const btcAt = new Map(Array.from(btc.day, (d, i) => [d, i]));
const TODAY = btc.day[btc.n - 1]; // today's candle isn't finished: learned from up to yesterday
const names = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).filter((p) => !NOT.test(p) && !LEVERAGED(p));
const rows = [];
let coins = 0;
let dead = 0;
let candles = 0;
for (const name of names) {
  const all = load(name).filter((r) => r[0] < TODAY);
  if (!all.length) continue;
  let used = false;
  for (const run of O.cutRuns(all, 130)) {
    const step = run.slice(1).map((r, i) => Math.abs(Math.log(r[4] / run[i][4]))).sort((a, b) => a - b);
    if (step[step.length >> 1] < 0.006) continue; // hardly moves: a currency or a share
    const p = O.prepare(O.columns(run));
    const ended = run[run.length - 1][0] < TODAY - 4;
    used = true;
    candles += run.length;
    for (let i = O.MIN_DAYS + (coins % 3); i < p.n; i += 3) {
      const x = O.inputs(p, i, btc, btcAt.get(p.day[i]));
      if (!x) continue;
      // a coin that stopped trading before the horizon counts with its last price: that is what holders got
      const end = (h) => (i + h < p.n ? i + h : ended ? p.n - 1 : -1);
      const r = H.map((h) => (end(h) > i ? p.lc[end(h)] - p.lc[i] : NaN));
      const fv = O.SIZE_WINDOWS.map((w) => {
        if (!ended && i + w > p.n - 1) return NaN;
        const e = Math.min(p.n - 1, i + w);
        if (e < i + Math.min(w, 7)) return NaN;
        let q = 0;
        for (let a = i + 1; a <= e; a++) q += (p.lc[a] - p.lc[a - 1]) ** 2;
        return Math.log(Math.max(0.002, Math.sqrt(q / (e - i))));
      });
      rows.push({ day: p.day[i], coin: name, x, r, fv });
    }
  }
  if (used) {
    coins++;
    if (all[all.length - 1][0] < TODAY - 4) dead++;
  }
}
rows.sort((a, b) => a.day - b.day);
// each outcome against the middle coin of the same days (for the ranking)
const middle = (a) => a[a.length >> 1];
const days = new Map();
for (const d of rows) (days.get(Math.floor(d.day / 3)) || days.set(Math.floor(d.day / 3), []).get(Math.floor(d.day / 3))).push(d);
for (const l of days.values()) {
  RANK_H.forEach((h, k) => {
    const j = H.indexOf(h);
    const a = l.map((d) => d.r[j]).filter((v) => v === v).sort((x, y) => x - y);
    for (const d of l) (d.rel ||= [])[k] = a.length > 15 ? d.r[j] - middle(a) : NaN;
  });
}

/* ---------- learning ---------- */
const clip = (v, m) => Math.max(-m, Math.min(m, v));
const upto = (day) => {
  let a = 0;
  let b = rows.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (rows[m].day <= day) a = m + 1;
    else b = m;
  }
  return a;
};
// least squares, pulled towards 0 (ridge) so a few odd months can't make it over-confident
function fit(data, X, y, ridge, n) {
  const A = Array.from({ length: n }, () => new Float64Array(n + 1));
  let c = 0;
  for (const d of data) {
    const t = y(d);
    if (t !== t) continue;
    const x = X(d);
    c++;
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) A[i][j] += x[i] * x[j];
      A[i][n] += x[i] * t;
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
  for (let i = 1; i < n; i++) A[i][i] += ridge * c;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
    [A[i], A[m]] = [A[m], A[i]];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = A[j][i] / A[i][i];
      for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k];
    }
  }
  return A.map((a, i) => a[n] / a[i]);
}
const dot = (b, x) => b.reduce((s, v, i) => s + v * x[i], 0);
const P = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);
const pct = (a) => P.map((q) => a[Math.min(a.length - 1, Math.floor(q * a.length))]);
/** What could be learned on `day`: only outcomes already known then. */
function learn(day, every = 1) {
  const known = (h) => rows.slice(0, upto(day - h));
  return {
    h: H.map((h, j) => {
      const w = O.SIZE_WINDOWS[O.SIZE_OF[j]];
      const vol = known(w).filter((_, i) => i % every === 0);
      const data = known(h).filter((d, i) => i % every === 0 && d.r[j] === d.r[j]);
      if (data.length < 3000 || vol.length < 3000) return null;
      const size = fit(vol, (d) => d.x.size, (d) => d.fv[O.SIZE_OF[j]], 0.001, O.N_SIZE);
      const sc = (d) => Math.exp(dot(size, d.x.size)) * Math.sqrt(h);
      const lean = O.LEAN[j] ? fit(data, (d) => d.x.lean, (d) => clip(d.r[j] / sc(d), 2.5), 0.3, O.N_LEAN) : null;
      const mean = lean ? data.reduce((s, d) => s + dot(lean, d.x.lean), 0) / data.length : 0;
      const u = data.map((d) => [d.r[j] / sc(d) - (lean ? O.LEAN[j] * (dot(lean, d.x.lean) - mean) : 0), O.calmGroup(d.x.s30)]);
      const sorted = (a) => a.map((z) => z[0]).sort((x, y) => x - y);
      const p = pct(sorted(u));
      const groups = h >= 90 ? [0, 1, 2].map((g) => { const a = sorted(u.filter((z) => z[1] === g)); return a.length > 300 ? pct(a) : p; }) : null;
      return { size, lean, mean, p, groups };
    }),
    rank: RANK_H.map((h, k) => fit(known(h).filter((_, i) => i % every === 0), (d) => O.rankInputs(d.x), (d) => (d.rel[k] === d.rel[k] ? clip(d.rel[k] / (d.x.s30 * Math.sqrt(h)), 2.5) : NaN), 0.1, O.N_RANK)),
  };
}

/* ---------- the walk through the past ---------- */
const T0 = 18262; // 1 Jan 2020
let seed = 5;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const rec = H.map(() => ({ n: 0, in8: 0, in5: 0, up: 0, right: 0, bins: Array.from({ length: 10 }, () => [0, 0, 0]), years: {} }));
const ranks = RANK_H.map(() => ({ n: 0, top: 0, low: 0, gap: 0, won: 0 }));
for (let day = T0; day < TODAY; day += 90) {
  const m = learn(day, 3);
  const test = rows.slice(upto(day), upto(day + 90));
  for (const d of test) {
    if (rnd() > 0.34) continue;
    const out = O.outlook(d.x, m);
    out.forEach((o, j) => {
      const y = (Math.exp(d.r[j]) - 1) * 100;
      if (!o || y !== y) return;
      const z = rec[j];
      z.n++;
      const in8 = y >= o.q[0] && y <= o.q[4];
      if (in8) z.in8++;
      if (y >= o.q[1] && y <= o.q[3]) z.in5++;
      if (y > 0) z.up++;
      if (o.up > 0.5 === y > 0) z.right++;
      const b = z.bins[Math.min(9, Math.floor(o.up * 10))];
      b[0]++;
      b[1] += o.up;
      if (y > 0) b[2]++;
      const yr = new Date(d.day * 864e5).getUTCFullYear();
      const q = (z.years[yr] ||= [0, 0]);
      q[0]++;
      if (in8) q[1]++;
    });
  }
  RANK_H.forEach((h, k) => {
    for (let w = Math.ceil(day / 3); w < (day + 90) / 3; w += Math.max(1, Math.round(h / 3))) {
      const l = (days.get(w) || []).filter((d) => d.rel[k] === d.rel[k]);
      if (l.length < 40) continue;
      const s = l.map((d) => [dot(m.rank[k], O.rankInputs(d.x)), d.rel[k]]).sort((a, b) => b[0] - a[0]);
      const q = Math.floor(s.length / 5);
      const top = s.slice(0, q).map((z) => z[1]).sort((a, b) => a - b);
      const low = s.slice(-q).map((z) => z[1]).sort((a, b) => a - b);
      const r = ranks[k];
      r.n++;
      r.top += top.filter((v) => v > 0).length / q;
      r.low += low.filter((v) => v > 0).length / q;
      r.gap += middle(top) - middle(low);
      if (middle(top) > middle(low)) r.won++;
    }
  });
}
const r1 = (v) => Number((v * 100).toFixed(1));
const record = {
  from: "2020-01-01",
  h: rec.map((z, j) => ({ h: H[j], n: z.n, in8: r1(z.in8 / z.n), in5: r1(z.in5 / z.n), up: r1(z.up / z.n), right: r1(z.right / z.n), bins: z.bins.map((b) => (b[0] >= 200 ? [b[0], r1(b[1] / b[0]), r1(b[2] / b[0])] : null)).filter(Boolean), years: Object.fromEntries(Object.entries(z.years).map(([y, q]) => [y, r1(q[1] / q[0])])) })),
  rank: ranks.map((r, k) => ({ h: RANK_H[k], n: r.n, top: r1(r.top / r.n), low: r1(r.low / r.n), gap: Number(((r.gap / r.n) * 100).toFixed(2)), won: r1(r.won / r.n) })),
};

/* ---------- the model that ships ---------- */
const full = learn(TODAY);
const round = (v, n = 5) => (Array.isArray(v) ? v.map((x) => round(x, n)) : typeof v === "number" ? Number(v.toFixed(n)) : v);
const model = {
  trainedTo: TODAY - 1,
  coins,
  dead,
  candles,
  moments: rows.length,
  since: new Date(btc.day[0] * 864e5).toISOString().slice(0, 10),
  h: full.h.map((m) => ({ size: round(m.size), lean: m.lean && round(m.lean), mean: round(m.mean), p: round(m.p, 4), groups: m.groups && round(m.groups, 4) })),
  rank: round(full.rank),
  record,
};
fs.writeFileSync(path.join(here, "../src/app/api/outlookModel.json"), JSON.stringify(model));
fs.unlinkSync(tmp);
console.log(`${coins} coins (${dead} no longer trading), ${candles} candles, ${rows.length} moments`);
for (const z of record.h) console.log(`${String(z.h).padStart(3)} days: n ${z.n}, 8 in 10 held ${z.in8}%, half held ${z.in5}%, was up ${z.up}%, up/down right ${z.right}%`, "| said→was", z.bins.map((b) => `${b[1].toFixed(0)}→${b[2].toFixed(0)}`).join(" "), "|", JSON.stringify(z.years));
for (const z of record.rank) console.log(`rank ${z.h} days: ${z.n} periods, top fifth beat the middle coin ${z.top}%, bottom fifth ${z.low}%, gap ${z.gap}%, top better in ${z.won}%`);
