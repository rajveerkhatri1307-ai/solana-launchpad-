// The chart robot: gets the coin charts people are about to open ready, and checks them.
//
// Every 10 s it looks at
//   - the charts open right now (an open coin page asks /api/chart-candles every 20 s), and
//   - the top rows of the tables visitors have on screen (the small-chart requests list them in order),
// and for each Solana coin it
//   1. keeps the coin's real trades fresh in the shared trade store (pump.fun coins) and its candles
//      ready in the chart cache, so a click is answered from memory instead of waiting on pump.fun
//      or GeckoTerminal;
//   2. checks the chart: the last candle's close against the coin's newest real trade in the same pool
//      (else the live price the coin lists just served for that pool). A series that fell behind is
//      thrown away and rebuilt from the real sources at once;
//   3. checks the small charts: coins on screen with no line get their newest trades read first.
// The biggest exchange coins' daily candles (Binance) are kept ready too, and the top rows of coins on
// other chains while GeckoTerminal has room. Those ready charts are what /api/chart-pack sends ahead of
// a click, so a tapped row's chart is drawn at once.
// It never makes data up: it only decides which real data is fetched first and drops copies that
// fell behind. Status: /api/chart-bot.
import { registerRobot, beat, easeLevel } from "./robots";
import { TF_CONFIG, cacheKey, cacheEntry, dropCached, refreshCandles, cleanNet, loadCharts, saveCharts } from "./chartData";
import { bigCoins } from "./bigCoins";
import { gtNetworkOf } from "../chains";
import { freshTrades, deepenTrades, tradeCoin, tradesFor, inPumpFeed, tradeStoreStatus, pumpPressure, ageFor } from "./tradeStore";
import { latestObserved } from "./priceObs";
import { openTf } from "../chartOpen";

const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CYCLE_MS = 10000;
const OPEN_MS = 90000; // an open chart asks every 20 s
const S = (globalThis.__prChartBot ||= {
  started: false,
  timer: null,
  busy: false,
  views: new Map(), // mint -> { pair, tf, at, n }
  top: new Map(), // mint -> { pair, at, seen, pos }
  checks: new Map(), // mint -> latest check
  rebuilt: new Map(), // cache key -> when it was last rebuilt
  issues: [],
  answers: [], // [ms, hit, at] of the latest chart answers
  stats: { startedAt: 0, cycles: 0, lastCycleAt: 0, lastCycleMs: 0, warmed: 0, prepared: 0, checked: 0, ok: 0, rebuilt: 0, sparkFilled: 0 },
});

// ---- what visitors are doing (called by the API routes) ----
export function noteView(mint, pair, tf, born = 0, net = "") {
  if (!mint || net) return; // another chain's open chart is refreshed by its own page (GeckoTerminal in the browser)
  const v = S.views.get(mint);
  S.views.set(mint, { pair: pair || "", tf: tf || openTf(born), born: born || v?.born || 0, at: Date.now(), n: (v?.n || 0) + 1 });
  if (S.views.size > 600) S.views.delete(S.views.keys().next().value);
}

S.others ||= new Map(); // net:address -> { mint, pair, net, at, seen } of other chains' rows on screens
export function noteTop(items) {
  const now = Date.now();
  let others = 0;
  (items || []).slice(0, 40).forEach((it) => {
    const net = cleanNet(gtNetworkOf(String(it?.chain || "")));
    const mint = String(it?.addr || "").trim();
    const pair = String(it?.row ?? it?.pair ?? "").trim();
    if (!net || !pair || !mint || mint.length > 90 || others >= 8 || Number(it?.vis) !== 1) return;
    others += 1;
    const k = `${net}:${mint}`;
    S.others.set(k, { mint, pair, net, born: Number(it?.born) || 0, at: now, seen: (S.others.get(k)?.seen || 0) + 1 });
  });
  while (S.others.size > 400) S.others.delete(S.others.keys().next().value);
  (items || []).filter((it) => !it?.chain || it.chain === "solana").slice(0, 16).forEach((it, i) => {
    const mint = String(it?.addr || "").trim();
    if (!SOL.test(mint)) return;
    const v = S.top.get(mint);
    // the row's own pool: the coin page asks for that pool's chart first
    const pair = String(it?.row ?? it?.pair ?? "").trim();
    S.top.set(mint, { pair, born: Number(it?.born) || v?.born || 0, at: now, seen: (v?.seen || 0) + 1, pos: Math.min(v?.pos ?? 99, i) });
  });
  while (S.top.size > 800) S.top.delete(S.top.keys().next().value);
}

export function noteAnswer(ms, hit) {
  S.answers.push([ms, hit, Date.now()]);
  if (S.answers.length > 400) S.answers.splice(0, S.answers.length - 400);
}

export function notePack(asked, sent) {
  S.packs ||= { asked: 0, sent: 0 };
  S.packs.asked += asked;
  S.packs.sent += sent;
}

export const checkOf = (mint) => S.checks.get(mint) || null;

function issue(mint, text) {
  S.issues.push({ at: new Date().toISOString(), mint, text });
  if (S.issues.length > 40) S.issues.splice(0, S.issues.length - 40);
}

const gtRoom = () => {
  const g = typeof globalThis.__gtGateStats === "function" ? globalThis.__gtGateStats() : null;
  return !g || (g.sentLastMinute < 12 && Date.now() >= (g.pausedUntil || 0));
};

// ---- 2. the check ----
function check(mint, key, tf) {
  const e = cacheEntry(key);
  const series = e?.data?.length ? e.data : e?.alt?.candles || [];
  if (!series.length) return;
  const sec = TF_CONFIG[e.data?.length ? tf : e.alt?.tf]?.sec || 60;
  const last = series[series.length - 1];
  const store = tradeCoin(mint);
  const trades = store ? tradesFor(store, e.pool) : [];
  let ref = 0;
  let refMs = 0;
  let refSrc = "";
  if (trades.length) {
    const t = trades[trades.length - 1];
    ref = t.price;
    refMs = t.ms;
    refSrc = "newest trade";
  } else {
    const o = latestObserved(mint);
    if (o && (!o.pool || !e.pool || o.pool === e.pool)) {
      ref = o.price;
      refMs = o.at;
      refSrc = "live price";
    }
  }
  S.stats.checked++;
  const base = { at: Date.now(), tf: e.data?.length ? tf : e.alt?.tf, bars: series.length, source: e.source, lastClose: last.close };
  if (!(ref > 0)) {
    S.checks.set(mint, { ...base, ok: null, note: "No live price to compare with yet" });
    return;
  }
  const diffPct = (last.close / ref - 1) * 100;
  const curve = trades.length ? trades[trades.length - 1].venue === "pump" : false;
  const tol = curve ? 6 : 2.5;
  const behindMs = refMs - (last.time + sec) * 1000;
  const ok = Math.abs(diffPct) <= tol;
  S.checks.set(mint, { ...base, ok, ref, refSrc, diffPct: Math.round(diffPct * 100) / 100 });
  if (ok) {
    S.stats.ok++;
    return;
  }
  // the series ended before the newest real price, or its last candle missed the newest trades:
  // drop it and build it again from the sources (at most once a minute per chart)
  if (Date.now() - (S.rebuilt.get(key) || 0) < 60000) return;
  S.rebuilt.set(key, Date.now());
  if (S.rebuilt.size > 1000) S.rebuilt.delete(S.rebuilt.keys().next().value);
  S.stats.rebuilt++;
  issue(mint, `${tf} chart ${diffPct > 0 ? "above" : "below"} the ${refSrc} by ${Math.abs(diffPct).toFixed(1)}%${behindMs > 0 ? `, ${Math.round(behindMs / 60000)} min behind` : ""}: rebuilt`);
  dropCached(key);
  refreshCandles(key, { ...(e.args || { mint, pair: "", symbol: "", tf }), prio: "warm" }).then(() => {
    const again = cacheEntry(key);
    const s2 = again?.data?.length ? again.data : again?.alt?.candles || [];
    if (s2.length) {
      const d2 = (s2[s2.length - 1].close / ref - 1) * 100;
      S.checks.set(mint, { ...base, at: Date.now(), bars: s2.length, source: again.source, lastClose: s2[s2.length - 1].close, ok: Math.abs(d2) <= tol, ref, refSrc, diffPct: Math.round(d2 * 100) / 100, rebuilt: true });
    }
  });
}

// ---- 1. keep one coin's chart ready ----
async function care({ mint, pair, tf, born, open }) {
  if (!SOL.test(mint)) return;
  if (inPumpFeed(mint)) {
    // An open chart's page already keeps its trades fresh (its trade tape reads the same store every
    // few seconds), so the robot re-reads them only every 20 s; a top row every 90 s, and only while
    // pump.fun's gate has room (reads for opened charts come first)
    if (!open && pumpPressure() > 0.5) return;
    const c = await freshTrades(mint, { prio: "warm", maxAgeMs: ageFor(open ? 20000 : 90000) }).catch(() => null);
    if (c?.trades?.length && c.trades.length < 1500 && pumpPressure() < 0.5) deepenTrades(mint, open ? 4 : 2, "warm").catch(() => {});
    S.stats.warmed++;
  } else if (!open && !gtRoom()) return; // other coins' candles come from GeckoTerminal: only with room to spare
  const key = cacheKey(mint, pair, "", tf);
  const e = cacheEntry(key);
  if (!e || Date.now() - e.ts > (open ? 12000 : 60000)) {
    await refreshCandles(key, { mint, pair, symbol: "", tf, born, prio: "warm" }).catch(() => null);
    S.stats.prepared++;
  }
  check(mint, key, tf);
}

// The biggest exchange coins: Binance's daily candles, a few per cycle, each at most every 4 minutes
async function careBig() {
  const { coins } = await bigCoins();
  const due = coins
    .slice(0, 60)
    .filter((c) => c.priceUsd > 0 && Date.now() - (cacheEntry(cacheKey("", "", "", "15m", "", c.cgId))?.ts || S.bigTried?.get(c.cgId) || 0) > 4 * 60000)
    .slice(0, 6);
  S.bigTried ||= new Map();
  for (const c of due) {
    S.bigTried.set(c.cgId, Date.now());
    await refreshCandles(cacheKey("", "", "", "15m", "", c.cgId), { mint: "", pair: "", symbol: c.baseToken.symbol, tf: "15m", cg: c.cgId, price: Number(c.priceUsd), prio: "warm" }).catch(() => null);
    S.stats.prepared++;
  }
}

// Other chains' rows on visitors' screens: one coin per cycle, only while GeckoTerminal has room to spare
async function careOther() {
  const now = Date.now();
  for (const [k, v] of S.others) if (now - v.at > 5 * 60000) S.others.delete(k);
  if (!gtRoom()) return;
  const due = [...S.others.values()]
    .filter((v) => now - (cacheEntry(cacheKey(v.mint, v.pair, "", openTf(v.born), v.net))?.ts || v.tried || 0) > 6 * 60000)
    .sort((a, b) => b.seen - a.seen)[0];
  if (!due) return;
  due.tried = now;
  await refreshCandles(cacheKey(due.mint, due.pair, "", openTf(due.born), due.net), { mint: due.mint, pair: due.pair, symbol: "", tf: openTf(due.born), net: due.net, prio: "warm" }).catch(() => null);
  S.stats.prepared++;
}

// ---- 3. small charts on screen with no line yet ----
function smallCharts() {
  const h = globalThis.__sparkHooks;
  if (!h?.missing) return;
  const miss = h.missing(10);
  if (miss.length) {
    S.stats.sparkFilled += miss.length;
    h.fill(miss).catch(() => {});
  }
}

async function cycle() {
  if (S.busy) return;
  S.busy = true;
  const t0 = Date.now();
  try {
    const now = Date.now();
    for (const [m, v] of S.views) if (now - v.at > 15 * 60000) S.views.delete(m);
    for (const [m, v] of S.top) if (now - v.at > 15 * 60000) S.top.delete(m);
    const open = [...S.views]
      .filter(([m, v]) => SOL.test(m) && now - v.at < OPEN_MS)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 20)
      .map(([mint, v]) => ({ mint, pair: v.pair, tf: v.tf, born: v.born, open: true }));
    const isOpen = new Set(open.map((j) => j.mint));
    const top = [...S.top]
      .filter(([m, v]) => now - v.at < 5 * 60000 && !isOpen.has(m))
      .sort((a, b) => b[1].seen - a[1].seen || a[1].pos - b[1].pos)
      .slice(0, 20)
      .map(([mint, v]) => ({ mint, pair: v.pair, tf: openTf(v.born), born: v.born, open: false }));
    // a busy server only looks after the charts visitors have open (speedGuard.js)
    const jobs = easeLevel() ? open : [...open, ...top];
    // four at a time; the gates decide how fast pump.fun and GeckoTerminal are actually asked
    let i = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (i < jobs.length && Date.now() - t0 < 60000) await care(jobs[i++]).catch(() => {});
      })
    );
    if (S.stats.cycles % 3 === 0) smallCharts();
    if (!easeLevel()) await Promise.all([careBig().catch(() => {}), careOther().catch(() => {})]);
    saveCharts();
  } finally {
    S.busy = false;
    S.stats.cycles++;
    S.stats.lastCycleAt = Date.now();
    S.stats.lastCycleMs = Date.now() - t0;
    beat("charts");
  }
}

export function startChartBot() {
  if (S.started) return;
  S.started = true;
  S.stats.startedAt = Date.now();
  loadCharts();
  const go = () => {
    clearInterval(S.timer);
    S.busy = false;
    S.timer = setInterval(() => cycle().catch((e) => beat("charts", e)), CYCLE_MS);
    S.timer.unref?.();
  };
  go();
  registerRobot({ id: "charts", name: "Chart robot", job: "Keeps charts ready before the click and checks them against the live price", everyMs: 2 * CYCLE_MS, restart: go });
}

function pct(list, p) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

export function chartBotStatus(mint = "") {
  if (mint) return { mint, check: checkOf(mint), view: S.views.get(mint) || null, top: S.top.get(mint) || null, store: tradeCoin(mint) ? { trades: tradeCoin(mint).trades.length, fullHistory: tradeCoin(mint).done } : null };
  const now = Date.now();
  const recent = S.answers.filter((a) => now - a[2] < 10 * 60000);
  const ms = recent.map((a) => a[0]);
  const checks = [...S.checks.values()].filter((c) => now - c.at < 10 * 60000);
  const spark = globalThis.__sparkHooks?.status?.() || null;
  return {
    running: S.started,
    startedAt: S.stats.startedAt ? new Date(S.stats.startedAt).toISOString() : null,
    lastCycleSecondsAgo: S.stats.lastCycleAt ? Math.round((now - S.stats.lastCycleAt) / 1000) : null,
    lastCycleMs: S.stats.lastCycleMs,
    watching: {
      openCharts: [...S.views.values()].filter((v) => now - v.at < OPEN_MS).length,
      topRows: [...S.top.values()].filter((v) => now - v.at < 5 * 60000).length,
      otherChainRows: S.others.size,
    },
    chartAnswers10min: {
      count: recent.length,
      fromMemory: recent.filter((a) => a[1] !== "miss").length,
      under300ms: ms.filter((x) => x <= 300).length,
      medianMs: pct(ms, 0.5),
      p90Ms: pct(ms, 0.9),
    },
    checks10min: {
      checked: checks.length,
      ok: checks.filter((c) => c.ok === true).length,
      off: checks.filter((c) => c.ok === false).length,
      nothingToCompare: checks.filter((c) => c.ok === null).length,
    },
    sentAhead: S.packs || { asked: 0, sent: 0 }, // /api/chart-pack: rows asked for and charts sent before a click
    totals: S.stats,
    tradeStore: tradeStoreStatus(),
    smallCharts: spark,
    latestIssues: S.issues.slice(-12).reverse(),
    gates: {
      pumpfun: typeof globalThis.__pumpGateStats === "function" ? globalThis.__pumpGateStats() : "not installed",
      geckoterminal: typeof globalThis.__gtGateStats === "function" ? globalThis.__gtGateStats() : "not installed",
    },
  };
}
