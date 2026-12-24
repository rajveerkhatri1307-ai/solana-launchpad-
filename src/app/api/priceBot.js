// Price robot (started by instrumentation.js, every 2 s): keeps ONE verified quote for every coin
// visitors are looking at (rows on their screens, reported by the table's checker and the per-second
// feed; open coin pages), from real sources only:
//  - a pump.fun coin still on its bonding curve: the curve account on-chain, re-read every 2.5 s while
//    on screen. Exact spot price, market cap (price x supply) and liquidity (the real SOL in the curve
//    x 2, like pools are reported). DexScreener lists such curves too, often seconds to minutes behind.
//  - any other Solana coin: the newest real trades in its most-traded pool (pump.fun's feed, from the
//    shared trade store), Jupiter's live price and DexScreener's most-traded pool; verified when two agree
//  - % changes: the main pool's own figures (DexScreener), re-based to the verified price, so a change
//    always belongs to the price shown next to it. A pool younger than 24h that opened well after the
//    coin (its post-graduation pool) gives no 24h change.
// /api/verify-prices (the table's checker), /api/pumpfun-onchain (the per-second feed's curve prices)
// and /api/quote (coin pages) answer from these quotes; disagreements between sources are logged.
// Status: /api/price-bot (?mint= for one coin), card on /admin.
import { readCurves, peekCurve, noCurve, curveReads, curveUnsellable } from "./curveState";
import { getSolUsd } from "./solUsd";
import { pickTradingPool } from "../pickPool";
import { tradeCoin, tradesFor } from "./tradeStore";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CYCLE_MS = 2000;
const SEEN_MS = 30000; // a row on a visitor's screen (the table's checker reports every 8-15 s)
const PAGE_MS = 60000; // an open coin page (it asks every 4 s)
const MAX_WATCH = 300;
const CURVE_TTL = 2500; // live curves on screen are re-read this often
const JUP_EVERY = 5000; // Jupiter's live price, per coin
const DEX_EVERY = 40000; // DexScreener's pools (pool choice, liquidity, volume, % changes), per coin
const DEX_EVERY_PAGE = 12000;
const BUDGET = { jup: 40, dex: 80 }; // calls a minute at most from Hostinger's shared address (other routes use DexScreener too)
const JUP = "https://lite-api.jup.ag/price/v3";
const DEX = "https://api.dexscreener.com/token-pairs/v1/solana";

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
      if (used("jup") >= BUDGET.jup) return;
      S.calls.jup.push(Date.now());
      S.totals.jupCalls += 1;
      for (const m of part) S.jupPending.add(m);
      try {
        const d = await getJson(`${JUP}?ids=${part.join(",")}`, 5000);
        const at = Date.now();
        for (const m of part) {
          const v = d?.[m];
          S.jup.set(m, { at, price: num(v?.usdPrice) > 0 ? num(v.usdPrice) : null, liq: num(v?.liquidity), h24: num(v?.priceChange24h) });
        }
      } catch {
        S.totals.failed += 1;
      } finally {
        for (const m of part) S.jupPending.delete(m);
      }
    })
  );
  if (S.jup.size > 4000) for (const [m, v] of S.jup) if (Date.now() - v.at > 300000) S.jup.delete(m);
}

// DexScreener: every pool of the coin, the one trading most right now (pickPool.js rule)
function dexFigures(list, mint) {
  const at = Date.now();
  const p = pickTradingPool(list, mint);
  if (!p || !(num(p.priceUsd) > 0)) return { at, none: true };
  const mine = list.filter((x) => x?.baseToken?.address === mint && x.pairCreatedAt);
  const first = mine.length ? Math.min(...mine.map((x) => Number(x.pairCreatedAt))) : null;
  const opened = Number(p.pairCreatedAt || 0);
  return {
    at,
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
    // a pool that opened under 24h ago, well after the coin (e.g. after graduation): its "24h" change
    // is measured from its own opening price, not the coin's
    poolNot24h: opened > 0 && at - opened < 86400000 && first != null && opened - first > 600000,
  };
}

export function dexMain(mint, maxAgeMs = DEX_EVERY) {
  const hit = S.dex.get(mint);
  if (hit && Date.now() - hit.at < maxAgeMs) return Promise.resolve(hit.none ? null : hit);
  if (S.dexWait.has(mint)) return S.dexWait.get(mint);
  const old = hit && !hit.none ? hit : null;
  if (used("dex") >= BUDGET.dex) return Promise.resolve(old);
  S.calls.dex.push(Date.now());
  S.totals.dexCalls += 1;
  const p = getJson(`${DEX}/${mint}`, 6000)
    .then((pairs) => {
      const f = dexFigures(Array.isArray(pairs) ? pairs : [], mint);
      S.dex.set(mint, f);
      return f.none ? null : f;
    })
    .catch(() => {
      S.totals.failed += 1;
      return old;
    })
    .finally(() => S.dexWait.delete(mint));
  S.dexWait.set(mint, p);
  if (S.dex.size > 4000) for (const [m, v] of S.dex) if (Date.now() - v.at > 600000) S.dex.delete(m);
  return p;
}

async function refreshDex(mints) {
  const now = Date.now();
  const due = mints
    .filter((m) => {
      const d = S.dex.get(m);
      return !d || now - d.at >= (onPage(m) ? DEX_EVERY_PAGE : DEX_EVERY);
    })
    .sort((a, b) => (S.dex.get(a)?.at || 0) - (S.dex.get(b)?.at || 0));
  let i = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < due.length && used("dex") < BUDGET.dex) await dexMain(due[i++], 0);
    })
  );
}

async function refreshCurves(mints) {
  const pump = mints.filter((m) => !noCurve(m) && !peekCurve(m)?.complete);
  if (pump.length) await readCurves(pump, { ttl: CURVE_TTL, prio: "live" });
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
    poolNot24h: Boolean(dex?.poolNot24h),
    jupH24: jup?.h24 ?? null,
    born: dex?.first || null,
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
      pool: cv.pda || q.pool,
    });
    q.sources.curve = price;
  } else {
    const tr = tradePrice(mint, dex?.pool);
    const trOk = tr && tr.n >= 2 && tr.ageMs < 120000 ? tr : null;
    if (trOk) q.sources.trades = trOk.price;
    // newest real trades in the coin's own pool (last minute) > Jupiter > DexScreener
    const pick = (trOk && trOk.ageMs < 60000 && ["trades", trOk.price]) || (jup && ["jup", jup.price]) || (q.sources.dex && ["dex", q.sources.dex]) || (trOk && ["trades", trOk.price]) || null;
    if (pick) {
      [q.src, q.price] = pick;
      const others = Object.entries(q.sources).filter(([k]) => k !== q.src);
      const agree = others.filter(([, v]) => near(v, q.price, 0.03)).length;
      q.status = agree ? "verified" : others.length ? "conflict" : "single";
      // two sources that agree with each other outvote one that doesn't
      if (q.status === "conflict" && others.length >= 2 && near(others[0][1], others[1][1], 0.03)) {
        [q.src, q.price] = others[0];
        q.status = "verified";
      }
    }
    if (dex?.price > 0 && dex.mcap > 0 && q.price > 0) q.mcap = (dex.mcap / dex.price) * q.price;
    q.liq = dex?.liq ?? null;
    q.onCurve = Boolean(dex?.onCurve) && !cv?.complete;
  }

  // % changes: the main pool's own figures, re-based to the verified price
  if (dex && q.price > 0 && dex.price > 0) {
    for (const k of ["m5", "h1", "h6", "h24"]) {
      const v = dex[k];
      if (v == null || (k === "h24" && dex.poolNot24h)) continue;
      q.pc[k] = v > -100 ? r2((q.price / (dex.price / (1 + v / 100)) - 1) * 100) : v;
    }
  }
  return q;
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
    if (S.quotes.size > 4000) for (const [m, q] of S.quotes) if (Date.now() - q.at > 600000) S.quotes.delete(m);
    S.totals.cycles += 1;
  } finally {
    S.busy = false;
    S.lastCycleMs = Date.now() - t0;
  }
}

// Verified quotes for these coins, with any missing source read now (the table's checker, coin pages)
export async function quotesFor(mints, { page = false, waitMs = 3500 } = {}) {
  const list = [...new Set(mints || [])].filter((m) => MINT_RE.test(String(m))).slice(0, 60);
  if (!list.length) return {};
  notePriceView(list, { page });
  const work = (async () => {
    await solUsd();
    await Promise.all([
      refreshCurves(list).catch(() => {}),
      refreshJupiter(list, page ? 3000 : JUP_EVERY).catch(() => {}),
      Promise.all(list.map((m) => dexMain(m, page ? DEX_EVERY_PAGE : DEX_EVERY).catch(() => null))),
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
    out[m] = { priceUsd: price, mcap: Math.round(price * (cv.supply || 1e9)), liq: cv.realSol > 0 ? Math.round(cv.realSol * sol * 2) : 0, at: cv.at };
  }
  return out;
}

export const verifiedQuote = (mint) => {
  const q = S.quotes.get(mint);
  return q && Date.now() - q.at < 15000 ? q : null;
};

export function startPriceBot() {
  if (S.timer) return;
  S.startedAt = Date.now();
  S.timer = setInterval(() => {
    cycle().catch(() => {});
  }, CYCLE_MS);
  S.timer.unref?.();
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
    sources: {
      solUsd: S.sol.usd,
      curveReads: curveReads(),
      jupiterCallsLastMinute: used("jup"),
      dexscreenerCallsLastMinute: used("dex"),
      budgetPerMinute: BUDGET,
    },
    totals: S.totals,
    issues: S.issues.slice(-20).reverse().map((x) => ({ ...x, t: new Date(x.t).toISOString() })),
  };
  if (mint) {
    out.coin = S.quotes.get(mint) || null;
    out.coinSources = { jupiter: S.jup.get(mint) || null, dexscreener: S.dex.get(mint) || null, curve: peekCurve(mint) };
  }
  return out;
}
