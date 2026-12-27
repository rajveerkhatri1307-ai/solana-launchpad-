// First screen robot (started in instrumentation.js): keeps the coin table's first screen ready in one small
// answer, so a new visitor sees real rows the moment the page's code is there, instead of after four
// requests one behind the other (coin lists, scam check, small charts, logos).
//   - It keeps the site's own coin lists fresh even when nobody is visiting, and picks the first rows the way
//     the table does: genuine coins that passed the safety checks, biggest true 24h gain first.
//   - Rows carry the price robot's checked figures, each coin's scam-check result, its small chart (its own
//     recorded points, thinned) and its logo. Nothing is made up for it: a line or logo not held yet is left out.
//   - Answer: /api/first-screen (firstScreenBody), asked for in the page's first script (earlyScript.js).
//   - It also keeps the other tabs ready before anyone opens them (warmTabs): the newest coins, the biggest 1h movers and
//     losers get their real trades read and their small charts built every turn, so New / Movers draw their lines at once.
import { gzipSync } from "node:zlib";
import { isGenuine } from "../coinQuality";
import { withCheckedChanges, verifiedQuote, recentQuote, notePriceView, checkedRefsOf } from "./priceBot";
import { checkCoins } from "./coinSafety";
import { chainCoinsList, chainSpark, refreshNow } from "./chainCoins";
import { logoNow } from "./logoBot";
import { registerRobot, beat, easeLevel } from "./robots";
import { askSelf } from "./speedGuard";

const ROWS = 40;
const LINES = 30; // rows that get their small chart and logo in this answer (the rest load a moment later)
const EVERY = 20000;

const F = (globalThis.__prFirst ||= { lists: new Map(), body: null, at: 0, timer: null, busy: false, turn: 0, stats: { served: 0, builds: 0 } });

/** The coin-list routes hand over each fresh list ("exact", "live", "jup"). */
export function keepList(name, coins) {
  if (Array.isArray(coins) && coins.length) F.lists.set(name, { at: Date.now(), coins });
}
const ageOf = (name) => Date.now() - (F.lists.get(name)?.at || 0);

const isSol = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || "");
const gain = (c) => Number(c.priceChange?.h24 ?? -Infinity);
// a line's own key points only: first, last, highest, lowest and evenly picked ones between
function thin(pts, max = 70) {
  if (pts.length <= max) return pts;
  let lo = 0, hi = 0;
  pts.forEach((p, i) => {
    if (p[1] < pts[lo][1]) lo = i;
    if (p[1] > pts[hi][1]) hi = i;
  });
  const keep = new Set([0, pts.length - 1, lo, hi]);
  const step = (pts.length - 1) / (max - 4);
  for (let k = 0; keep.size < max && k * step < pts.length; k++) keep.add(Math.round(k * step));
  return [...keep].sort((a, b) => a - b).map((i) => pts[i]);
}
const verdictOf = (mint) => globalThis.__ccSafety?.map?.get(mint) || null;

// Every coin the lists hold, one row each (pump.fun's list first, as the table does), genuine ones only
function candidates() {
  const map = new Map();
  const add = (list) => {
    for (const c of list || []) {
      const a = c?.baseToken?.address || "";
      if (a.length < 32 || map.has(a)) continue;
      map.set(a, c);
    }
  };
  for (const name of ["exact", "live"]) if (ageOf(name) < 5 * 60000) add(F.lists.get(name).coins);
  add(chainCoinsList("", 700).coins);
  if (ageOf("jup") < 5 * 60000) add(F.lists.get("jup").coins);
  return withCheckedChanges([...map.values()].map(atCheckedPrice))
    .filter((c) => Number(c.priceUsd) > 0 && c.priceChange?.h24 != null && isGenuine(c))
    .sort((a, b) => gain(b) - gain(a));
}

// The first rows of the other tabs (New, Movers 1h, Top losers): every genuine Solana coin of the lists that hasn't
// failed the scam check (a coin minutes old may not be checked yet), with or without a 24h figure
const msOf = (v) => {
  const n = typeof v === "number" ? v : Date.parse(v || "");
  return Number.isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : 0;
};
function tabRows() {
  const map = new Map();
  const add = (list) => {
    for (const c of list || []) {
      const a = c?.baseToken?.address || "";
      if (!isSol(a) || map.has(a) || (c.chainId && c.chainId !== "solana")) continue;
      map.set(a, c);
    }
  };
  for (const name of ["exact", "live"]) if (ageOf(name) < 5 * 60000) add(F.lists.get(name).coins);
  if (ageOf("jup") < 5 * 60000) add(F.lists.get("jup").coins);
  const all = [...map.values()].filter((c) => Number(c.priceUsd) > 0 && verdictOf(c.baseToken.address)?.ok !== false && isGenuine(c));
  const pick = (arr, f, n) => [...arr].sort(f).slice(0, n);
  const out = new Map();
  for (const c of [
    ...pick(all.filter((c) => msOf(c.createdAt) > 0), (a, b) => msOf(b.createdAt) - msOf(a.createdAt), 60),
    ...pick(all.filter((c) => c.priceChange?.h1 != null), (a, b) => Math.abs(Number(b.priceChange.h1)) - Math.abs(Number(a.priceChange.h1)), 30),
    ...pick(all.filter((c) => c.priceChange?.h24 != null), (a, b) => Number(a.priceChange.h24) - Number(b.priceChange.h24), 15),
  ])
    out.set(c.baseToken.address, c);
  return [...out.values()];
}
let warmTurn = 0;
async function warmTabs() {
  const rows = tabRows();
  if (!rows.length) return;
  warmTurn++;
  // the newest coins get their scam check ahead too (a young coin's verdict is kept 5 minutes)
  if (warmTurn % 3 === 1) await checkCoins(rows.slice(0, 30).map((c) => ({ mint: c.baseToken.address, price: Number(c.priceUsd) || 0 }))).catch(() => {});
  await askSelf("/api/sparklines", {
    method: "POST",
    timeoutMs: 20000,
    body: {
      fill: "warm", // coins with no line yet: their newest real trades are read now
      items: rows.map((c) => ({ addr: c.baseToken.address, pair: c.pairAddress || "", sym: c.baseToken.symbol || "", born: msOf(c.createdAt), warm: 1 })),
    },
  });
  F.stats.warmed = rows.length;
}

// A row at the price robot's newest checked price (market cap moves with it)
function atCheckedPrice(c) {
  const p = Number(c.priceUsd);
  // its quote of the last 15 s; an older one (up to 2 min) only when the list is over 10% away from it
  let q = verifiedQuote(c.baseToken.address);
  if (!q) {
    q = recentQuote(c.baseToken.address, 120000);
    if (q?.price > 0 && Math.abs(p / q.price - 1) < 0.1) q = null;
  }
  if (!q || !(q.price > 0) || (q.status !== "exact" && q.status !== "verified")) return c;
  const mcap = Number(q.mcap) > 0 ? q.mcap : Number(c.marketCap) > 0 ? (c.marketCap * q.price) / p : c.marketCap;
  return { ...c, priceUsd: q.price, marketCap: mcap };
}

function build() {
  let rows = candidates().filter((c) => (c.chainId && c.chainId !== "solana" ? c.chainSafe : verdictOf(c.baseToken.address)?.ok));
  rows = rows.slice(0, ROWS);
  if (rows.length < 5) return null;
  const verdicts = {};
  const refs = {}; // [price 24h ago, price 1h ago] the price robot checked (or a young coin's first trade)
  const sparks = {};
  const pools = {};
  const logos = {};
  const solRows = rows.filter((c) => isSol(c.baseToken.address));
  for (const c of solRows) verdicts[c.baseToken.address] = { ok: true, sell: verdictOf(c.baseToken.address)?.sell || "pending" };
  for (const c of solRows) {
    const r = checkedRefsOf(c.baseToken.address);
    if (r) refs[c.baseToken.address] = r;
  }
  const top = rows.slice(0, LINES);
  const L = globalThis.__sparkHooks?.lines?.(top.filter((c) => isSol(c.baseToken.address)).map((c) => c.baseToken.address)) || { sparks: {}, pools: {} };
  Object.assign(sparks, L.sparks);
  Object.assign(pools, L.pools);
  for (const c of top) {
    const a = c.baseToken.address;
    if (c.chainId && c.chainId !== "solana") {
      const s = chainSpark(c.chainId, a);
      if (s) {
        sparks[a] = thin(s.pts);
        pools[a] = s.pool;
      }
    }
    const d = logoNow(a);
    if (d) logos[a] = d;
  }
  // coin lists carry fields the table never reads; the first screen stays small
  const coins = rows.map(({ sparkline, url, labels, boosts, ...c }) => c);
  const body = { ts: Date.now(), coins, verdicts, refs, sparks, pools };
  F.at = Date.now();
  F.stats.builds++;
  F.body = { plain: gzipSync(JSON.stringify(body)), full: gzipSync(JSON.stringify({ ...body, logos })), rows: rows.length, lines: Object.keys(sparks).length, logos: Object.keys(logos).length };
  return F.body;
}

/** The gzipped answer, never older than 6 s (null while the lists are still loading after a restart). */
export function firstScreenBody(withLogos) {
  F.stats.served++;
  if (!F.body || Date.now() - F.at > 6000) {
    try {
      build();
    } catch {}
  }
  // rows older than a minute are not shown as now
  if (!F.body || Date.now() - F.at > 60000) return null;
  return withLogos ? F.body.full : F.body.plain;
}

async function tick() {
  if (F.busy) return;
  const ease = easeLevel();
  if (ease >= 2 && F.body) return beat("first");
  F.busy = true;
  F.turn++;
  try {
    if (ease === 0 || F.turn % 2 === 0) {
      // the site's own lists, as a visitor would ask for them (they answer at once and refresh behind)
      const jobs = [];
      if (ageOf("exact") > 45000) jobs.push(askSelf("/api/pumpfun-exact", { timeoutMs: 20000 }));
      if (ageOf("live") > 45000) jobs.push(askSelf("/api/pumpfun-live", { timeoutMs: 20000 }));
      if (ageOf("jup") > 4 * 60000) jobs.push(askSelf("/api/jup-coins", { timeoutMs: 30000 }));
      if (jobs.length) await Promise.all(jobs);
    }
    // scam check of the coins that could be on the first screen (verdicts are kept 30 minutes)
    const cand = candidates().slice(0, ROWS * 3);
    const sol = cand.filter((c) => isSol(c.baseToken.address) && (!c.chainId || c.chainId === "solana"));
    await checkCoins(sol.map((c) => ({ mint: c.baseToken.address, price: Number(c.priceUsd) || 0 }))).catch(() => {});
    // rows on other chains: their pools read again (the robot itself reads each pool every 2-4 minutes)
    await refreshNow(cand.filter((c) => c.chainSafe).slice(0, 25).map((c) => ({ chain: c.chainId, addr: c.baseToken.address }))).catch(() => {});
    const b = build();
    // every minute: the price robot checks these rows, and their small charts are recorded
    if (b && F.turn % 3 === 1) {
      const rows = candidates().filter((c) => (c.chainId && c.chainId !== "solana" ? c.chainSafe : verdictOf(c.baseToken.address)?.ok)).slice(0, ROWS);
      notePriceView(rows.map((c) => c.baseToken.address).filter(isSol));
      await askSelf("/api/sparklines", {
        method: "POST",
        timeoutMs: 15000,
        body: { items: rows.map((c, i) => ({ addr: c.baseToken.address, pair: c.pairAddress || "", sym: c.baseToken.symbol || "", chain: c.chainId || "", born: Number(c.createdAt) || Date.parse(c.createdAt || "") || 0, row: i < 12 ? c.pairAddress || "" : undefined })) },
      });
      build();
    }
    // the other tabs' first rows (New, Movers, losers): lines ready before anyone opens them; only while the server isn't busy
    if (ease === 0 || F.turn % 2 === 0) await warmTabs().catch(() => {});
    beat("first");
  } catch (e) {
    beat("first", e);
  } finally {
    F.busy = false;
  }
}

export function startFirstScreen() {
  if (F.timer) return;
  const go = () => {
    clearInterval(F.timer);
    F.busy = false;
    F.timer = setInterval(tick, EVERY);
    F.timer.unref?.();
  };
  go();
  setTimeout(tick, 4000);
  registerRobot({ id: "first", name: "First screen robot", job: "Keeps the coin table's first screen ready (rows, gains, small charts, logos), and the newest coins' and biggest movers' small charts, so every tab opens at once", everyMs: EVERY, restart: go });
}

export const firstScreenStatus = () => ({
  ready: Boolean(F.body),
  builtSecondsAgo: F.at ? Math.round((Date.now() - F.at) / 1000) : null,
  rows: F.body?.rows ?? 0,
  smallCharts: F.body?.lines ?? 0,
  logos: F.body?.logos ?? 0,
  kb: F.body ? { firstVisit: Math.round(F.body.full.length / 1024), later: Math.round(F.body.plain.length / 1024) } : null,
  lists: Object.fromEntries([...F.lists].map(([k, v]) => [k, { coins: v.coins.length, secondsOld: Math.round((Date.now() - v.at) / 1000) }])),
  ...F.stats,
});
