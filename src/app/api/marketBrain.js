// Market brain robot (started in instrumentation.js): keeps years of real daily candles of the ~280 biggest coins on
// the server and turns them into two things for the Pro Hub:
//   the board    every coin's trend, strength, extremes and volume from its own candles, with the live price as today's
//   the outlook  how far the price usually moves from here over 1 day … 1 year (outlookMath.js, outlookModel.json),
//                made once a day from the last closed day, so it can be checked afterwards; plus the past days that
//                looked most like today and what really followed them.
// Candles: Binance's own (years), other exchanges' for coins Binance doesn't list. Stablecoins, wrapped and staked
// copies and currencies are left out. Route: /api/market-brain.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { cexAll, cexRow, pairOf, cexCandles } from "./cexCoins";
import { binanceJson } from "../binance";
import * as O from "../outlookMath";
import MODEL from "./outlookModel.json";

const FILE = path.join(os.tmpdir(), "createcrypto-brain-v1.bin");
const DAY = 86400000;
const MAX = 280;
const TICK_MS = 2000;
const S = (globalThis.__prBrain ||= { on: false, busy: false, h: new Map(), fail: new Map(), rows: [], boardAt: 0, asked: 0, savedAt: 0, out: new Map(), lib: null, live: null, dayDone: 0 });
const COPY = /wrapped|staked|bridged|restaked|\bpeg\b|staking|beacon eth|mantle eth|kelp|ether\.fi|renzo|\bgold\b|tether|treasury|\bdollar\b|\bUSD\b|\bEUR/i;
const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(1)));
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(2)));
const today = () => Math.floor(Date.now() / DAY);
const breathe = () => new Promise((r) => setImmediate(r));

/* ---------- which coins ---------- */
function universe() {
  const out = [];
  for (const c of cexAll()) {
    if (!(num(c.marketCap) > 0) || !(num(c.priceUsd) > 0) || COPY.test(c.baseToken.name) || /USD|EUR$/.test(c.baseToken.symbol)) continue;
    out.push([c.cgId, c.marketCap]);
  }
  return out.sort((a, b) => b[1] - a[1]).slice(0, MAX).map((x) => x[0]);
}

/* ---------- candles ---------- */
const toRow = (r) => [Math.floor(Number(r[0]) / DAY), Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4]), Number(r[7])];
async function load(id) {
  const p = pairOf(id);
  if (!p) throw new Error("no exchange pair");
  let rows = [];
  let ex = p.ex;
  if (ex === "binance") {
    let end = "";
    for (let k = 0; k < 5; k++) {
      const l = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(p.pair)}&interval=1d&limit=1000${end}`, 15000);
      if (!Array.isArray(l) || !l.length) break;
      rows = [...l.map(toRow), ...rows];
      if (l.length < 1000) break;
      end = `&endTime=${l[0][0] - 1}`;
    }
    if (p.mult !== 1) rows = rows.map((r) => [r[0], r[1] / p.mult, r[2] / p.mult, r[3] / p.mult, r[4] / p.mult, r[5]]);
  } else {
    let end = 0;
    for (let k = 0; k < 4; k++) {
      const a = await cexCandles(id, "1d", end);
      const l = a?.candles || [];
      if (!l.length) break;
      ex = a.ex;
      rows = [...l.map((c) => [Math.floor(c.time / 86400), c.open, c.high, c.low, c.close, (c.volume || 0) * 1]), ...rows];
      if (l.length < 200) break;
      end = l[0].time - 1;
    }
  }
  const seen = new Set();
  rows = rows.filter((r) => r[0] < today() && r[1] > 0 && r[4] > 0 && !seen.has(r[0]) && seen.add(r[0])).sort((a, b) => a[0] - b[0]);
  const run = O.cutRuns(rows).pop() || []; // only the coin's present life: a swap or a long halt starts a new one
  if (run.length < 30) throw new Error("under 30 days of candles");
  S.h.set(id, { ex, cols: O.columns(run), at: Date.now() });
}
/** The days closed since the last read. */
async function update(id, h) {
  const p = pairOf(id);
  const gap = today() - 1 - h.cols.day[h.cols.n - 1];
  if (gap <= 0) return;
  if (!p || p.ex !== h.ex || gap > 60) return load(id);
  let rows;
  if (p.ex === "binance") rows = (await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(p.pair)}&interval=1d&limit=${gap + 2}`, 12000)).map(toRow).map((r) => (p.mult === 1 ? r : [r[0], r[1] / p.mult, r[2] / p.mult, r[3] / p.mult, r[4] / p.mult, r[5]]));
  else rows = ((await cexCandles(id, "1d", 0))?.candles || []).map((c) => [Math.floor(c.time / 86400), c.open, c.high, c.low, c.close, c.volume || 0]);
  const last = h.cols.day[h.cols.n - 1];
  const add = rows.filter((r) => r[0] > last && r[0] < today() && r[4] > 0).sort((a, b) => a[0] - b[0]);
  if (!add.length) return;
  if (Math.abs(add[0][1] / h.cols.c[h.cols.n - 1] - 1) > 0.25) return load(id);
  const n = h.cols.n + add.length;
  const next = { n };
  for (const [k, col] of [["day", 0], ["h", 2], ["l", 3], ["c", 4], ["v", 5]]) {
    const a = new h.cols[k].constructor(n);
    a.set(h.cols[k]);
    add.forEach((r, i) => (a[h.cols.n + i] = r[col]));
    next[k] = a;
  }
  S.h.set(id, { ...h, cols: next, at: Date.now() });
}

/* ---------- kept over a restart ---------- */
const COLS = ["day", "c", "h", "l", "v"];
async function save() {
  const meta = [];
  const parts = [];
  for (const [id, h] of S.h) {
    meta.push([id, h.ex, h.cols.n, h.at]);
    for (const k of COLS) parts.push(Buffer.from(h.cols[k].buffer, h.cols[k].byteOffset, h.cols[k].byteLength));
  }
  const head = Buffer.from(JSON.stringify(meta));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  await fs.promises.writeFile(FILE + ".tmp", Buffer.concat([size, head, ...parts]));
  await fs.promises.rename(FILE + ".tmp", FILE);
}
function restore() {
  try {
    const b = fs.readFileSync(FILE);
    const len = b.readUInt32LE(0);
    const meta = JSON.parse(b.subarray(4, 4 + len).toString());
    let at = 4 + len;
    for (const [id, ex, n, when] of meta) {
      const cols = { n };
      for (const k of COLS) {
        const copy = b.buffer.slice(b.byteOffset + at, b.byteOffset + at + n * 4);
        cols[k] = k === "day" ? new Int32Array(copy) : new Float32Array(copy);
        at += n * 4;
      }
      S.h.set(id, { ex, cols, at: when });
    }
  } catch {}
}

/* ---------- the board ---------- */
const pc = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);
function rsi14(c, n) {
  if (n < 30) return null;
  let g = 0;
  let l = 0;
  const from = Math.max(1, n - 180); // Wilder's average settles long before this
  for (let i = from; i < n; i++) {
    const d = c[i] - c[i - 1];
    const k = i - from < 14 ? 1 / (i - from + 1) : 1 / 14;
    g += (Math.max(0, d) - g) * k;
    l += (Math.max(0, -d) - l) * k;
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
function boardRow(id, h, btc30) {
  const c = cexRow(id);
  const price = num(c?.priceUsd);
  if (!(price > 0)) return null;
  const { n, c: cl, h: hi, l: lo, v } = h.cols;
  // closed days, then today with the live price
  const N = n + 1;
  const C = new Float64Array(N);
  C.set(cl);
  C[n] = price;
  if (Math.abs(price / cl[n - 1] - 1) > 0.7) return null; // not the same thing any more: read again
  const back = (k) => (n - k >= 0 ? pc(price, C[N - 1 - k]) : null);
  const avg = (k, end = N) => {
    if (end < k) return null;
    let s = 0;
    for (let i = end - k; i < end; i++) s += C[i];
    return s / k;
  };
  const a20 = avg(20);
  const a50 = avg(50);
  const a200 = avg(200);
  // how many days since the price was higher / lower (day highs and lows)
  let up = 0;
  let down = 0;
  while (up < n && hi[n - 1 - up] <= price) up++;
  while (down < n && lo[n - 1 - down] >= price) down++;
  // yesterday's volume against the 20 days before it
  let vs = 0;
  for (let i = n - 21; i < n - 1; i++) vs += i >= 0 ? v[i] : NaN;
  const volx = n >= 21 && vs > 0 ? v[n - 1] / (vs / 20) : null;
  // calm or wild against its own last two years: the last 30 days' daily moves
  const sds = [];
  const lr = (i) => Math.log(C[i] / C[i - 1]);
  for (let e = N; e >= Math.max(31, N - 730); e -= 5) {
    let s = 0;
    for (let i = e - 30; i < e; i++) s += lr(i) ** 2;
    sds.push(Math.sqrt(s / 30));
  }
  if (sds[0] < 0.004) return null; // moves under 0.4% a day: tied to a dollar or another price, not a coin to measure
  const cal = sds.length >= 40 ? Math.round((sds.filter((x) => x < sds[0]).length / (sds.length - 1)) * 100) : null;
  // the 50-day average crossing the 200-day one within the last 30 days
  let cross = null;
  if (N >= 232) {
    let s50 = avg(50) * 50;
    let s200 = avg(200) * 200;
    let sign = Math.sign(s50 / 50 - s200 / 200);
    for (let k = 1; k <= 30; k++) {
      const e = N - k; // window ends one day earlier each step
      s50 += C[e - 50] - C[e];
      s200 += C[e - 200] - C[e];
      const now = Math.sign(s50 / 50 - s200 / 200);
      if (now !== sign) {
        cross = [sign > 0 ? "up" : "down", k];
        break;
      }
    }
  }
  let streak = 0;
  const dir = Math.sign(C[N - 1] - C[N - 2]);
  for (let i = N - 1; i > 0 && dir && Math.sign(C[i] - C[i - 1]) === dir; i--) streak += dir;
  let hi1 = price;
  for (let i = Math.max(0, n - 365); i < n; i++) if (hi[i] > hi1) hi1 = hi[i];
  const m30 = back(30);
  const checks = [a20 && price > a20, a50 && price > a50, a200 && price > a200, a50 && a200 && a50 > a200, m30 > 0];
  return {
    id,
    sym: c.baseToken.symbol,
    name: c.baseToken.name,
    img: c.info.imageUrl,
    live: c.cex?.live || null,
    p: price,
    h1: num(c.priceChange?.h1),
    h24: num(c.priceChange?.h24),
    mcap: num(c.marketCap),
    vol: num(c.volume?.h24),
    m7: r2(back(7)),
    m30: r2(m30),
    m90: r2(back(90)),
    y1: r1(back(365)),
    rsi: r1(rsi14(C, N)),
    a50: r1(a50 && pc(price, a50)),
    a200: r1(a200 && pc(price, a200)),
    up: up >= 7 ? up : 0,
    down: down >= 7 ? down : 0,
    days: n,
    volx: r2(volx),
    cal,
    tr: a200 ? checks.filter(Boolean).length : null,
    cross,
    btc: btc30 == null || m30 == null || id === "bitcoin" ? null : r1(((1 + m30 / 100) / (1 + btc30 / 100) - 1) * 100),
    fall: r1(pc(price, hi1)),
    streak,
    move: r1(sds[0] * 100),
  };
}
async function makeBoard() {
  const b = S.h.get("bitcoin");
  const bp = num(cexRow("bitcoin")?.priceUsd);
  const btc30 = b && bp ? pc(bp, b.cols.c[b.cols.n - 30]) : null;
  const rows = [];
  let k = 0;
  for (const [id, h] of S.h) {
    const r = boardRow(id, h, btc30);
    if (r) rows.push(r);
    if (++k % 12 === 0) await breathe();
  }
  rows.sort((a, b) => b.mcap - a.mcap);
  S.rows = rows;
  S.boardAt = Date.now();
}

/* ---------- the outlook, once a day ---------- */
const prep = (id) => {
  const h = S.h.get(id);
  return h ? O.prepare(h.cols) : null;
};
const dayIndex = (p) => new Map(Array.from(p.day, (d, i) => [d, i]));
async function makeOutlooks() {
  const btc = prep("bitcoin");
  if (!btc || btc.day[btc.n - 1] < today() - 1) return false;
  const bi = dayIndex(btc);
  const out = new Map();
  const scores = [];
  // the past days of these coins, for "days that looked like today"
  const cap = [...S.h.values()].reduce((s, h) => s + Math.ceil(h.cols.n / 3), 0);
  const lib = { n: 0, ids: [], coin: new Uint16Array(cap), i: new Uint16Array(cap), f: new Float32Array(cap * O.LIKE_N) };
  // the record since the engine was trained: forecasts for days it has never seen
  const live = O.HORIZONS.map((h) => ({ h, n: 0, in8: 0, in5: 0 }));
  let k = 0;
  for (const id of S.h.keys()) {
    const p = prep(id);
    const x = O.inputs(p, p.n - 1, btc, bi.get(p.day[p.n - 1]));
    if (x && p.day[p.n - 1] >= today() - 2) {
      out.set(id, { day: p.day[p.n - 1], close: p.c[p.n - 1], x: O.likeVector(x), h: O.outlook(x, MODEL) });
      scores.push([id, O.rankScores(x, MODEL)]);
    }
    const c = lib.ids.push(id) - 1;
    for (let i = O.MIN_DAYS + (c % 3); i < p.n - 1; i += 3) {
      const y = O.inputs(p, i, btc, bi.get(p.day[i]));
      if (!y || lib.n >= cap) continue;
      lib.coin[lib.n] = c;
      lib.i[lib.n] = i;
      lib.f.set(O.likeVector(y), lib.n * O.LIKE_N);
      lib.n++;
    }
    for (let i = p.n - 1; i >= O.MIN_DAYS && p.day[i] > MODEL.trainedTo; i--) {
      if (p.n - 1 <= i) continue;
      const y = O.inputs(p, i, btc, bi.get(p.day[i]));
      if (!y) continue;
      O.outlook(y, MODEL).forEach((o, j) => {
        if (i + o.h > p.n - 1) return;
        const m = pc(p.c[i + o.h], p.c[i]);
        live[j].n++;
        if (m >= o.q[0] && m <= o.q[4]) live[j].in8++;
        if (m >= o.q[1] && m <= o.q[3]) live[j].in5++;
      });
    }
    if (++k % 3 === 0) await breathe();
  }
  // where each coin stands among the others: 100 = the strongest score
  O.RANK_H.forEach((h, j) => {
    const s = [...scores].sort((a, b) => a[1][j] - b[1][j]);
    s.forEach(([id], i) => ((out.get(id).rank ||= {})[h] = Math.round((i / Math.max(1, s.length - 1)) * 100)));
  });
  S.out = out;
  S.lib = lib;
  S.live = live.filter((l) => l.n > 0).map((l) => ({ h: l.h, n: l.n, in8: r1((l.in8 / l.n) * 100), in5: r1((l.in5 / l.n) * 100) }));
  S.dayDone = today();
  return true;
}
/** The past days most like the coin's today, one per coin a month, with what really followed. */
function similar(id, want = 60) {
  const o = S.out.get(id);
  const lib = S.lib;
  if (!o || !lib) return null;
  const top = [];
  let worst = Infinity;
  for (let k = 0; k < lib.n; k++) {
    const d = O.likeness(o.x, lib.f.subarray(k * O.LIKE_N, (k + 1) * O.LIKE_N));
    if (d >= worst) continue;
    top.push([d, k]);
    if (top.length >= 1200) {
      top.sort((a, b) => a[0] - b[0]);
      top.length = 600;
      worst = top[599][0];
    }
  }
  top.sort((a, b) => a[0] - b[0]);
  const seen = new Set();
  const list = [];
  for (const [d, k] of top) {
    const cid = lib.ids[lib.coin[k]];
    const c = S.h.get(cid)?.cols;
    if (!c) continue;
    const i = lib.i[k];
    const month = Math.floor(c.day[i] / 30);
    if (seen.has(cid + month) || seen.has(cid + (month - 1)) || seen.has(cid + (month + 1))) continue;
    if (i + 30 >= c.n) continue; // too recent: what followed isn't known yet
    seen.add(cid + month);
    list.push({ id: cid, day: c.day[i], close: c.c[i], d: r2(d), r: [7, 30, 90].map((h) => (i + h < c.n ? r1(pc(c.c[i + h], c.c[i])) : null)) });
    if (list.length >= want) break;
  }
  const stat = [7, 30, 90].map((h, j) => {
    const a = list.map((x) => x.r[j]).filter((v) => v != null).sort((x, y) => x - y);
    return a.length >= 15 ? { h, n: a.length, up: Math.round((a.filter((v) => v > 0).length / a.length) * 100), mid: a[a.length >> 1], lo: a[Math.floor(a.length * 0.1)], hi: a[Math.floor(a.length * 0.9)] } : null;
  });
  return { n: list.length, looked: lib.n, stat, list: list.slice(0, 8).map((x) => ({ ...x, sym: cexRow(x.id)?.baseToken.symbol || x.id, img: cexRow(x.id)?.info.imageUrl || null })) };
}
/** What this coin itself did over each horizon, on every day of its own history. */
function ownPast(id) {
  const c = S.h.get(id)?.cols;
  if (!c) return null;
  return O.HORIZONS.map((h) => {
    if (c.n < h * 2 + 60) return null;
    let up = 0;
    let n = 0;
    const a = [];
    for (let i = 0; i + h < c.n; i++) {
      const m = pc(c.c[i + h], c.c[i]);
      n++;
      if (m > 0) up++;
      a.push(m);
    }
    a.sort((x, y) => x - y);
    return { h, n, up: Math.round((up / n) * 100), mid: r1(a[n >> 1]) };
  });
}
export function brainCoin(id) {
  S.asked = Date.now();
  const o = S.out.get(id);
  const h = S.h.get(id);
  if (!o || !h) return null;
  const c = cexRow(id);
  const back = Math.min(h.cols.n, 120);
  return {
    id,
    sym: c?.baseToken.symbol,
    name: c?.baseToken.name,
    img: c?.info.imageUrl,
    price: num(c?.priceUsd),
    day: o.day,
    close: o.close,
    horizons: o.h.map((x, j) => ({ h: x.h, q: x.q.map(r2), up: x.h <= 30 ? Math.round(x.up * 100) : null, all: MODEL.record.h[j].up, usual: r1(x.usual) })),
    rank: o.rank,
    rankOf: S.out.size,
    own: ownPast(id),
    like: similar(id),
    past: Array.from({ length: back }, (_, i) => [h.cols.day[h.cols.n - back + i], Number(h.cols.c[h.cols.n - back + i].toPrecision(6))]),
    days: h.cols.n,
    ex: h.ex,
    record: brainRecord(),
    board: S.rows.find((r) => r.id === id) || null,
  };
}
export const brainRecord = () => ({ from: MODEL.record.from, trainedTo: MODEL.trainedTo, since: MODEL.since, coins: MODEL.coins, dead: MODEL.dead, candles: MODEL.candles, moments: MODEL.moments, h: MODEL.record.h, rank: MODEL.record.rank, live: S.live || [] });

/** The board, with each coin's 7 / 30 / 90-day range. */
export function brainBoard() {
  S.asked = Date.now();
  const at = [2, 4, 5];
  return {
    at: S.boardAt,
    ready: S.rows.length,
    loading: Math.max(0, (S.want || MAX) - S.h.size),
    rows: S.rows.map((r) => {
      const o = S.out.get(r.id);
      return o ? { ...r, o: at.map((j) => [r1(o.h[j].q[0]), r1(o.h[j].q[2]), r1(o.h[j].q[4]), j < 5 ? Math.round(o.h[j].up * 100) : null]), rank: o.rank } : r;
    }),
  };
}
/** How closely coins moved together: the correlation of daily moves over the last `days` closed days. */
export function brainCorrelation(ids, days) {
  S.asked = Date.now();
  const rets = ids.map((id) => {
    const c = S.h.get(id)?.cols;
    if (!c || c.n < Math.min(20, days)) return null;
    const m = new Map();
    for (let i = Math.max(1, c.n - days); i < c.n; i++) m.set(c.day[i], Math.log(c.c[i] / c.c[i - 1]));
    return m;
  });
  const cell = (a, b) => {
    if (!a || !b) return null;
    const x = [];
    const y = [];
    for (const [d, v] of a) if (b.has(d)) (x.push(v), y.push(b.get(d)));
    if (x.length < 15) return null;
    const mx = x.reduce((s, v) => s + v, 0) / x.length;
    const my = y.reduce((s, v) => s + v, 0) / y.length;
    let xy = 0;
    let xx = 0;
    let yy = 0;
    for (let i = 0; i < x.length; i++) {
      xy += (x[i] - mx) * (y[i] - my);
      xx += (x[i] - mx) ** 2;
      yy += (y[i] - my) ** 2;
    }
    return xx > 0 && yy > 0 ? r2(xy / Math.sqrt(xx * yy)) : null;
  };
  return { ids, days, m: rets.map((a) => rets.map((b) => cell(a, b))), missing: ids.filter((_, i) => !rets[i]) };
}
/** Daily closes of coins it keeps (a compare chart over 90 days or a year opens at once). */
export function brainCloses(id, days) {
  const c = S.h.get(id)?.cols;
  if (!c) return null;
  const from = Math.max(0, c.n - days);
  return Array.from({ length: c.n - from }, (_, i) => [c.day[from + i] * 86400, Number(c.c[from + i].toPrecision(6))]);
}

/** One coin's daily candles: [day, high, low, close, dollars traded]. */
export function brainCandles(id, days) {
  const c = S.h.get(id)?.cols;
  if (!c) return null;
  const from = Math.max(0, c.n - days);
  const g = (v) => Number(v.toPrecision(6));
  return Array.from({ length: c.n - from }, (_, i) => [c.day[from + i], g(c.h[from + i]), g(c.l[from + i]), g(c.c[from + i]), Math.round(c.v[from + i])]);
}

/** Every coin's daily candles (Map id → { ex, cols: { n, day, c, h, l, v } }), for Chart Lab's searches (labBrain.js). */
export function brainHistory(quiet) {
  if (!quiet) S.asked = Date.now();
  return S.h;
}
/** The board's rows as they stand (api/marketStats.js). */
export const brainRows = () => S.rows;

/* ---------- the robot ---------- */
async function tick() {
  if (S.busy) return;
  S.busy = true;
  try {
    const now = Date.now();
    const ease = easeLevel();
    const seen = now - S.asked < 10 * 60000;
    const ids = universe();
    S.want = ids.length;
    let did = false;
    if (ids.length >= 100 && !(ease >= 2) && !(ease === 1 && now - (S.loadAt || 0) < 8000)) {
      // Bitcoin first (everything is measured against it), then the biggest coin not read yet, then yesterday's close
      const id = ids.find((x) => !S.h.has(x) && now - (S.fail.get(x) || 0) > 3600000) || ids.find((x) => S.h.get(x).cols.day[S.h.get(x).cols.n - 1] < today() - 1 && now - DAY * today() > 4 * 60000 && now - (S.fail.get(x) || 0) > 30 * 60000);
      if (id) {
        S.loadAt = now;
        did = true;
        const h = S.h.get(id);
        try {
          await (h ? update(id, h) : load(id));
          if (h && S.h.get(id) === h) S.fail.set(id, now);
          S.dirty = true;
        } catch {
          S.fail.set(id, now);
        }
      }
    }
    // coins that left the list make room
    if (!did && S.h.size > MAX + 40) for (const id of S.h.keys()) if (!ids.includes(id)) S.h.delete(id);
    if (S.h.size >= 20 && now - S.boardAt > (seen ? 60000 : 600000) * (1 + ease)) await makeBoard();
    // the day's outlooks: when (nearly) every coin has yesterday's close, or as soon as there are enough after a start
    const fresh = [...S.h.values()].filter((h) => h.cols.day[h.cols.n - 1] >= today() - 1).length;
    const first = !S.out.size && S.h.size >= 40;
    const more = S.madeWith && S.h.size > S.madeWith * (did ? 1.5 : 1.1); // while the rest is still being read
    if ((first || more || (S.dayDone !== today() && fresh >= S.h.size * 0.95 && !did)) && ease < 2) {
      if (await makeOutlooks()) S.madeWith = S.h.size;
    }
    if (S.dirty && now - S.savedAt > (did ? 3 : 10) * 60000) {
      S.savedAt = now;
      S.dirty = false;
      await save().catch(() => {});
    }
    beat("brain");
  } catch (e) {
    beat("brain", e);
  } finally {
    S.busy = false;
  }
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  if (S.timer) clearInterval(S.timer);
  if (!S.h.size) restore();
  S.timer = setInterval(tick, TICK_MS);
  S.timer.unref?.();
}
export function startMarketBrain() {
  registerRobot({ id: "brain", name: "Market brain robot", job: "Reads years of daily candles of the biggest coins: trends, extremes, and how far prices usually move from here", everyMs: TICK_MS, restart: () => start(true) });
  onMemoryShort("brain", () => {
    S.lib = null; // built again tomorrow; the outlooks themselves stay
  });
  start(false);
}
export const brainStatus = () => ({
  running: S.on,
  coins: S.h.size,
  wanted: S.want || null,
  daysOfCandles: [...S.h.values()].reduce((s, h) => s + h.cols.n, 0),
  board: S.rows.length,
  boardAgeS: S.boardAt ? Math.round((Date.now() - S.boardAt) / 1000) : null,
  outlooks: S.out.size,
  similarDays: S.lib?.n || 0,
  liveRecord: S.live || [],
  failed: S.fail.size,
});
