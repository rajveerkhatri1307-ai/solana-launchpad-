// Price robot (started by instrumentation.js, every 2 s): keeps ONE verified quote for every coin
// visitors are looking at (rows on their screens, reported by the table's checker and the per-second
// feed; open coin pages), from real sources only:
//  - a pump.fun coin still on its bonding curve: the curve account on-chain, re-read every 2.5 s while
//    on screen. Exact spot price, market cap (price x supply) and liquidity (the real SOL in the curve
//    x 2, like pools are reported). DexScreener lists such curves too, often seconds to minutes behind.
//  - any other Solana coin: the newest real trades in its most-traded pool (pump.fun's feed, from the
//    shared trade store), Jupiter's live price and DexScreener's most-traded pool; verified when two agree
//  - % changes: where each source says the price was 24h / 1h ago (DexScreener's main pool, Jupiter),
//    re-based to the verified price, so a change always belongs to the price shown next to it. When the
//    two disagree, the coin's real price history decides (GeckoTerminal candles: its price 24h ago, or
//    its first trade when it is younger than the window; pump.fun's trades when the store holds its
//    whole life). A pool that opened well after the coin (its post-graduation pool) never gives the
//    coin's change, and a young coin whose sources both miss its real first trade shows none.
// /api/verify-prices (the table's checker), /api/pumpfun-onchain (the per-second feed's curve prices)
// and /api/quote (coin pages) answer from these quotes; disagreements between sources are logged.
// Status: /api/price-bot (?mint= for one coin), card on /admin.
import { registerRobot, beat } from "./robots";
import { noteLinks } from "./coinLinks";
import fs from "fs";
import os from "os";
import path from "path";
import { readCurves, peekCurve, noCurve, curveReads, curveUnsellable } from "./curveState";
import { getSolUsd } from "./solUsd";
import { noteFeedCoin } from "./feedCoins";
import { pickTradingPool } from "../pickPool";
import { sound } from "../feedTruth";
import { tradeCoin, tradesFor, hasWholeLife } from "./tradeStore";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CYCLE_MS = 2000;
const SEEN_MS = 30000; // a row on a visitor's screen (the table's checker reports every 8-15 s)
const PAGE_MS = 60000; // an open coin page (it asks every 4 s)
const MAX_WATCH = 300;
const CURVE_TTL = 2500; // live curves on screen are re-read this often
const JUP_EVERY = 5000; // Jupiter's live price, per coin
const DEX_EVERY = 20000; // DexScreener's pools (pool choice, liquidity, volume, % changes), per coin (read 10 coins a call)
const DEX_EVERY_PAGE = 12000;
const BUDGET = { jup: 40, dex: 80 }; // calls a minute at most from Hostinger's shared address (other routes use DexScreener too)
const JUP = "https://lite-api.jup.ag/price/v3";
const DEX = "https://api.dexscreener.com/token-pairs/v1/solana";
// Up to 30 coins' pools in one call, but at most 30 pools in all: asked for up to 10 coins at a time (a
// coin's every pool came back for 29 coins of 29 in a test, against 23 of 30 when asked for 30 at once)
const DEX_BATCH = "https://api.dexscreener.com/latest/dex/tokens";
const BATCH_COINS = 10;
const BATCH_POOLS = 24; // expected pools per call, kept under DexScreener's cap of 30
const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const HIST_BUDGET = 4; // GeckoTerminal calls a minute for checking disputed % changes (through gtGate, "warm")
// How long a source's 24h reference stays usable after its last read: a young coin's reference is its
// launch price as that source saw it, which never moves; an older coin's (the price 24h ago) moves slowly
const REF_MS_YOUNG = 10 * 60000;
const REF_MS_OLD = 2 * 60000;
const DAY = 86400000;
const HOUR = 3600000;

const S = (globalThis.__prPriceBot ||= {
  timer: null,
  startedAt: 0,
  busy: false,
  dexBusy: false,
  lastCycleMs: 0,
  seen: new Map(), // mint -> { at, pageAt }
  jup: new Map(), // mint -> { at, price|null, liq, h24 }
  jupPending: new Set(), // coins in a Jupiter read in flight
  dex: new Map(), // mint -> main-pool figures | { at, none: true }
  dexWait: new Map(), // mint -> pending DexScreener read
  quotes: new Map(), // mint -> quote
  issues: [],
  lastIssue: new Map(), // mint:kind -> time
  calls: { jup: [], dex: [] },
  sol: { usd: 0, at: 0 },
  totals: { cycles: 0, served: 0, jupCalls: 0, dexCalls: 0, failed: 0, dexBehindCurve: 0, jupOff: 0, conflicts: 0, unsellable: 0 },
});
S.hist ||= new Map(); // mint -> the coin's real price history used to check % changes
S.refs ||= new Map(); // mint -> { dex, jup: { b, at } }: each source's last 24h reference price (where it says the price was)
S.failedBy ||= { jup: 0, dex: 0, history: 0, busy: 0 };
S.pause ||= { jup: 0, dex: 0 }; // a source that answered "too many requests" rests 20 s
// counts a failed call; a 429 (too many requests) pauses that source for 20 s
function failed(src, e) {
  S.totals.failed += 1;
  S.failedBy[src] = (S.failedBy[src] || 0) + 1;
  if (String(e?.message) === "429" && src in S.pause) {
    S.pause[src] = Date.now() + 20000;
    S.failedBy.busy += 1;
  }
}
const paused = (src) => S.pause[src] > Date.now();
// A coin's first real trade never changes: kept in a temp file, so a restart doesn't look them up again
const LAUNCH_FILE = path.join(os.tmpdir(), "createcrypto-launch-prices-v1.json");
function loadLaunches() {
  try {
    const j = JSON.parse(fs.readFileSync(LAUNCH_FILE, "utf8"));
    for (const [m, v] of Object.entries(j || {})) if (v?.px > 0 && !S.hist.get(m)?.launch) S.hist.set(m, { ...(S.hist.get(m) || {}), launch: v });
  } catch {}
}
function saveLaunches() {
  if (S.saveT) return;
  S.saveT = setTimeout(() => {
    S.saveT = null;
    const o = {};
    const day2 = Date.now() - 2 * DAY;
    for (const [m, h] of S.hist) if (h.launch?.px > 0 && (h.launch.t || 0) > day2) o[m] = h.launch;
    try {
      fs.writeFileSync(LAUNCH_FILE, JSON.stringify(o));
    } catch {}
  }, 30000);
  S.saveT.unref?.();
}
S.calls.gt ||= [];
S.totals.histCalls ||= 0;
S.totals.gainsFixed ||= 0;

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const near = (a, b, tol) => a > 0 && b > 0 && Math.abs(a / b - 1) <= tol;
const r2 = (v) => Number(v.toFixed(2));

function used(kind) {
  const a = S.calls[kind];
  const t = Date.now() - 60000;
  while (a.length && a[0] < t) a.shift();
  return a.length;
}

async function getJson(url, ms = 6000) {
  const r = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// Coins a visitor has on screen (page = an open coin page)
export function notePriceView(mints, { page = false } = {}) {
  const now = Date.now();
  for (const m of Array.isArray(mints) ? mints : [mints]) {
    if (!MINT_RE.test(String(m || ""))) continue;
    const prev = S.seen.get(m);
    S.seen.delete(m);
    S.seen.set(m, { at: now, pageAt: page ? now : prev?.pageAt || 0 });
  }
  while (S.seen.size > 3000) S.seen.delete(S.seen.keys().next().value);
}

const onPage = (m) => Date.now() - (S.seen.get(m)?.pageAt || 0) < PAGE_MS;
function watched() {
  const now = Date.now();
  const out = [];
  const all = [...S.seen];
  for (let i = all.length - 1; i >= 0 && out.length < MAX_WATCH; i--) {
    const [m, s] = all[i];
    if (now - s.at < SEEN_MS || now - s.pageAt < PAGE_MS) out.push(m);
  }
  return out;
}

async function solUsd() {
  if (S.sol.usd > 0 && Date.now() - S.sol.at < 10000) return S.sol.usd;
  const p = Number(await getSolUsd().catch(() => 0)) || 0;
  if (p > 0) S.sol = { usd: p, at: Date.now() };
  return S.sol.usd;
}

// Jupiter's live price (its last real swaps across every pool), 50 coins a call
async function refreshJupiter(mints, every = JUP_EVERY) {
  const now = Date.now();
  const due = mints.filter((m) => now - (S.jup.get(m)?.at || 0) >= every && !S.jupPending.has(m));
  const parts = [];
  for (let i = 0; i < due.length; i += 50) parts.push(due.slice(i, i + 50));
  await Promise.all(
    parts.map(async (part) => {
      if (used("jup") >= BUDGET.jup || paused("jup")) return;
      S.calls.jup.push(Date.now());
      S.totals.jupCalls += 1;
      for (const m of part) S.jupPending.add(m);
      try {
        const d = await getJson(`${JUP}?ids=${part.join(",")}`, 5000);
        const at = Date.now();
        for (const m of part) {
          const v = d?.[m];
          S.jup.set(m, { at, price: num(v?.usdPrice) > 0 ? num(v.usdPrice) : null, liq: num(v?.liquidity), h24: num(v?.priceChange24h), born: Date.parse(v?.createdAt || "") || null, pad: v?.launchpad || null });
        }
      } catch (e) {
        failed("jup", e);
      } finally {
        for (const m of part) S.jupPending.delete(m);
      }
    })
  );
  if (S.jup.size > 4000) for (const [m, v] of S.jup) if (Date.now() - v.at > 300000) S.jup.delete(m);
}

// DexScreener: every pool of the coin, the one trading most right now (pickPool.js rule; a curve read
// finished on-chain is never the pick, even while its pair still shows the last hour's trades)
function dexFigures(list, mint) {
  const at = Date.now();
  const p = pickTradingPool(list, mint, "solana", { done: Boolean(peekCurve(mint)?.complete) });
  if (!p || !(num(p.priceUsd) > 0)) return { at, none: true };
  noteFeedCoin(mint, p.dexId);
  const mine = list.filter((x) => x?.baseToken?.address === mint && x.pairCreatedAt);
  const first = mine.length ? Math.min(...mine.map((x) => Number(x.pairCreatedAt))) : null;
  const opened = Number(p.pairCreatedAt || 0);
  // The coin's pump.fun curve when the coin trades elsewhere now (it graduated): DexScreener keeps that pair's
  // last price (where the curve ended) and its change since the curve's first trade, i.e. the coin's launch
  // (the pair at the curve account read on-chain, else the oldest pump.fun pair: other pairs can carry that label)
  const pda = peekCurve(mint)?.pda;
  const cp = mine
    .filter((x) => x.dexId === "pumpfun" && x.pairAddress !== p.pairAddress && num(x.priceUsd) > 0)
    .sort((a, b) => (b.pairAddress === pda) - (a.pairAddress === pda) || Number(a.pairCreatedAt) - Number(b.pairCreatedAt))[0];
  const pools = mine.filter((x) => x.dexId !== "pumpfun").map((x) => Number(x.pairCreatedAt)).filter((t) => t > 0);
  return {
    at,
    n: list.filter((x) => x?.baseToken?.address === mint).length, // the coin's own pools (batch reads check it)
    price: num(p.priceUsd),
    m5: num(p.priceChange?.m5),
    h1: num(p.priceChange?.h1),
    h6: num(p.priceChange?.h6),
    h24: num(p.priceChange?.h24),
    mcap: num(p.marketCap) || num(p.fdv),
    liq: num(p.liquidity?.usd),
    vol: num(p.volume?.h24),
    pool: p.pairAddress,
    dexId: p.dexId,
    onCurve: p.dexId === "pumpfun",
    opened: opened || null,
    first,
    // grad: when the coin's first other pool opened (its graduation)
    curve: cp
      ? { price: num(cp.priceUsd), h24: num(cp.priceChange?.h24), opened: Number(cp.pairCreatedAt) || 0, grad: pools.length ? Math.min(...pools) : 0, trades: Number(cp.txns?.h24?.buys || 0) + Number(cp.txns?.h24?.sells || 0) }
      : null,
  };
}

export function dexMain(mint, maxAgeMs = DEX_EVERY) {
  const hit = S.dex.get(mint);
  if (hit && Date.now() - hit.at < maxAgeMs) return Promise.resolve(hit.none ? null : hit);
  if (S.dexWait.has(mint)) return S.dexWait.get(mint);
  const old = hit && !hit.none ? hit : null;
  if (used("dex") >= BUDGET.dex || paused("dex")) return Promise.resolve(old);
  S.calls.dex.push(Date.now());
  S.totals.dexCalls += 1;
  S.totals.dexSingle = (S.totals.dexSingle || 0) + 1;
  const p = getJson(`${DEX}/${mint}`, 6000)
    .then((pairs) => {
      const f = dexFigures(Array.isArray(pairs) ? pairs : [], mint);
      S.dex.set(mint, f);
      return f.none ? null : f;
    })
    .catch((e) => {
      failed("dex", e);
      return old;
    })
    .finally(() => S.dexWait.delete(mint));
  S.dexWait.set(mint, p);
  if (S.dex.size > 4000) for (const [m, v] of S.dex) if (Date.now() - v.at > 600000) S.dex.delete(m);
  return p;
}

// Several coins' pools in one call. An answer holding DexScreener's 30 pools may have cut some off: a coin
// that came back with fewer pools than its last full read, or none, is read on its own instead.
async function dexBatch(mints) {
  if (used("dex") >= BUDGET.dex || paused("dex")) return [];
  S.calls.dex.push(Date.now());
  S.totals.dexCalls += 1;
  S.totals.dexBatched = (S.totals.dexBatched || 0) + mints.length;
  const p = getJson(`${DEX_BATCH}/${mints.join(",")}`, 8000).then(
    (j) => {
      const all = Array.isArray(j?.pairs) ? j.pairs : [];
      const capped = all.length >= 30;
      const pairs = all.filter((x) => x?.chainId === "solana");
      for (const x of pairs) if (x?.info) noteLinks("solana", x.baseToken?.address, [...(x.info.websites || []), ...(x.info.socials || [])].map((l) => l?.url));
      const alone = [];
      for (const m of mints) {
        const own = pairs.filter((x) => x?.baseToken?.address === m);
        if (capped && (!own.length || own.length < (S.dex.get(m)?.n || 1))) {
          alone.push(m);
          continue;
        }
        S.dex.set(m, dexFigures(own, m));
      }
      return alone;
    },
    (e) => {
      failed("dex", e);
      return [];
    }
  );
  for (const m of mints) S.dexWait.set(m, p.then(() => { const d = S.dex.get(m); return d && !d.none ? d : null; }));
  try {
    return await p;
  } finally {
    for (const m of mints) S.dexWait.delete(m);
  }
}

S.dexQueued ||= new Set(); // coins a running refresh will read (another refresh leaves them to it)
async function refreshDex(mints) {
  const now = Date.now();
  const due = mints
    .filter((m) => {
      const d = S.dex.get(m);
      return !S.dexWait.has(m) && !S.dexQueued.has(m) && (!d || now - d.at >= (onPage(m) ? DEX_EVERY_PAGE : DEX_EVERY));
    })
    .sort((a, b) => (S.dex.get(a)?.at || 0) - (S.dex.get(b)?.at || 0));
  if (!due.length) return;
  due.forEach((m) => S.dexQueued.add(m));
  try {
    await readDexDue(due);
  } finally {
    due.forEach((m) => S.dexQueued.delete(m));
  }
}

async function readDexDue(due) {
  // coins with many pools would crowd a batch out: they keep their own call
  const alone = due.filter((m) => (S.dex.get(m)?.n || 0) > 8);
  const batches = [];
  let cur = [];
  let pools = 0;
  for (const m of due) {
    if ((S.dex.get(m)?.n || 0) > 8) continue;
    const n = S.dex.get(m)?.n || 2; // a coin never read yet: most have one or two
    if (cur.length && (cur.length >= BATCH_COINS || pools + n > BATCH_POOLS)) {
      batches.push(cur);
      cur = [];
      pools = 0;
    }
    cur.push(m);
    pools += n;
  }
  if (cur.length) batches.push(cur);
  let i = 0;
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      while (i < batches.length && used("dex") < BUDGET.dex && !paused("dex")) alone.push(...(await dexBatch(batches[i++])));
    })
  );
  let k = 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (k < alone.length && used("dex") < BUDGET.dex && !paused("dex")) await dexMain(alone[k++], 0);
    })
  );
}

async function refreshCurves(mints) {
  const pump = mints.filter((m) => !noCurve(m) && !peekCurve(m)?.complete);
  const site = mints.some((m) => globalThis.__prSiteMints?.has?.(m));
  await Promise.all([pump.length ? readCurves(pump, { ttl: CURVE_TTL, prio: "live" }) : null, site ? refreshSiteCurves() : null]);
}

// Coins launched on CreateCrypto trade on Meteora's bonding curve, not pump.fun's: their curve is read on-chain by the curve
// route (/api/curve?all=1, every launch in one read, kept 20 s), which leaves the list on globalThis.__prSearchSite with the
// time of that read. On-screen site launches ask for it again when it is over 12 s old (one ask at a time).
const SITE_EVERY = 12_000;
let siteAsk = null;
let siteAskAt = 0;
function refreshSiteCurves() {
  const s = globalThis.__prSearchSite;
  if ((s && Date.now() - s.at < SITE_EVERY) || siteAsk || Date.now() - siteAskAt < SITE_EVERY / 2 || typeof globalThis.__prAskSelf !== "function") return siteAsk;
  siteAskAt = Date.now();
  siteAsk = globalThis
    .__prAskSelf("/api/curve?all=1", { timeoutMs: 20000 })
    .catch(() => null)
    .finally(() => (siteAsk = null));
  return siteAsk;
}
function siteCurve(mint, now) {
  const s = globalThis.__prSearchSite;
  if (!s || now - s.at > 90_000) return null;
  const c = (s.coins || []).find((x) => x?.mint === mint);
  if (!c || c.graduated || !(c.priceSol > 0)) return null;
  return { priceSol: c.priceSol, realSol: Number(c.liquiditySol ?? c.solRaised) || 0, supply: c.supply || 1e9, pool: c.pool || null, at: s.at };
}

// The price real trades are setting now in the coin's own pool (shared trade store; no new read):
// the median of the newest trades (up to 3, of $1 or more, within 10 s of the newest)
function tradePrice(mint, pool) {
  const c = tradeCoin(mint);
  const all = c?.trades || [];
  if (!all.length || !pool) return null;
  const own = tradesFor(c, pool).filter((t) => t.price > 0 && t.usd >= 1);
  if (!own.length) return null;
  const newest = own[own.length - 1];
  const recent = [];
  for (let i = own.length - 1; i >= 0 && recent.length < 3; i--) {
    const t = own[i];
    if (newest.ms - t.ms > 10000) break;
    recent.push(t.price);
  }
  recent.sort((a, b) => a - b);
  const n = recent.length;
  const mid = n % 2 ? recent[(n - 1) / 2] : (recent[n / 2 - 1] + recent[n / 2]) / 2;
  return { price: mid, n, ageMs: Date.now() - newest.ms };
}

// Logs a problem (once every 10 min per coin and kind) and counts it; true when it was new
function issue(mint, kind, text, total) {
  const key = `${mint}:${kind}`;
  if (Date.now() - (S.lastIssue.get(key) || 0) < 600000) return false;
  S.lastIssue.set(key, Date.now());
  if (S.lastIssue.size > 5000) S.lastIssue.clear();
  S.issues.push({ t: Date.now(), mint, kind, text });
  if (S.issues.length > 60) S.issues.splice(0, S.issues.length - 60);
  if (total) S.totals[total] = (S.totals[total] || 0) + 1;
  return true;
}

// Exact curve prices the robot reads (every ~2.5 s for coins on screen) are also points of the coins'
// small charts (api/sparklines reads them): a young coin's line shows its real moves for every visitor,
// at no extra read. One price per second, the last 30 minutes.
const FINE = (globalThis.__prFine ||= new Map());
function noteFine(mint, atMs, price) {
  if (!(price > 0) || !(atMs > 0)) return;
  const t = Math.floor(atMs / 1000);
  let a = FINE.get(mint);
  if (!a) FINE.set(mint, (a = []));
  const last = a[a.length - 1];
  if (last && t < last[0]) return;
  if (last && t === last[0]) last[1] = price;
  else if (last && last[1] === price && t - last[0] < 30) return; // unchanged: one point per 30 s is enough
  else a.push([t, price]);
  const cut = t - 1800;
  while (a.length && (a[0][0] < cut || a.length > 1200)) a.shift();
  if (FINE.size > 3000) for (const [m, v] of FINE) if (!v.length || v[v.length - 1][0] < cut) FINE.delete(m);
}

function computeQuote(mint) {
  const now = Date.now();
  const sol = S.sol.usd;
  const cv = peekCurve(mint);
  const dx = S.dex.get(mint);
  const dex = dx && !dx.none && now - dx.at < 120000 ? dx : null;
  const jp = S.jup.get(mint);
  const jup = jp?.price > 0 && now - jp.at < 20000 ? jp : null;
  const q = {
    mint,
    at: now,
    price: null,
    status: "unverified",
    src: null,
    sources: {},
    mcap: null,
    liq: null,
    vol: dex?.vol ?? null,
    onCurve: false,
    pool: dex?.pool || null,
    dexId: dex?.dexId || null,
    dexPrice: dex?.price ?? null,
    dexAt: dex?.at || 0,
    pc: { m5: null, h1: null, h6: null, h24: null },
    pcStatus: { h24: "none", h1: "none" },
    pcBase: { h24: null, h1: null },
    pcSrc: { h24: null, h1: null },
    poolNot24h: false,
    jupH24: jup?.h24 ?? null,
    born: null,
  };
  if (jup) q.sources.jup = jup.price;
  if (dex && now - dex.at < 60000) q.sources.dex = dex.price;

  if (cv && !cv.complete && cv.solQuote && cv.priceSol > 0 && sol > 0 && now - cv.at < 15000) {
    // Still on its bonding curve: the curve account is the market (exact)
    const price = cv.priceSol * sol;
    Object.assign(q, {
      price,
      src: "curve",
      status: "exact",
      onCurve: true,
      mcap: price * (cv.supply || 1e9),
      liq: cv.realSol > 0 ? cv.realSol * sol * 2 : 0,
      realSol: cv.realSol,
      // holds no SOL to pay sellers: the coin can be bought but not sold (the safety check hides it)
      unsellable: curveUnsellable(cv, sol),
      curveAt: cv.at,
      priceAt: cv.at,
      pool: cv.pda || q.pool,
    });
    q.sources.curve = price;
    noteFine(mint, cv.at, price);
  } else if (siteCurve(mint, now) && sol > 0) {
    // A coin launched on CreateCrypto, still on its Meteora bonding curve: the curve read on-chain is its market
    const sc = siteCurve(mint, now);
    const price = sc.priceSol * sol;
    Object.assign(q, {
      price,
      src: "curve",
      status: now - sc.at < 15000 ? "exact" : "single",
      onCurve: true,
      mcap: price * sc.supply,
      liq: sc.realSol > 0 ? sc.realSol * sol * 2 : 0,
      realSol: sc.realSol,
      curveAt: sc.at,
      priceAt: sc.at,
      pool: sc.pool || q.pool,
      siteCurve: true,
    });
    q.sources.curve = price;
    noteFine(mint, sc.at, price);
  } else {
    const tr = tradePrice(mint, dex?.pool);
    const trOk = tr && tr.n >= 2 && tr.ageMs < 120000 ? tr : null;
    if (trOk) q.sources.trades = trOk.price;
    // when each source's figure was read: two sources only verify each other while both are recent (on a
    // coin moving fast, a 20-second-old Jupiter price and a minute-old DexScreener one can agree on a
    // price the market already left)
    const seenAt = { trades: trOk ? now - trOk.ageMs : 0, jup: jup?.at || 0, dex: dex?.at || 0 };
    const recent = (k) => now - (seenAt[k] || 0) <= (k === "jup" ? 15000 : k === "dex" ? 45000 : 60000);
    // a recent source first: newest real trades in the coin's own pool (last minute) > Jupiter > DexScreener;
    // with none recent, the newest figure
    const order = [trOk && ["trades", trOk.price], jup && ["jup", jup.price], q.sources.dex && ["dex", q.sources.dex]].filter(Boolean);
    const pick = order.find(([k]) => recent(k)) || order.sort((x, y) => seenAt[y[0]] - seenAt[x[0]])[0] || null;
    if (pick) {
      [q.src, q.price] = pick;
      const others = Object.entries(q.sources).filter(([k]) => k !== q.src && recent(k));
      const agree = recent(q.src) && others.filter(([, v]) => near(v, q.price, 0.03)).length;
      q.status = agree ? "verified" : others.length ? "conflict" : "single";
      // two sources that agree with each other outvote one that doesn't
      if (q.status === "conflict" && others.length >= 2 && near(others[0][1], others[1][1], 0.03)) {
        [q.src, q.price] = others[0];
        q.status = "verified";
      }
      q.priceAt = seenAt[q.src] || null;
    }
    if (dex?.price > 0 && dex.mcap > 0 && q.price > 0) q.mcap = (dex.mcap / dex.price) * q.price;
    q.liq = dex?.liq ?? null;
    q.onCurve = Boolean(dex?.onCurve) && !cv?.complete;
  }

  Object.assign(q, pctChanges(mint, q.price, dex, jup, now));
  return q;
}

// The coin's birth (its first possible trade): the earliest of DexScreener's and GeckoTerminal's oldest
// pools and, for a coin made on a launchpad (pump.fun…: it trades from the moment it is made), Jupiter's
// token creation time. A coin's main pool can be much younger than the coin; a plain token can be
// minted long before any pool exists, so its mint time alone isn't its birth.
function bornOf(mint, dex, jup) {
  const pad = jup?.pad || peekCurve(mint)?.pda;
  const xs = [pad ? jup?.born : 0, dex?.first, S.hist.get(mint)?.born].filter((x) => x > 0);
  return xs.length ? Math.min(...xs) : 0;
}

// The coin's real price at the start of the window, when known: 24h ago (GeckoTerminal's 5-minute
// candles of the pool that traded then) or, for a coin younger than a day, its first real trade
// (pump.fun's feed when the trade store holds its whole life, else GeckoTerminal's first candle)
function historyBase(mint, now, born, young) {
  const H = S.hist.get(mint);
  if (young) {
    // sure: read from pump.fun's own trades while they held the coin's whole life (its very first trade);
    // GeckoTerminal can list a new pool a minute late, after the first trades
    if (H?.launch?.px > 0) return { kind: "launch", px: H.launch.px, sure: H.launch.from === "pump.fun trades" };
    const c = born > 0 ? tradeCoin(mint) : null;
    if (c && hasWholeLife(c, born)) {
      const t = c.trades.find((x) => x.price > 0);
      if (t) {
        const h = H || {};
        h.launch = { px: t.price, t: t.ms, at: now, from: "pump.fun trades" };
        S.hist.set(mint, h);
        saveLaunches();
        return { kind: "launch", px: t.price, sure: true };
      }
    }
    return null;
  }
  const h = H?.hist;
  const t = now - DAY;
  if (!h?.candles?.length || now > h.until || h.candles[0][0] > t) return null;
  let px = null;
  for (const [ts, c] of h.candles) {
    if (ts > t) break;
    px = c;
  }
  return px > 0 ? { kind: "24h", px } : null;
}

// % changes, each with the reference price it is measured from (where the price was 24h / 1h ago).
// Every source's reference is its own price and change: DexScreener's main pool and Jupiter (24h).
//   verified: two sources agree (within 3%), or one matches the coin's real price history / launch price
//   history:  the sources miss the real reference: the real price 24h ago (GeckoTerminal candles), or for a
//             coin under a day old its launch price (its pump.fun curve's record, or pump.fun's own first trade)
//   single:   one source, nothing to check it against yet, or one fixed source while they disagree (pcDisputed)
//   wrong:    (1h only) a coin under an hour old whose sources miss its first trade (GeckoTerminal's read): none
function pctChanges(mint, price, dex, jup, now) {
  const born = bornOf(mint, dex, jup);
  const opened = dex?.opened || 0;
  // a pool that opened well after the coin (e.g. after graduation) measures from its own opening price
  // (DexScreener sometimes gives no opening time for such a pool: with the coin's own curve on record it is one)
  const late = (w) => born > 0 && (opened > 0 ? now - opened < w && opened - born > 600000 : Boolean(dex?.curve?.opened) && now - born < w);
  const out = {
    pc: { m5: null, h1: null, h6: null, h24: null },
    pcStatus: { h24: "none", h1: "none" },
    pcBase: { h24: null, h1: null },
    pcSrc: { h24: null, h1: null },
    born: born || null,
    poolNot24h: late(DAY),
  };
  if (!(price > 0)) return out;
  const pct = (b) => (b > 0 ? r2((price / b - 1) * 100) : null);
  const baseOf = (p, ch) => (p > 0 && ch != null && ch > -100 ? p / (1 + ch / 100) : null);
  if (dex?.price > 0) {
    for (const [k, w] of [["m5", 300000], ["h6", 6 * HOUR]]) {
      if (dex[k] != null && !late(w)) out.pc[k] = dex[k] > -100 ? pct(baseOf(dex.price, dex[k])) : dex[k];
    }
  }
  const young = born > 0 && now - born < DAY;
  const ref = historyBase(mint, now, born, young);

  // 24h
  let bd = late(DAY) ? null : baseOf(dex?.price, dex?.h24);
  let bj = baseOf(jup?.price, jup?.h24);
  // Each source's reference is remembered for a while: a source whose latest read is a few seconds old
  // (Jupiter is read every 5 s, DexScreener every 20 s, and either can be busy) still says where it measures
  // from, so a coin's figure never flips from one source's to the other's as their reads age
  const R = S.refs.get(mint) || {};
  const keep = young ? REF_MS_YOUNG : REF_MS_OLD;
  if (bd) R.dex = { b: bd, at: now };
  else if (R.dex && now - R.dex.at < keep && !late(DAY)) bd = R.dex.b;
  if (bj) R.jup = { b: bj, at: now };
  else if (R.jup && now - R.jup.at < keep) bj = R.jup.b;
  if (R.dex || R.jup) {
    S.refs.set(mint, R);
    if (S.refs.size > 4000) S.refs.delete(S.refs.keys().next().value);
  }
  const cvNow = peekCurve(mint);
  const onCurveNow = Boolean((cvNow && !cvNow.complete) || dex?.onCurve);
  // A young pump.fun coin that left its curve: its launch price from DexScreener's record of that curve
  // (checked against pump.fun's own first trade: 0.05% apart). After a real curve life (its first pool opened
  // over 3 min after the curve) = the curve's first trade: its last price / (1 + its change since then); a curve
  // bought out at launch = the curve's last price, where its pool opened (nobody could trade before). Jupiter
  // and the pool can start counting minutes later (JESUS: +1,216% and +176% where the coin rose +3,830%).
  let bc = null;
  const cr = young && !onCurveNow ? dex?.curve : null;
  if (cr && cr.price > 0 && cr.opened > 0 && born > 0 && Math.abs(cr.opened - born) < 120000 && now - cr.opened < DAY) {
    if (cr.grad > 0 && cr.grad - cr.opened <= 180000) bc = cr.price;
    // no opening time for the pool it moved to: 100+ trades on the curve are a real curve life too
    else if ((cr.grad > 0 || cr.trades >= 100) && cr.h24 != null && cr.h24 > -100) bc = cr.price / (1 + cr.h24 / 100);
  }
  // a launch price never moves: kept through the coin's first day (a read that missed the curve pair, e.g. a
  // full batch answer, doesn't take it away)
  if (bc) R.cur = { b: bc, at: now };
  else if (R.cur && young && !onCurveNow) bc = R.cur.b;
  if (bc) S.refs.set(mint, R);
  const c = [];
  if (bd) c.push(["dex", bd]);
  if (bj) c.push(["jup", bj]);
  // The source used when the two disagree and the coin's real history doesn't settle it, always the same one
  // for the same kind of coin: a young coin off its bonding curve, Jupiter's coin-level figure (its main pool
  // can have opened after the coin's first trades); any other coin, its main pool's own (DexScreener; for a
  // coin on its curve that is the curve itself, which opened with the coin)
  const pick = () => (young && !onCurveNow ? c.find((x) => x[0] === "jup") : c.find((x) => x[0] === "dex")) || c[0];
  let r24 = ["none", null, null];
  let disputed = false;
  // the coin's launch price: from its curve's record, else a sure first-trade read
  const launchPx = bc || (ref?.kind === "launch" && ref.sure ? ref.px : null);
  if (bc) {
    // a source measuring from the same first trade confirms it; else the launch price itself is the reference
    const m = c.map(([k, b]) => [k, Math.abs(b / bc - 1)]).filter((x) => x[1] <= 0.12).sort((a, b) => a[1] - b[1])[0];
    r24 = m ? ["verified", bc, `${m[0]}+curve`] : ["history", bc, "first trade (its curve)"];
  } else if (c.length === 2 && near(c[0][1], c[1][1], 0.03)) r24 = ["verified", c[0][1], "dex+jup"];
  else if (ref) {
    // a first trade is a looser reference (sources start from slightly different first prices)
    const tol = ref.kind === "launch" ? 0.12 : 0.1;
    const m = c.map(([k, b]) => [k, b, Math.abs(b / ref.px - 1)]).filter((x) => x[2] <= tol).sort((a, b) => a[2] - b[2])[0];
    if (m) r24 = ["verified", m[1], `${m[0]}+history`];
    // the real price 24h ago, or a first trade read from pump.fun's own trades: that is the reference
    else if (ref.kind === "24h" || !c.length || ref.sure) r24 = ["history", ref.px, ref.kind === "24h" ? "history" : "first trade"];
    else {
      // a young coin whose sources all miss the first trade GeckoTerminal recorded (it can list a new pool a
      // minute late, after the first trades): the source's own figure for that kind of coin stays
      const p = pick();
      r24 = ["single", p[1], `${p[0]} (first trade differs)`];
    }
  } else if (c.length === 1) r24 = ["single", c[0][1], c[0][0]];
  else if (c.length === 2) {
    // the sources disagree and the real history isn't known yet (the robot looks it up first): one source's
    // figure is shown meanwhile, the same one every time, never a figure that flips with each read
    const p = pick();
    r24 = ["single", p[1], `${p[0]} (sources differ)`];
    disputed = true;
  }
  [out.pcStatus.h24, out.pcBase.h24, out.pcSrc.h24] = r24;
  out.pcDisputed = disputed;
  out.pc.h24 = pct(out.pcBase.h24);
  // a coin that lost (almost) everything has no reference price: the source's own -100% passes through
  if (out.pc.h24 == null && r24[0] === "none" && !late(DAY) && dex?.h24 != null && dex.h24 <= -100) out.pc.h24 = -100;

  // 1h: DexScreener's main pool (Jupiter's price API gives no 1h change)
  const b1 = late(HOUR) ? null : baseOf(dex?.price, dex?.h1);
  const under1h = born > 0 && now - born < HOUR + 120000;
  if (b1) {
    const lp = launchPx || (ref?.kind === "launch" ? ref.px : null);
    if (under1h && lp) {
      // under an hour old: its 1h change is its change since its first real trade
      if (near(b1, lp, 0.12)) [out.pcStatus.h1, out.pcBase.h1, out.pcSrc.h1] = ["verified", b1, "dex+history"];
      else if (launchPx) [out.pcStatus.h1, out.pcBase.h1, out.pcSrc.h1] = ["history", launchPx, "first trade"];
      else out.pcStatus.h1 = "wrong";
    } else [out.pcStatus.h1, out.pcBase.h1, out.pcSrc.h1] = ["single", b1, "dex"];
  } else if (under1h && launchPx) {
    // under an hour old and its main pool opened after its first trades (graduated): from its launch price
    [out.pcStatus.h1, out.pcBase.h1, out.pcSrc.h1] = ["history", launchPx, "first trade"];
  } else if (!late(HOUR) && dex?.h1 != null && dex.h1 <= -100) out.pc.h1 = -100;
  out.pc.h1 = out.pc.h1 ?? pct(out.pcBase.h1);
  return out;
}

// A 24h change the site shows from another list (e.g. pump.fun's own figure): when it matches the
// coin's real history, its reference price (where it says the price was 24h ago); else null
export function shownChangeMatches(mint, price, h24) {
  const q = S.quotes.get(mint);
  if (!q || !(price > 0) || h24 == null || !(h24 > -100)) return null;
  const now = Date.now();
  const born = q.born || 0;
  const ref = historyBase(mint, now, born, born > 0 && now - born < DAY);
  if (!ref) return null;
  const b = price / (1 + h24 / 100);
  return near(b, ref.px, ref.kind === "launch" ? 0.12 : 0.1) ? b : null;
}

// GeckoTerminal, through the site's gate (cached, budgeted; "warm" never waits, so charts keep room)
async function gtJson(path) {
  S.calls.gt.push(Date.now());
  S.totals.histCalls += 1;
  const r = await fetch(GT + path, { headers: { Accept: "application/json;version=20230302", "x-pr-prio": "warm" }, cache: "no-store", signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
const candlesOf = (d, pool, sec) =>
  (sound(d?.data?.attributes?.ohlcv_list, pool, sec) || [])
    .map((x) => [Number(x[0]) * 1000, num(x[1]), num(x[4])])
    .filter((x) => x[0] > 0 && x[1] > 0 && x[2] > 0)
    .sort((a, b) => a[0] - b[0]);

// Looks up the real price history a coin's disputed % change needs (one or two GeckoTerminal calls)
async function lookupHistory(mint, born) {
  const H = S.hist.get(mint) || {};
  S.hist.set(mint, H);
  H.busy = true;
  try {
    const now = Date.now();
    const cv = peekCurve(mint);
    // first candles from the coin's birth: 1-minute candles of its first 99 minutes (at most 100, so
    // the oldest is always among them)
    const firstOf = async (pool, from) =>
      candlesOf(await gtJson(`/pools/${pool}/ohlcv/minute?aggregate=1&before_timestamp=${Math.floor(from / 1000) + 5940}&limit=100&token=${mint}&currency=usd`), pool, 60);
    if (born > 0 && now - born < DAY && cv?.pda) {
      // a pump.fun coin: it launched on its bonding curve (GeckoTerminal's pool address = the curve account)
      let list = await firstOf(cv.pda, born);
      let from = "first trade on its bonding curve (GeckoTerminal)";
      // Its whole curve was bought at launch (often in the launch transaction itself) and it moved to a
      // pool right away: nobody else could trade at the curve's price, so its first market price is the
      // first trade in that pool, where the sources measure from
      const dx = S.dex.get(mint);
      if (cv.complete && dx?.pool && dx.pool !== cv.pda && dx.opened > 0 && dx.opened - born <= 180000) {
        list = await firstOf(dx.pool, born);
        from = "first trade after its curve filled at launch (GeckoTerminal)";
      }
      H.launch = list.length ? { px: list[0][1], t: list[0][0], at: now, from } : { none: true, at: now };
      if (list.length) saveLaunches();
      return;
    }
    if (!H.pools || now - H.poolsAt > 3 * HOUR) {
      const d = await gtJson(`/tokens/${mint}/pools?page=1`);
      H.pools = (d?.data || [])
        .map((p) => ({ addr: p?.attributes?.address, dex: p?.relationships?.dex?.data?.id || "", created: Date.parse(p?.attributes?.pool_created_at || "") || 0, vol: num(p?.attributes?.volume_usd?.h24) || 0 }))
        .filter((p) => p.addr && p.created > 0);
      H.poolsAt = now;
      H.born = H.pools.length ? Math.min(...H.pools.map((p) => p.created)) : null;
    }
    const b = Math.min(born > 0 ? born : Infinity, H.born > 0 ? H.born : Infinity);
    if (!Number.isFinite(b)) {
      H.hist = { none: true, at: now };
      return;
    }
    if (now - b < DAY) {
      // under a day old: its first real trade, in the pool it launched in (if GeckoTerminal lists it;
      // pools made in the same minute: a launchpad's curve first, else the busiest)
      const first = [...H.pools].sort((x, y) => x.created - y.created || (/pump|curve|launch|dbc/.test(y.dex) ? 1 : 0) - (/pump|curve|launch|dbc/.test(x.dex) ? 1 : 0) || y.vol - x.vol)[0];
      if (!first || first.created - b > 900000) {
        H.launch = { none: true, at: now };
        return;
      }
      const list = await firstOf(first.addr, first.created);
      H.launch = list.length ? { px: list[0][1], t: list[0][0], at: now, from: "first trade in its first pool (GeckoTerminal)" } : { none: true, at: now };
      if (list.length) saveLaunches();
      return;
    }
    // over a day old: the busiest pool that already traded 24h ago, its newest 15-minute candles (100
    // reach about 25 hours back). Its prices are put in the site's units by its latest close vs the
    // verified price now, so its own 24h change is compared (a pool quoted in an odd token, or trading
    // at its own premium, is more than 15% off the coin's price and isn't used)
    const t24 = now - DAY;
    const olds = H.pools.filter((p) => p.created < t24).sort((x, y) => y.vol - x.vol);
    if (!olds.length) {
      H.hist = { none: true, at: now };
      return;
    }
    const list = candlesOf(await gtJson(`/pools/${olds[0].addr}/ohlcv/minute?aggregate=15&limit=100&token=${mint}&currency=usd`), olds[0].addr, 900);
    const last = list.at(-1);
    const px = S.quotes.get(mint)?.price;
    const k = last && px > 0 && now - last[0] < 3 * HOUR ? last[2] / px : 0;
    H.hist =
      k > 0.85 && k < 1.15 && list[0][0] <= t24
        ? { pool: olds[0].addr, k: r2(k * 1000) / 1000, candles: list.map((x) => [x[0], x[2] / k]), at: now, until: now + 3 * HOUR }
        : { none: true, at: now, why: !list.length ? "no candles" : !k ? "no recent trade" : list[0][0] > t24 ? "too few candles" : "its price differs from the coin's" };
  } catch (e) {
    H.failAt = Date.now();
    failed("history", e);
  } finally {
    H.busy = false;
    if (S.hist.size > 3000) for (const [m, h] of S.hist) if (!h.busy && Date.now() - (h.at || h.launch?.at || h.hist?.at || 0) > 6 * HOUR) S.hist.delete(m);
  }
}

// How much a quote's % changes need the coin's real history (0 = not at all)
function historyNeed(q) {
  const now = Date.now();
  const H = S.hist.get(q.mint);
  if (!q.born || !(q.price > 0) || H?.busy || (H?.failAt && now - H.failAt < 120000)) return 0;
  const st = q.pcStatus?.h24;
  if (now - q.born < DAY) {
    // known, or GeckoTerminal doesn't list the pool it launched in (asked again after 10 min while the
    // coin is under an hour old: GeckoTerminal can take a minute or two to list a new pool)
    if (H?.launch && !(H.launch.none && now - q.born < HOUR && now - H.launch.at > 600000)) return 0;
    if (st === "conflict" || q.pcDisputed) return 3;
    if (st === "single") return 2;
    return q.pcStatus?.h1 === "single" && now - q.born < HOUR ? 1 : 0;
  }
  const h = H?.hist;
  if (h?.none ? now - h.at < HOUR : h && now <= h.until) return 0;
  if (st === "conflict" || q.pcDisputed) return 3;
  if (st === "single" || st === "history" || String(q.pcSrc?.h24 || "").includes("history")) return 2;
  return 0;
}

// Room at the GeckoTerminal gate: not while it is paused after a 429, and only in the quieter half of
// its budget (opened charts and coin lists come first)
function gtRoom() {
  const g = typeof globalThis.__gtGateStats === "function" ? globalThis.__gtGateStats() : null;
  if (!g) return true;
  return !(g.pausedUntil > Date.now()) && g.sentLastMinute < 13;
}

// One lookup at a time, within its own budget: coin pages first, then the most disputed
function scheduleHistory(list) {
  if (S.histBusy || used("gt") + 2 > HIST_BUDGET || !gtRoom()) return;
  let best = null;
  let score = 0;
  for (const m of list) {
    const q = S.quotes.get(m);
    const need = q ? historyNeed(q) : 0;
    if (!need) continue;
    const sc = need + (onPage(m) ? 10 : 0);
    if (sc > score) [best, score] = [q, sc];
  }
  if (!best) return;
  S.histBusy = true;
  lookupHistory(best.mint, best.born)
    .catch(() => {})
    .finally(() => (S.histBusy = false));
}

function noteDisagreements(q) {
  if (!(q.price > 0)) return;
  if (q.unsellable) issue(q.mint, "sell", "Its bonding curve holds no SOL to pay sellers (can be bought, not sold): hidden by the safety check", "unsellable");
  const d = q.sources.dex;
  if (q.src === "curve" && d > 0 && !near(d, q.price, 0.03)) {
    issue(q.mint, "dex", `DexScreener's price is ${Math.abs((d / q.price - 1) * 100).toFixed(1)}% ${d > q.price ? "above" : "below"} the curve on-chain: the on-chain price is shown`, "dexBehindCurve");
  }
  const j = q.sources.jup;
  if (j > 0 && !near(j, q.price, q.src === "curve" ? 0.05 : 0.03)) {
    issue(q.mint, "jup", `Jupiter's price is ${Math.abs((j / q.price - 1) * 100).toFixed(1)}% ${j > q.price ? "above" : "below"} the ${q.src === "curve" ? "curve on-chain" : q.src === "trades" ? "newest trades" : "verified price"}`, "jupOff");
  }
  if (q.status === "conflict") {
    issue(q.mint, "conflict", `Sources disagree: ${Object.entries(q.sources).map(([k, v]) => `${k} ${v.toPrecision(4)}`).join(", ")}`, "conflicts");
  }
  const s24 = q.pcStatus?.h24;
  if (s24 === "history" || s24 === "wrong" || String(q.pcSrc?.h24 || "") === "jup+history") {
    const what = s24 === "history" ? "both sources' 24h change missed the real price 24h ago (GeckoTerminal): the real one is shown" : s24 === "wrong" ? "no source's change matches its real first trade: no 24h change is shown" : "DexScreener's 24h change missed the coin's real price history: Jupiter's (which matches it) is shown";
    issue(q.mint, "gain", `24h change: ${what}`, "gainsFixed");
  }
}

async function cycle() {
  if (S.busy) return;
  S.busy = true;
  const t0 = Date.now();
  try {
    const list = watched();
    if (!list.length) return;
    await solUsd();
    await Promise.all([refreshCurves(list).catch(() => {}), refreshJupiter(list).catch(() => {})]);
    // DexScreener's pools change slowly: read in the background, within its budget
    if (!S.dexBusy) {
      S.dexBusy = true;
      refreshDex(list)
        .catch(() => {})
        .finally(() => (S.dexBusy = false));
    }
    for (const m of list) {
      const q = computeQuote(m);
      S.quotes.set(m, q);
      noteDisagreements(q);
    }
    scheduleHistory(list);
    if (S.quotes.size > 4000) for (const [m, q] of S.quotes) if (Date.now() - q.at > 600000) S.quotes.delete(m);
    S.totals.cycles += 1;
  } finally {
    S.busy = false;
    S.lastCycleMs = Date.now() - t0;
    beat("price");
  }
}

// Verified quotes for these coins, with any missing source read now (the table's checker, coin pages)
export async function quotesFor(mints, { page = false, waitMs = 3500 } = {}) {
  const list = [...new Set(mints || [])].filter((m) => MINT_RE.test(String(m))).slice(0, 60);
  if (!list.length) return {};
  notePriceView(list, { page });
  const work = (async () => {
    await solUsd();
    // DexScreener: coins already being read are waited for, the rest read in batches (up to 10 a call)
    const inflight = list.filter((m) => S.dexWait.has(m)).map((m) => S.dexWait.get(m).catch(() => null));
    await Promise.all([
      refreshCurves(list).catch(() => {}),
      refreshJupiter(list, page ? 3000 : JUP_EVERY).catch(() => {}),
      refreshDex(list).catch(() => {}),
      ...inflight,
    ]);
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, waitMs))]);
  const out = {};
  for (const m of list) {
    const q = computeQuote(m);
    S.quotes.set(m, q);
    noteDisagreements(q);
    out[m] = q;
  }
  if (page) scheduleHistory(list);
  S.totals.served += list.length;
  return out;
}

// Coins still on a SOL bonding curve: their curve read on-chain at most 2.5 s ago (the per-second feed)
export async function curveQuotes(mints) {
  const list = [...new Set(mints || [])].filter((m) => MINT_RE.test(String(m)));
  notePriceView(list);
  const sol = await solUsd();
  await refreshCurves(list).catch(() => {});
  const out = {};
  if (!(sol > 0)) return out;
  for (const m of list) {
    const cv = peekCurve(m);
    if (!cv || cv.complete || !cv.solQuote || !(cv.priceSol > 0) || Date.now() - cv.at > 15000) continue;
    const price = cv.priceSol * sol;
    // pda + slot + sol: the browser follows the curve live (curveStream.js) with the same SOL/USD
    out[m] = { priceUsd: price, mcap: Math.round(price * (cv.supply || 1e9)), liq: cv.realSol > 0 ? Math.round(cv.realSol * sol * 2) : 0, at: cv.at, pda: cv.pda || null, slot: cv.slot || 0, sol };
  }
  return out;
}

export const verifiedQuote = (mint) => {
  const q = S.quotes.get(mint);
  return q && Date.now() - q.at < 15000 ? q : null;
};

// The robot's last quote for a coin, at most `maxAge` ms old (its birth never changes; its price is only as new)
export const recentQuote = (mint, maxAge) => {
  const q = S.quotes.get(mint);
  return q && Date.now() - q.at < maxAge ? q : null;
};

// The pool the robot prices a coin from (pickPool.js rule over all of the coin's pools, read in the
// last 2 minutes): the pool the table's row shows. The table's small chart follows it.
export function robotPool(mint) {
  const d = S.dex.get(mint);
  return d && !d.none && d.pool && Date.now() - d.at < 120000 ? { pool: d.pool, dexId: d.dexId || "", price: d.price } : null;
}

// The robot's own recent price for a coin that has no pool on DexScreener (often another launchpad's
// brand-new coin, before DexScreener lists it): its sources were read under 20 s ago and don't disagree.
// knownNone: only when DexScreener answered "no pool" in the last minute (the per-second route then
// doesn't ask DexScreener for it again)
export function robotPrice(mint, { knownNone = false } = {}) {
  const q = S.quotes.get(mint);
  const now = Date.now();
  if (!q || !(q.price > 0) || now - q.at > 15000 || q.status === "conflict" || q.status === "unverified") return null;
  if (!(q.priceAt > 0) || now - q.priceAt > 20000) return null;
  if (knownNone) {
    const dx = S.dex.get(mint);
    if (!dx?.none || now - dx.at > 60000) return null;
  }
  return q;
}

/** [price 24h ago, price 1h ago] the robot checked for this coin, for pinning a row's % to them (null = none held;
 *  -1 = the coin's real history matches no source). Same rule as the browser's checkedRefs (priceVerifier.js). */
export function checkedRefsOf(mint) {
  const q = S.quotes.get(mint);
  if (!q) return null;
  const now = Date.now();
  const young = q.born > 0 && now - q.born < 864e5;
  if (now - q.at > (young ? 20 : 2) * 60000) return null;
  const s24 = q.pcStatus?.h24;
  const s1 = q.pcStatus?.h1;
  const b24 = s24 === "wrong" ? -1 : ["verified", "history", "single"].includes(s24) && q.pcBase?.h24 > 0 ? q.pcBase.h24 : null;
  const b1 = now - q.at > 2 * 60000 ? null : s1 === "wrong" ? -1 : ["verified", "history"].includes(s1) && q.pcBase?.h1 > 0 ? q.pcBase.h1 : null;
  return b24 == null && b1 == null ? null : [b24, b1];
}

/** Coin-list rows with the % changes the robot has already checked, at each row's own price: a row is right in
 *  its first frame instead of after the table's first check (a coin that left its curve today showed its new
 *  pool's +4% for ten seconds before its real +1,181%). Rows the robot hasn't checked stay as they are. */
// DexScreener's own copy of given pools, 30 a call, kept 45 s (null = it doesn't know the pool)
async function pairsOf(list) {
  const m = (S.oddPairs ||= new Map());
  const due = list.filter((p) => Date.now() - (m.get(p)?.at || 0) > 45000).slice(0, 90);
  const parts = [];
  for (let i = 0; i < due.length; i += 30) parts.push(due.slice(i, i + 30));
  await Promise.all(
    parts.map(async (part) => {
      const d = await getJson(`https://api.dexscreener.com/latest/dex/pairs/solana/${part.join(",")}`, 4000).catch(() => null);
      if (!d) return;
      const got = new Map((d.pairs || []).map((x) => [x.pairAddress, x]));
      for (const p of part) m.set(p, { at: Date.now(), d: got.get(p) || null });
    })
  );
  if (m.size > 600) for (const [p, x] of m) if (Date.now() - x.at > 300000) m.delete(p);
  return m;
}
/** List rows GeckoTerminal priced in a pool quoted in an odd token (`odd`, see feedTruth.js): its dollar price and moves
 *  can be a second rate's. Such a row takes DexScreener's figures of the same pool; where that has no dollar price,
 *  Jupiter's price of the coin (and its 24h change for a coin over a day old); a coin neither can price isn't listed. */
export async function soundPrices(rows) {
  const odd = rows.filter((c) => c.odd);
  if (!odd.length) return rows;
  const wait = new Promise((r) => setTimeout(r, 4500));
  await Promise.race([Promise.all([refreshJupiter([...new Set(odd.map((c) => c.baseToken?.address))].slice(0, 100), 60000), pairsOf(odd.map((c) => c.pairAddress))]), wait]);
  const out = [];
  for (const c of rows) {
    if (!c.odd) {
      out.push(c);
      continue;
    }
    const { odd: _, ...row } = c;
    const mint = c.baseToken?.address;
    const d = S.oddPairs?.get(c.pairAddress)?.d;
    if (d?.baseToken?.address === mint && num(d.priceUsd) > 0) {
      const pc = d.priceChange || {};
      out.push({
        ...row,
        priceUsd: num(d.priceUsd),
        marketCap: num(d.marketCap) || num(d.fdv) || row.marketCap,
        liquidity: { usd: row.onCurve ? row.liquidity?.usd ?? null : num(d.liquidity?.usd) },
        volume: { h24: num(d.volume?.h24), h1: num(d.volume?.h1) },
        priceChange: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
        txns: d.txns || row.txns,
      });
      continue;
    }
    const j = S.jup.get(mint);
    const p = j && Date.now() - j.at < 5 * 60000 ? Number(j.price) : 0;
    if (!(p > 0)) continue;
    const born = Date.parse(row.createdAt || "") || 0;
    out.push({
      ...row,
      priceUsd: p,
      marketCap: Math.round((Number(row.marketCap || 0) * p) / Number(row.priceUsd)),
      liquidity: { usd: row.onCurve ? row.liquidity?.usd ?? null : j.liq ?? null },
      priceChange: { m5: null, h1: null, h6: null, h24: born && Date.now() - born > DAY ? j.h24 : null },
    });
  }
  return out;
}
export function withCheckedChanges(coins) {
  const now = Date.now();
  return (coins || []).map((c) => {
    const q = S.quotes.get(c?.baseToken?.address);
    const p = Number(c?.priceUsd);
    if (!q || !(p > 0)) return c;
    // the launch price of a coin under a day old never moves; an older coin's reference rolls with the clock
    const young = q.born > 0 && now - q.born < 864e5;
    if (now - q.at > (young ? 20 : 2) * 60000) return c;
    let pc = null;
    for (const k of ["h24", "h1"]) {
      const base = Number(q.pcBase?.[k]);
      if (!["verified", "history"].includes(q.pcStatus?.[k]) || !(base > 0)) continue;
      if (k === "h1" && now - q.at > 2 * 60000) continue;
      pc = { ...(pc || c.priceChange || {}), [k]: Number(((p / base - 1) * 100).toFixed(2)) };
    }
    return pc ? { ...c, priceChange: pc } : c;
  });
}

export function startPriceBot() {
  if (S.timer) return;
  S.startedAt = Date.now();
  loadLaunches();
  const go = () => {
    clearInterval(S.timer);
    S.busy = false;
    S.dexBusy = false;
    S.timer = setInterval(() => {
      cycle().catch((e) => beat("price", e));
    }, CYCLE_MS);
    S.timer.unref?.();
  };
  go();
  registerRobot({ id: "price", name: "Price robot", job: "One verified price, market cap, liquidity and gain for every coin on screen", everyMs: CYCLE_MS, restart: go });
}

export function priceBotStatus(mint = "") {
  const now = Date.now();
  const list = watched();
  const qs = list.map((m) => S.quotes.get(m)).filter(Boolean);
  const count = (f) => qs.filter(f).length;
  const out = {
    running: Boolean(S.timer),
    startedAt: S.startedAt ? new Date(S.startedAt).toISOString() : null,
    cycleMs: CYCLE_MS,
    lastCycleMs: S.lastCycleMs,
    watching: { coins: list.length, coinPages: list.filter(onPage).length },
    quotes: {
      exactOnChain: count((q) => q.status === "exact"),
      verified: count((q) => q.status === "verified"),
      singleSource: count((q) => q.status === "single"),
      sourcesDisagree: count((q) => q.status === "conflict"),
      noPrice: count((q) => !(q.price > 0)),
      unsellableCurves: count((q) => q.unsellable),
      checkedLast10s: count((q) => now - q.at < 10000),
    },
    changes24h: {
      verified: count((q) => q.pcStatus?.h24 === "verified"),
      fromRealHistory: count((q) => q.pcStatus?.h24 === "history"),
      singleSource: count((q) => q.pcStatus?.h24 === "single"),
      sourcesDisagree: count((q) => q.pcStatus?.h24 === "conflict" || q.pcDisputed),
      hiddenNoMatch: count((q) => q.pcStatus?.h24 === "wrong"),
    },
    sources: {
      solUsd: S.sol.usd,
      curveReads: curveReads(),
      jupiterCallsLastMinute: used("jup"),
      dexscreenerCallsLastMinute: used("dex"),
      historyCallsLastMinute: used("gt"),
      failedBySource: S.failedBy,
      restingAfter429: Object.fromEntries(Object.entries(S.pause).map(([k, v]) => [k, v > Date.now() ? Math.ceil((v - Date.now()) / 1000) + " s" : false])),
      budgetPerMinute: { ...BUDGET, history: HIST_BUDGET },
      historyKnown: S.hist.size,
    },
    totals: S.totals,
    issues: S.issues.slice(-20).reverse().map((x) => ({ ...x, t: new Date(x.t).toISOString() })),
  };
  if (mint) {
    out.coin = S.quotes.get(mint) || null;
    const h = S.hist.get(mint);
    out.coinSources = {
      jupiter: S.jup.get(mint) || null,
      dexscreener: S.dex.get(mint) || null,
      curve: peekCurve(mint),
      history: h ? { born: h.born || null, launch: h.launch || null, hist: h.hist ? { ...h.hist, candles: h.hist.candles?.length || 0 } : null, failAt: h.failAt || null } : null,
    };
  }
  return out;
}
