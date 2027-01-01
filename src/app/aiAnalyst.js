// CreateCrypto AI Analyst engine: reads a coin's full Binance history, live order book and latest trades,
// and turns them into a buy/sell plan. Every figure comes from that real data; nothing is invented.
// History is used honestly: "what followed similar setups" is a real count with its sample size,
// not a promise of what happens next.
import { binanceJson } from "./binance";
import { ema, sma, rsi, atr, technicalRead, volumeProfile } from "./analyzerMath";
import { shortTerm, touchChance } from "./analyst/shortTerm";
import { shortPlan } from "./analyst/levels";
import levelModel from "./analyst/levelModel.json";

const DAY = 86400;

const toCandles = (rows) =>
  Array.isArray(rows)
    ? rows.map((r) => ({
        time: Math.floor(Number(r[0]) / 1000),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[7] || 0), // quote (USDT) volume
        takerBuy: Number(r[10] || 0), // quote volume bought by takers (aggressive buyers)
      }))
    : [];

async function klines(sym, interval, limit = 1000, endTime) {
  const q = `/api/v3/klines?symbol=${sym}&interval=${interval}&limit=${limit}${endTime ? `&endTime=${endTime}` : ""}`;
  return toCandles(await binanceJson(q, 9000));
}
// several pages of 1,000, newest first read (the short-term engine is sharper with ~3,000 hourly candles)
async function klinesPaged(sym, interval, pages) {
  let all = await klines(sym, interval);
  for (let i = 1; i < pages && all.length; i++) {
    const older = (await klines(sym, interval, 1000, all[0].time * 1000 - 1).catch(() => [])).filter((c) => c.time < all[0].time);
    if (!older.length) break;
    all = [...older, ...all];
  }
  return all;
}

// A coin that isn't on Binance: the same candles, book and trades from the exchange it trades on most
// (/api/cex-market), all as that exchange gives them
async function other(id, q) {
  const r = await fetch(`/api/cex-market?id=${encodeURIComponent(id)}${q}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  return r.ok ? r.json() : null;
}
async function otherCandles(id, tf, want) {
  const first = await other(id, `&tf=${tf}`);
  let all = first?.candles || [];
  for (let page = 0; page < 14 && all.length && all.length < want; page++) {
    const older = ((await other(id, `&tf=${tf}&end=${all[0].time - 1}`).catch(() => null))?.candles || []).filter((c) => c.time < all[0].time);
    if (!older.length) break;
    all = [...older, ...all];
  }
  return { all, name: first?.name, pair: first?.pair };
}
// Monday weeks (UTC), as Binance counts them, from the daily candles
function toWeeks(daily) {
  const out = [];
  for (const c of daily) {
    const t = Math.floor((c.time - 4 * DAY) / (7 * DAY)) * 7 * DAY + 4 * DAY;
    const w = out[out.length - 1];
    if (w?.time === t) Object.assign(w, { high: Math.max(w.high, c.high), low: Math.min(w.low, c.low), close: c.close, volume: w.volume + c.volume });
    else out.push({ ...c, time: t });
  }
  return out;
}

// Every daily candle Binance has for the pair (up to ~11 years, 4 pages of 1,000)
async function fullDaily(sym) {
  let all = await klines(sym, "1d");
  for (let page = 0; page < 3 && all.length && all.length % 1000 === 0; page++) {
    const older = await klines(sym, "1d", 1000, all[0].time * 1000 - 1);
    if (!older.length) break;
    all = [...older, ...all];
  }
  const seen = new Set();
  return all.filter((c) => (seen.has(c.time) ? false : seen.add(c.time)));
}

// ---------- data collection ----------
/** coin: { id, sym, name, pair, binance, price } → everything the report needs. */
export async function collect(coin, onStep = () => {}) {
  const t0 = performance.now();
  const sym = coin.pair || `${coin.sym}USDT`;
  // started at once, read after the candles: the site's research route and Bitcoin's daily history (for comparison)
  const researchP = fetch(`/api/analyst-research?sym=${coin.sym}${coin.id ? `&id=${encodeURIComponent(coin.id)}` : ""}${coin.price > 0 ? `&price=${coin.price}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(20000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const btcP = sym === "BTCUSDT" ? Promise.resolve(null) : klines("BTCUSDT", "1d").catch(() => null);
  // the hourly candles, order book and trades don't wait for the daily history: all of it is read at the same time
  const intradayP = coin.binance ? Promise.all([klinesPaged(sym, "4h", 3), klinesPaged(sym, "1h", 3)]) : Promise.all([otherCandles(coin.id, "4h", 1500), otherCandles(coin.id, "1h", 2000)]).then((l) => l.map((x) => x.all));
  intradayP.catch(() => {});
  const bookP = coin.binance
    ? Promise.all([
        binanceJson(`/api/v3/depth?symbol=${sym}&limit=1000`, 8000).catch(() => null),
        binanceJson(`/api/v3/aggTrades?symbol=${sym}&limit=1000`, 8000).catch(() => null),
        binanceJson(`/api/v3/ticker/24hr?symbol=${sym}`, 8000).catch(() => null),
      ])
    : Promise.all([other(coin.id, "").catch(() => null), fetch(`/api/cex-coins?id=${encodeURIComponent(coin.id)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null)]).then(([m, c]) => {
        const row = c?.coin;
        return [
          m?.book || null,
          [...(m?.trades || [])].sort((x, y) => x.t - y.t).map((t) => ({ p: t.price, q: t.size, m: t.side === "sell", T: t.t })),
          row ? { lastPrice: row.priceUsd, priceChangePercent: row.priceChange?.h24, quoteVolume: row.volume?.h24 } : null,
        ];
      });
  let exName = "Binance";
  let daily, weekly;
  if (coin.binance) {
    onStep("history", "Reading every daily and weekly candle on Binance…");
    [daily, weekly] = await Promise.all([fullDaily(sym), klines(sym, "1w")]);
    if (daily.length < 60) throw new Error(`Binance has no long ${coin.sym} history yet.`);
  } else {
    onStep("history", `Reading ${coin.sym}'s daily candles from the exchange it trades on most…`);
    const got = await otherCandles(coin.id, "1d", 4000);
    daily = got.all;
    exName = got.name || "its main exchange";
    if (daily.length < 60) throw new Error(`${coin.sym} has under two months of history on ${exName}: too little for a report.`);
    weekly = toWeeks(daily);
  }
  onStep("history", `Read ${daily.length.toLocaleString("en-US")} daily + ${weekly.length.toLocaleString("en-US")} weekly candles`, true);

  onStep("intraday", "Reading 4-hour and 1-hour candles…");
  const [h4, h1] = await intradayP;
  onStep("intraday", `Read ${h4.length.toLocaleString("en-US")} 4h + ${h1.length.toLocaleString("en-US")} 1h candles`, true);

  onStep("book", "Reading the live order book and latest trades…");
  const [depth, trades, ticker] = await bookP;
  const bookLevels = (depth?.bids?.length || 0) + (depth?.asks?.length || 0);
  onStep("book", `Read ${bookLevels.toLocaleString("en-US")} order-book levels + ${(trades?.length || 0).toLocaleString("en-US")} latest trades`, true);

  onStep("research", "Reading big traders' positions, funding, sentiment and fundamentals…");
  const [research, btcDaily] = await Promise.all([researchP, btcP]);
  const fut = research?.futures;
  const x = research?.extra;
  const got = [
    fut && "futures positioning",
    x?.venues?.length && `${x.venues.map((v) => v.venue).join(", ")} futures`,
    x?.options && "Deribit options",
    x?.coinbase && "Coinbase premium",
    (x?.chain || x?.stables) && "DefiLlama",
    x?.polymarket?.length && "Polymarket odds",
    research?.fearGreed && "Fear & Greed",
    research?.coin && "CoinGecko fundamentals",
    btcDaily?.length && "Bitcoin comparison",
  ].filter(Boolean);
  onStep("research", got.length ? `Read ${got.join(", ")}` : "Extra research sources unavailable right now", true);

  return { sym, coin, exName, daily, weekly, h4, h1, depth, trades: Array.isArray(trades) ? trades : [], ticker, research: research || null, btcDaily: btcDaily || null, ms: performance.now() - t0 };
}

// ---------- analysis ----------
const pct = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quant = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
};

// Days in the past that looked like today (RSI, distance from the 200-day average, last 30 days'
// move) and what really happened 7 / 30 / 90 days later. Matches at least 7 days apart.
function analogs(daily) {
  const closes = daily.map((c) => c.close);
  const r = rsi(closes, 14);
  const m200 = sma(closes, 200);
  const n = daily.length;
  const feat = (i) => (i >= 200 && r[i] != null && m200[i] ? { rsi: r[i], dist: (closes[i] / m200[i] - 1) * 100, ret30: (closes[i] / closes[i - 30] - 1) * 100 } : null);
  const now = feat(n - 1);
  if (!now) return null;
  for (const scale of [1, 1.6, 2.4]) {
    const tolR = 6 * scale, tolD = Math.max(6, Math.abs(now.dist) * 0.35) * scale, tolM = Math.max(8, Math.abs(now.ret30) * 0.4) * scale;
    const hits = [];
    let lastHit = -99;
    for (let i = 200; i < n - 31; i++) {
      const f = feat(i);
      if (!f) continue;
      if (Math.abs(f.rsi - now.rsi) > tolR || Math.abs(f.dist - now.dist) > tolD || Math.abs(f.ret30 - now.ret30) > tolM) continue;
      if (i - lastHit < 7) continue;
      lastHit = i;
      hits.push(i);
    }
    if (hits.length >= 8 || scale === 2.4) {
      const fwd = (k) => {
        const xs = hits.filter((i) => i + k < n).map((i) => (closes[i + k] / closes[i] - 1) * 100);
        return xs.length ? { n: xs.length, up: (xs.filter((x) => x > 0).length / xs.length) * 100, median: median(xs), p10: quant(xs, 0.1), p90: quant(xs, 0.9) } : null;
      };
      return {
        now,
        widened: scale > 1,
        count: hits.length,
        since: hits.length ? daily[hits[0]].time : null,
        d7: fwd(7),
        d30: fwd(30),
        d90: fwd(90),
      };
    }
  }
  return null;
}

// Each calendar month's real return in every year of history
function seasonality(daily) {
  const months = new Map(); // "YYYY-MM" -> {open, close}
  for (const c of daily) {
    const d = new Date(c.time * 1000);
    const k = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
    const m = months.get(k);
    if (!m) months.set(k, { month: d.getUTCMonth(), year: d.getUTCFullYear(), open: c.open, close: c.close });
    else m.close = c.close;
  }
  const cur = new Date().getUTCMonth();
  const thisYear = new Date().getUTCFullYear();
  const xs = [...months.values()].filter((m) => m.month === cur && m.year !== thisYear).map((m) => (m.close / m.open - 1) * 100);
  return xs.length >= 2 ? { month: cur, years: xs.length, up: (xs.filter((x) => x > 0).length / xs.length) * 100, median: median(xs) } : null;
}

// The deepest falls from a previous high in the coin's history (bear-market depth)
// The deepest falls from a previous high, and how long the price took to get back above that high
// Every calendar month's real move, year by year (a month the coin wasn't traded from its start is left out)
function monthGrid(daily) {
  const m = new Map();
  for (const c of daily) {
    const d = new Date(c.time * 1000);
    const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const x = m.get(k);
    if (x) x.close = c.close;
    else m.set(k, { open: c.open, close: c.close, day: d.getUTCDate() });
  }
  const years = [...new Set([...m.keys()].map((k) => Math.floor(k / 12)))].sort((a, b) => b - a);
  const v = years.map((y) => Array.from({ length: 12 }, (_, i) => ((x) => (x && x.day <= 2 ? (x.close / x.open - 1) * 100 : null))(m.get(y * 12 + i))));
  const mid = Array.from({ length: 12 }, (_, i) => {
    const xs = v.map((r) => r[i]).filter((x) => x != null);
    return xs.length ? { n: xs.length, up: (xs.filter((x) => x > 0).length / xs.length) * 100, median: median(xs) } : null;
  });
  return years.length > 1 ? { years, v, mid } : null;
}

function drawdowns(daily) {
  let peak = 0, peakT = 0, worst = [];
  let cur = { dd: 0 };
  for (const c of daily) {
    if (c.high > peak) {
      if (cur.dd < -30) worst.push({ ...cur, recoveredT: c.time });
      peak = c.high;
      peakT = c.time;
      cur = { dd: 0, peakT, peak };
    }
    const dd = (c.low / peak - 1) * 100;
    if (dd < cur.dd) cur = { dd, peakT, peak, lowT: c.time };
  }
  if (cur.dd < -30) worst.push(cur); // not recovered yet
  return worst
    .sort((a, b) => a.dd - b.dd)
    .slice(0, 3)
    .map((d) => ({ ...d, fallDays: Math.round((d.lowT - d.peakT) / DAY), recoverDays: d.recoveredT ? Math.round((d.recoveredT - d.lowT) / DAY) : null }));
}

// How this coin moved against Bitcoin: % better or worse over 7/30/90 days, and 90-day correlation and beta
function vsBtc(daily, btc) {
  if (!btc?.length) return null;
  const bt = new Map(btc.map((c) => [c.time, c.close]));
  const rows = daily.filter((c) => bt.has(c.time)).map((c) => ({ t: c.time, a: c.close, b: bt.get(c.time) }));
  if (rows.length < 100) return null;
  const ret = (k) => {
    const x = rows.at(-1), y = rows[rows.length - 1 - k];
    return y ? { coin: (x.a / y.a - 1) * 100, btc: (x.b / y.b - 1) * 100 } : null;
  };
  const r = rows.slice(-91);
  const ra = [], rb = [];
  for (let i = 1; i < r.length; i++) {
    ra.push(Math.log(r[i].a / r[i - 1].a));
    rb.push(Math.log(r[i].b / r[i - 1].b));
  }
  const ma = ra.reduce((s, x) => s + x, 0) / ra.length, mb = rb.reduce((s, x) => s + x, 0) / rb.length;
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < ra.length; i++) {
    cov += (ra[i] - ma) * (rb[i] - mb);
    va += (ra[i] - ma) ** 2;
    vb += (rb[i] - mb) ** 2;
  }
  return { d7: ret(7), d30: ret(30), d90: ret(90), corr90: va && vb ? cov / Math.sqrt(va * vb) : null, beta90: vb ? cov / vb : null };
}

// Past tests of a zone: times the price came into it from outside (10+ days apart) and whether, 10 days
// later, it had held (buy zone: closed above its bottom; sell zone: closed below its top)
function zoneTests(daily, z, side) {
  let tests = 0, held = 0, last = -99, lastT = null;
  for (let i = 1; i < daily.length - 10; i++) {
    const c = daily[i], prev = daily[i - 1];
    const enter = side === "below" ? c.low <= z.hi && prev.close > z.hi : c.high >= z.lo && prev.close < z.lo;
    if (!enter || i - last < 10) continue;
    last = i;
    tests++;
    lastT = c.time;
    const later = daily[i + 10].close;
    if (side === "below" ? later > z.lo : later < z.hi) held++;
  }
  return { tests, held, lastT };
}

// What really followed classic signals on this coin's own history
function signalHistory(daily, weekly) {
  const closes = daily.map((c) => c.close);
  const s50 = sma(closes, 50), s200 = sma(closes, 200);
  const fwd = (arr, idxs, k) => {
    const xs = idxs.filter((i) => i + k < arr.length).map((i) => (arr[i + k] / arr[i] - 1) * 100);
    return xs.length ? { n: xs.length, up: (xs.filter((x) => x > 0).length / xs.length) * 100, median: median(xs) } : null;
  };
  const golden = [], death = [];
  for (let i = 201; i < daily.length; i++) {
    if (s50[i - 1] == null || s200[i - 1] == null) continue;
    const was = s50[i - 1] - s200[i - 1], now = s50[i] - s200[i];
    if (was <= 0 && now > 0) golden.push(i);
    if (was >= 0 && now < 0) death.push(i);
  }
  const wc = weekly.map((c) => c.close);
  const wr = rsi(wc, 14);
  const episodes = (test) => {
    const out = [];
    let last = -99;
    for (let i = 15; i < wc.length; i++) if (wr[i] != null && test(wr[i]) && !(wr[i - 1] != null && test(wr[i - 1])) && i - last >= 8) out.push((last = i));
    return out;
  };
  const low = episodes((v) => v <= 30), high = episodes((v) => v >= 70);
  const w200 = wc.length >= 200 ? sma(wc, 200) : null;
  let under = null;
  if (w200) {
    const idx = [];
    let last = -99;
    for (let i = 200; i < wc.length; i++) if (wc[i] < w200[i] && !(wc[i - 1] < w200[i - 1]) && i - last >= 8) idx.push((last = i));
    under = { stats: fwd(wc, idx, 52), n: idx.length, now: wc.at(-1) < w200.at(-1) };
  }
  const lastOf = (arr, list) => (list.length ? arr[list.at(-1)].time : null);
  return {
    golden: { d30: fwd(closes, golden, 30), d90: fwd(closes, golden, 90), lastT: lastOf(daily, golden), count: golden.length },
    death: { d30: fwd(closes, death, 30), d90: fwd(closes, death, 90), lastT: lastOf(daily, death), count: death.length },
    trendNow: s50.at(-1) != null && s200.at(-1) != null ? (s50.at(-1) > s200.at(-1) ? "golden" : "death") : null,
    weeklyRsiLow: { w12: fwd(wc, low, 12), w52: fwd(wc, low, 52), count: low.length, lastT: lastOf(weekly, low) },
    weeklyRsiHigh: { w12: fwd(wc, high, 12), w52: fwd(wc, high, 52), count: high.length, lastT: lastOf(weekly, high) },
    weeklyRsiNow: wr.at(-1),
    under200w: under,
  };
}

// How far the price usually moves in 7 and 30 days (the middle 80% of the last two years' moves)
function typicalRange(daily, price) {
  const c = daily.slice(-730).map((x) => x.close);
  const band = (k) => {
    const xs = [];
    for (let i = k; i < c.length; i++) xs.push((c[i] / c[i - k] - 1) * 100);
    if (xs.length < 60) return null;
    const lo = quant(xs, 0.1), hi = quant(xs, 0.9);
    return { lo, hi, priceLo: price * (1 + lo / 100), priceHi: price * (1 + hi / 100), n: xs.length };
  };
  return { d7: band(7), d30: band(30) };
}

// Today's 30-day volatility against every 30-day window in the coin's history (percentile)
function volRegime(daily) {
  const c = daily.map((x) => x.close);
  const lr = c.map((x, i) => (i ? Math.log(x / c[i - 1]) : 0));
  const vols = [];
  for (let i = 31; i < lr.length; i++) {
    let s = 0;
    for (let j = i - 29; j <= i; j++) s += lr[j] * lr[j];
    vols.push(Math.sqrt(s / 30) * Math.sqrt(365) * 100);
  }
  if (vols.length < 60) return null;
  const now = vols.at(-1);
  return { now, pct: (vols.filter((v) => v <= now).length / vols.length) * 100, median: median(vols) };
}

// Binance futures positioning, summarised (all figures as Binance publishes them)
// Futures on every exchange we can read (Binance from the research route, plus OKX, Bybit, Hyperliquid) and the
// other free sources (options, Coinbase premium, DefiLlama, Polymarket), passed through as read
// market cap ÷ a yearly run-rate (the last 30 days × 365/30): how many years of that money the price pays for
const runRateTimes = (mcap, d30) => (mcap > 0 && d30 > 0 ? mcap / ((d30 * 365) / 30) : null);
function crossMarket(deriv, x, mcap = 0) {
  const venues = [];
  if (deriv?.fundingNow != null || deriv?.oiUsd) venues.push({ venue: "Binance", funding8h: deriv.fundingNow, oiUsd: deriv.oiUsd || null });
  for (const v of x?.venues || []) venues.push({ venue: v.venue, funding8h: v.funding8h, oiUsd: v.oiUsd || null, rawFunding: v.funding, intervalH: v.intervalH });
  const w = venues.filter((v) => v.funding8h != null && v.oiUsd > 0);
  const wsum = w.reduce((t, v) => t + v.oiUsd, 0);
  if (!venues.length && !x) return null;
  return {
    venues,
    avgFunding8h: wsum > 0 ? w.reduce((t, v) => t + v.funding8h * v.oiUsd, 0) / wsum : null,
    totalOiUsd: venues.reduce((t, v) => t + (v.oiUsd || 0), 0) || null,
    options: x?.options || null,
    coinbase: x?.coinbase || null,
    chain: x?.chain || null,
    stables: x?.stables || null,
    polymarket: x?.polymarket || null,
    okx: x?.okx || null,
    liq: x?.liq || null,
    basis: x?.basis || null,
    btcNet: x?.btcNet || null,
    // a chain's coin isn't valued on the fees paid to its network: no "market cap = N years of fees" for chains
    fees: x?.fees
      ? {
          ...x.fees,
          mcapFees: x.fees.category === "Chain" ? null : runRateTimes(mcap, x.fees.fees?.d30),
          mcapRevenue: x.fees.category === "Chain" ? null : runRateTimes(mcap, x.fees.revenue?.d30),
          mcapHolders: x.fees.category === "Chain" ? null : runRateTimes(mcap, x.fees.holders?.d30),
        }
      : null,
  };
}

function derivatives(f) {
  if (!f) return null;
  const tp = f.topPositions || [], ga = f.allAccounts || [], tk = f.taker || [];
  const at = (arr, k) => (arr.length > k ? arr[arr.length - 1 - k].longPct : null);
  const tk7 = tk.slice(-7);
  return {
    symbol: f.symbol,
    fundingNow: f.fundingRate != null ? f.fundingRate * 100 : null, // % per 8 hours
    fundingYear: f.fundingRate != null ? f.fundingRate * 3 * 365 * 100 : null,
    funding7d: f.fundingAvg7d != null ? f.fundingAvg7d * 100 : null,
    funding30d: f.fundingAvg30d != null ? f.fundingAvg30d * 100 : null,
    fundingPositive: f.fundingPositiveShare30d,
    oiUsd: f.oiUsd,
    oi7d: f.oiChange7d,
    oi30d: f.oiChange30d,
    topLongNow: (f.topPositionsHourly || []).at(-1)?.longPct ?? at(tp, 0),
    topLong7d: at(tp, 7),
    topLong30d: tp[0]?.longPct ?? null,
    topSeries: tp.map((x) => x.longPct),
    allLongNow: at(ga, 0),
    allLong7d: at(ga, 7),
    takerRatio7d: tk7.length ? tk7.reduce((s, x) => s + x.ratio, 0) / tk7.length : null,
    points: (f.funding?.length || 0) + (f.oi?.length || 0) + tp.length + (f.topPositionsHourly?.length || 0) + ga.length + tk.length,
  };
}

const clip = (x) => Math.max(-1, Math.min(1, x));

function orderBook(depth, price) {
  if (!depth?.bids?.length || !price) return null;
  const rows = (side) => (depth[side] || []).map(([p, q]) => ({ price: Number(p), usd: Number(p) * Number(q) }));
  const bids = rows("bids"), asks = rows("asks");
  const within = (list, pctMax, below) => list.filter((r) => (below ? r.price >= price * (1 - pctMax / 100) : r.price <= price * (1 + pctMax / 100))).reduce((s, r) => s + r.usd, 0);
  // the biggest resting orders, grouped in 0.25% price buckets
  const walls = (list) => {
    const b = new Map();
    for (const r of list) {
      const k = Math.round(Math.log(r.price) / Math.log(1.0025));
      const w = b.get(k) || { price: r.price, usd: 0 };
      w.usd += r.usd;
      b.set(k, w);
    }
    return [...b.values()].sort((a, b2) => b2.usd - a.usd).slice(0, 3);
  };
  const reach = (list) => (list.length ? Math.abs(pct(list.at(-1).price, price)) : 0);
  return {
    bid2: within(bids, 2, true),
    ask2: within(asks, 2, false),
    bid5: within(bids, 5, true),
    ask5: within(asks, 5, false),
    bidWalls: walls(bids),
    askWalls: walls(asks),
    reachBid: reach(bids),
    reachAsk: reach(asks),
  };
}

function bigTrades(trades, price) {
  if (!trades.length) return null;
  const rows = trades.map((t) => ({ usd: Number(t.p) * Number(t.q), sell: !!t.m, time: Number(t.T) }));
  const sizes = rows.map((r) => r.usd).sort((a, b) => a - b);
  const cut = Math.max(quant(sizes, 0.98) || 0, 10000);
  const big = rows.filter((r) => r.usd >= cut);
  const buyUsd = big.filter((r) => !r.sell).reduce((s, r) => s + r.usd, 0);
  const sellUsd = big.filter((r) => r.sell).reduce((s, r) => s + r.usd, 0);
  const spanMin = (rows.at(-1).time - rows[0].time) / 60000;
  return { cut, count: big.length, buyUsd, sellUsd, spanMin, largest: big.sort((a, b) => b.usd - a.usd).slice(0, 3), price };
}

const takerShare = (list) => {
  if (!list.length || list.some((c) => c.takerBuy == null)) return null; // only Binance says who was the aggressive side
  const v = list.reduce((s, c) => s + c.volume, 0);
  return v > 0 ? (list.reduce((s, c) => s + c.takerBuy, 0) / v) * 100 : null;
};

// Buy zones below / sell zones above: real levels from several independent sources, merged when
// they sit within 1.5% of each other. More sources agreeing = a stronger zone.
function zones(price, src, side) {
  const cands = src.filter((s) => s.price > 0 && (side === "below" ? s.price < price * 0.997 && s.price > price * 0.6 : s.price > price * 1.003 && s.price < price * 1.8));
  cands.sort((a, b) => a.price - b.price);
  const groups = [];
  for (const c of cands) {
    const g = groups.at(-1);
    if (g && c.price / g.hi - 1 < 0.015) {
      g.hi = Math.max(g.hi, c.price);
      g.items.push(c);
    } else groups.push({ lo: c.price, hi: c.price, items: [c] });
  }
  for (const g of groups) {
    g.score = g.items.reduce((s, i) => s + i.w, 0);
    g.mid = (g.lo + g.hi) / 2;
    g.dist = pct(g.mid, price);
    // a single thin source far away isn't a zone
    // resting orders can be pulled any second: several walls read as one reason
    const walls = g.items.filter((i) => i.book);
    g.reasons = [...new Set(g.items.filter((i) => !i.book).map((i) => i.why))];
    if (walls.length) g.reasons.push(`${side === "below" ? "Bid" : "Ask"} wall${walls.length > 1 ? "s" : ""} ${usd(walls.reduce((t, w) => t + w.usdAmt, 0))} on Binance now`);
    g.history = g.items.some((i) => !i.book);
  }
  // a zone needs real price history behind it, not only orders that can be pulled
  const strong = groups.filter((g) => g.history && g.score >= 1.5).sort((a, b) => b.score - a.score).slice(0, 3);
  strong.sort((a, b) => (side === "below" ? b.mid - a.mid : a.mid - b.mid));
  return strong.map((g) => ({ lo: g.lo * (side === "below" ? 0.997 : 1), hi: g.hi * (side === "below" ? 1 : 1.003), mid: g.mid, dist: g.dist, score: g.score, reasons: g.reasons }));
}

export function analyse(data) {
  const { daily, weekly, h4, h1, depth, trades, ticker } = data;
  const price = Number(ticker?.lastPrice) || daily.at(-1).close;
  const closes = daily.map((c) => c.close);
  const wCloses = weekly.map((c) => c.close);

  // trend on four timeframes (each read uses only its own candles)
  const tfs = [
    ["1W", weekly, 0.35],
    ["1D", daily.slice(-400), 0.35],
    ["4H", h4, 0.2],
    ["1H", h1, 0.1],
  ].map(([id, c, w]) => {
    const r = technicalRead(c);
    return { id, w, verdict: r.enough ? r.verdict : "Not enough data", score: r.enough ? r.score : 0, max: r.enough ? r.max : 1, rsi: r.rsi ?? null, factors: r.enough ? r.factors : [] };
  });
  const combined = tfs.reduce((s, t) => s + t.w * (t.max ? t.score / t.max : 0), 0); // -1..1

  const ma200d = sma(closes, 200).at(-1);
  const ma50d = sma(closes, 50).at(-1);
  const ma200w = wCloses.length >= 200 ? sma(wCloses, 200).at(-1) : null;
  const ma50w = wCloses.length >= 50 ? sma(wCloses, 50).at(-1) : null;
  const ema21w = ema(wCloses, 21).at(-1);
  const athC = daily.reduce((m, c) => (c.high > m.high ? c : m), daily[0]);
  const ath = athC.high;
  const atlSinceAth = Math.min(...daily.filter((c) => c.time >= athC.time).map((c) => c.low));
  const yearAgo = daily.filter((c) => c.time >= daily.at(-1).time - 365 * DAY);
  const yearHi = Math.max(...yearAgo.map((c) => c.high));
  const yearLo = Math.min(...yearAgo.map((c) => c.low));
  const atrD = atr(daily, 14).at(-1);
  const rets = closes.slice(-31).map((c, i, a) => (i ? Math.log(c / a[i - 1]) : null)).filter((x) => x != null);
  const vol30 = rets.length > 5 ? Math.sqrt(rets.reduce((s, x) => s + x * x, 0) / rets.length) * Math.sqrt(365) * 100 : null;

  const vp = volumeProfile(yearAgo, 48);
  const hvn = vp ? [...vp.rows].sort((a, b) => b.vol - a.vol).slice(0, 6).map((r) => ({ price: (r.from + r.to) / 2, share: (r.vol / vp.total) * 100 })) : [];

  // swing highs / lows over the whole history (daily, 5 bars each side), clustered
  const swings = (() => {
    const w = 5, out = [];
    for (let i = w; i < daily.length - w; i++) {
      let hi = true, lo = true;
      for (let j = i - w; j <= i + w; j++) {
        if (j === i) continue;
        if (daily[j].high >= daily[i].high) hi = false;
        if (daily[j].low <= daily[i].low) lo = false;
      }
      if (hi) out.push({ price: daily[i].high, time: daily[i].time });
      if (lo) out.push({ price: daily[i].low, time: daily[i].time });
    }
    out.sort((a, b) => a.price - b.price);
    const groups = [];
    for (const p of out) {
      const g = groups.at(-1);
      if (g && p.price / g.price - 1 < 0.012) {
        g.touches++;
        g.price = (g.price * (g.touches - 1) + p.price) / g.touches;
        g.last = Math.max(g.last, p.time);
      } else groups.push({ price: p.price, touches: 1, last: p.time });
    }
    return groups.filter((g) => g.touches >= 2);
  })();

  const book = orderBook(depth, price);
  const whales = bigTrades(trades, price);

  const src = [];
  for (const g of swings) src.push({ price: g.price, w: Math.min(2.5, 0.6 * g.touches), why: `Turned price ${g.touches}× (last ${new Date(g.last * 1000).toLocaleDateString("en-GB", { month: "short", year: "numeric" })})` });
  for (const h of hvn) src.push({ price: h.price, w: 1 + Math.min(1.5, h.share / 4), why: `Heavily traded price of the past year (${h.share.toFixed(1)}% of volume)` });
  if (ma200d) src.push({ price: ma200d, w: 1.2, why: "200-day average" });
  if (ma50d) src.push({ price: ma50d, w: 0.7, why: "50-day average" });
  if (ma200w) src.push({ price: ma200w, w: 1.6, why: "200-week average (cycle floor in past bear markets)" });
  if (ma50w) src.push({ price: ma50w, w: 0.9, why: "50-week average" });
  src.push({ price: yearHi, w: 0.8, why: "1-year high" });
  src.push({ price: yearLo, w: 0.8, why: "1-year low" });
  if (ath > price) src.push({ price: ath, w: 1, why: "All-time high on Binance" });
  for (const wl of [...(book?.bidWalls || []), ...(book?.askWalls || [])]) src.push({ price: wl.price, w: 0.6, book: true, usdAmt: wl.usd });

  const buyZones = zones(price, src, "below");
  const sellZones = zones(price, src, "above");
  const first = buyZones[0];
  const stop = first ? first.lo - (atrD || 0) : null;
  const target = sellZones[0] || null;
  const rr = first && target && stop ? (target.mid - first.mid) / (first.mid - stop) : null;

  const an = analogs(daily);
  const season = seasonality(daily);
  const dd = drawdowns(daily);

  const flow = {
    taker24h: takerShare(h1.slice(-24)),
    taker7d: takerShare(h1.slice(-168)),
    taker30d: takerShare(daily.slice(-30)),
  };

  // ---- deeper research (each piece only from real data; missing sources stay null)
  for (const z of buyZones) z.tests = { ...zoneTests(daily, z, "below"), side: "below" };
  for (const z of sellZones) z.tests = { ...zoneTests(daily, z, "above"), side: "above" };
  const rel = data.sym === "BTCUSDT" ? null : vsBtc(daily, data.btcDaily);
  const signals = signalHistory(daily, weekly);
  const range = typicalRange(daily, price);
  const volr = volRegime(daily);
  const deriv = derivatives(data.research?.futures);
  const fng = data.research?.fearGreed || null;
  const mkt = data.research?.global || null;
  const coin = data.research?.coin || null;
  const xr = crossMarket(deriv, data.research?.extra, coin?.mcapUsd || 0);

  // ---- research scorecard: six pillars, each -1 (bearish) … +1 (bullish), with the inputs shown
  const pillars = [];
  pillars.push({ id: "trend", label: "Trend (1W · 1D · 4H · 1H)", w: 0.3, score: clip(combined), note: tfs.map((t) => `${t.id} ${t.verdict}`).join(" · ") });
  if (an?.d30)
    pillars.push({
      id: "history",
      label: "Similar past setups",
      w: 0.15,
      score: clip(((an.d30.up - 50) / 25) * (an.d30.n >= 8 ? 1 : 0.5)),
      note: `${an.d30.n} cases: higher 30 days later ${an.d30.up.toFixed(0)}% of the time, median ${an.d30.median >= 0 ? "+" : ""}${an.d30.median.toFixed(1)}%`,
    });
  if (flow.taker24h != null) {
    const bidShare = book ? (book.bid2 / (book.bid2 + book.ask2 || 1)) * 100 : 50;
    pillars.push({
      id: "flow",
      label: "Spot buyers vs sellers",
      w: 0.1,
      score: clip(((flow.taker24h - 50) / 5 + (bidShare - 50) / 15) / 2),
      note: `Aggressive buyers ${flow.taker24h.toFixed(1)}% (24h) · bids ${bidShare.toFixed(0)}% of the book within 2%`,
    });
  }
  if (deriv) {
    const chgTop = deriv.topLongNow != null && deriv.topLong7d != null ? deriv.topLongNow - deriv.topLong7d : 0;
    const p7 = pct(price, daily[daily.length - 8]?.close);
    let sc = chgTop / 8; // top traders adding longs (+) or cutting them (-): 8 points in a week = full weight
    if (deriv.funding7d != null && deriv.funding7d > 0.03) sc -= 0.4; // crowded longs pay a lot to stay long
    if (deriv.funding7d != null && deriv.funding7d < 0) sc += 0.3; // shorts are paying: squeeze fuel
    if (deriv.oi7d != null && p7 != null && Math.abs(deriv.oi7d) > 3) sc += (Math.sign(deriv.oi7d) * Math.sign(p7)) * 0.3; // new money with the move
    pillars.push({
      id: "derivs",
      label: "Big traders & futures",
      w: 0.2,
      score: clip(sc),
      note: `Top traders ${deriv.topLongNow?.toFixed(1) ?? "—"}% long (7 days ago ${deriv.topLong7d?.toFixed(1) ?? "—"}%) · funding ${deriv.funding7d != null ? deriv.funding7d.toFixed(4) + "%/8h" : "—"} · open interest ${deriv.oi7d != null ? (deriv.oi7d >= 0 ? "+" : "") + deriv.oi7d.toFixed(1) + "% in 7 days" : "—"}`,
    });
  }
  // Binance's trader statistics refuse some regions: then OKX's (all of the coin's futures there) stand in, with the same
  // rules where they exist (funding from every exchange, open interest with the move) and takers' buying in place of top traders
  if (!deriv && xr?.okx) {
    const k = xr.okx;
    const p7 = pct(price, daily[daily.length - 8]?.close);
    let sc = 0;
    const why = [];
    if (k.takerBuy24hPct != null) (sc += (k.takerBuy24hPct - 50) / 10), why.push(`takers buying ${k.takerBuy24hPct.toFixed(1)}% of 24h futures volume`);
    if (xr.avgFunding8h != null) {
      if (xr.avgFunding8h > 0.03) sc -= 0.4;
      if (xr.avgFunding8h < 0) sc += 0.3;
      why.push(`funding ${xr.avgFunding8h.toFixed(4)}%/8h`);
    }
    if (k.oi7d != null && p7 != null && Math.abs(k.oi7d) > 3) sc += Math.sign(k.oi7d) * Math.sign(p7) * 0.3;
    if (k.oi7d != null) why.push(`open interest ${k.oi7d >= 0 ? "+" : ""}${k.oi7d.toFixed(1)}% in 7 days`);
    if (k.longPctNow != null) why.push(`${k.longPctNow.toFixed(0)}% of accounts long`);
    pillars.push({ id: "derivs", label: "Futures traders (OKX)", w: 0.2, score: clip(sc), note: why.join(" · ") });
  }
  // the business behind the coin: is real money paid to use it growing? (DefiLlama fees, else revenue, 30 days vs the 30 before)
  {
    const b = xr?.fees?.revenue?.growth30d != null ? xr.fees.revenue : xr?.fees?.fees;
    if (b?.growth30d != null && b.p30 > 0)
      pillars.push({
        id: "business",
        label: xr.fees.category === "Chain" ? "Network use (fees paid)" : "Business (fees paid to use it)",
        w: 0.1,
        score: clip(b.growth30d / 40),
        note: `${b === xr.fees.revenue ? "revenue" : "fees"} ${b.growth30d >= 0 ? "+" : ""}${b.growth30d.toFixed(1)}% over the last 30 days vs the 30 before (DefiLlama, ${xr.fees.name})`,
      });
  }
  if (fng?.now)
    pillars.push({
      id: "sentiment",
      label: "Market mood (contrarian)",
      w: 0.1,
      score: fng.now.value <= 25 ? 0.6 : fng.now.value >= 75 ? -0.6 : clip((50 - fng.now.value) / 50),
      note: `Fear & Greed ${fng.now.value} (${fng.now.label}); 30-day average ${fng.avg30?.toFixed(0) ?? "—"}. Extreme fear has often been a better time to buy than extreme greed`,
    });
  if (rel?.d30)
    pillars.push({
      id: "relative",
      label: "Strength vs Bitcoin",
      w: 0.15,
      score: clip((rel.d30.coin - rel.d30.btc) / 20),
      note: `30 days: ${rel.d30.coin >= 0 ? "+" : ""}${rel.d30.coin.toFixed(1)}% vs Bitcoin ${rel.d30.btc >= 0 ? "+" : ""}${rel.d30.btc.toFixed(1)}%`,
    });
  // options traders and US buyers: put/call open interest, put vs call implied volatility, Coinbase premium (each -1…+1, averaged)
  {
    const parts = [];
    const o = xr?.options, cb = xr?.coinbase;
    if (o?.putCallOi != null) parts.push([clip((0.8 - o.putCallOi) / 0.4), `put/call open interest ${o.putCallOi.toFixed(2)}`]);
    if (o?.skew) parts.push([clip(-o.skew.diff / 8), `puts ${o.skew.diff >= 0 ? "dearer" : "cheaper"} than calls by ${Math.abs(o.skew.diff).toFixed(1)} vol pts`]);
    if (cb?.premiumPct != null) parts.push([clip(cb.premiumPct / 0.1), `Coinbase premium ${cb.premiumPct >= 0 ? "+" : ""}${cb.premiumPct.toFixed(3)}%`]);
    // the futures curve: below zero = fear (dated futures cheaper than the coin), very high = crowded borrowing to be long
    const bm = xr?.basis?.main;
    if (bm?.yearPct != null) parts.push([bm.yearPct < 0 ? 0.6 : bm.yearPct > 15 ? -0.6 : bm.yearPct > 10 ? -0.3 : 0, `${bm.name} future ${bm.yearPct >= 0 ? "+" : ""}${bm.yearPct.toFixed(1)}% a year over the coin`]);
    if (parts.length)
      pillars.push({
        id: "options",
        label: o ? "Options, futures curve & US demand" : cb ? "US demand (Coinbase)" : "Futures curve",
        w: 0.1,
        score: parts.reduce((t, x) => t + x[0], 0) / parts.length,
        note: parts.map((x) => x[1]).join(" · "),
      });
  }
  const wsum = pillars.reduce((t, p) => t + p.w, 0) || 1;
  const score = pillars.reduce((t, p) => t + p.w * p.score, 0) / wsum;
  const bias = score >= 0.35 ? "Strong bullish" : score >= 0.1 ? "Bullish" : score <= -0.35 ? "Strong bearish" : score <= -0.1 ? "Bearish" : "Neutral";
  const agree = pillars.filter((p) => Math.abs(p.score) >= 0.1 && Math.sign(p.score) === Math.sign(score)).length;
  const confidence = Math.round(Math.min(90, 30 + Math.abs(score) * 50 + (agree / Math.max(1, pillars.length)) * 25));

  const research = {
    futures: (deriv?.points || 0) + (xr?.okx?.points || 0),
    fng: fng?.history?.length || 0,
    btc: data.btcDaily?.length || 0,
    coin: coin ? 1 : 0,
  };
  const points =
    daily.length + weekly.length + h4.length + h1.length + ((depth?.bids?.length || 0) + (depth?.asks?.length || 0)) + trades.length + research.futures + research.fng + research.btc;
  // the short term: ranges for the next hour to 3 days, and buy now / wait for a level (finished hourly candles only)
  const short = shortTerm({ h1, h4, price });
  const nowS = Math.floor(Date.now() / 1000);
  const doneH1 = h1.filter((c) => c.time + 3600 <= nowS);
  const day = short?.list?.find((h) => h.id === "24h");
  const plan = day ? shortPlan({ h1: doneH1, h: day, price, model: levelModel, touch: (x) => touchChance(day, price, x) }) : null;
  return {
    sym: data.sym,
    exName: data.exName,
    hist: daily.map((c) => [c.time, c.high, c.low, c.close]),
    months: monthGrid(daily),
    price,
    chg24: Number(ticker?.priceChangePercent ?? NaN),
    vol24: Number(ticker?.quoteVolume ?? NaN),
    tfs,
    bias,
    score,
    confidence,
    ma: { ma50d, ma200d, ma50w, ma200w, ema21w },
    ath,
    athTime: athC.time,
    fromAth: pct(price, ath),
    lowSinceAth: atlSinceAth,
    yearHi,
    yearLo,
    atrD,
    atrPct: atrD ? (atrD / price) * 100 : null,
    vol30,
    hvn,
    buyZones,
    sellZones,
    stop,
    rr,
    analogs: an,
    season,
    drawdowns: dd,
    book,
    whales,
    flow,
    pillars,
    rel,
    signals,
    range,
    volr,
    deriv,
    xr,
    fng,
    mkt,
    coin,
    stats: {
      research,
      daily: daily.length,
      weekly: weekly.length,
      h4: h4.length,
      h1: h1.length,
      book: (depth?.bids?.length || 0) + (depth?.asks?.length || 0),
      trades: trades.length,
      since: daily[0].time,
      points,
      ms: data.ms,
    },
    candles: daily.slice(-365),
    // the next 1 hour to 3 days, from the hourly and 4-hour candles (analyst/shortTerm.js)
    short,
    // buy now or wait for a level, sell now or wait (analyst/levels.js, record in levelModel.json)
    plan,
    hourly: h1.slice(-96).map((c) => [c.time, c.close]),
  };
}

export function usd(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  return a >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : a >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : a >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;
}

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m) => MONTH[m];

const first0 = (a, fmt) => (a.buyZones[0] ? fmt(a.buyZones[0].lo) : "n/a");

// Compact brief for the AI writer: only the computed figures, so it can't invent any
// The extra free sources, written out for the AI (each line only when its source answered)
// A move in words: a bare "6.6%" was read as a fall by the AI, "up 6.6%" can't be
const ud = (x, d = 1) => (x == null || !Number.isFinite(x) ? "n/a" : `${x > 0 ? "up" : x < 0 ? "down" : "unchanged"} ${Math.abs(x).toFixed(d)}%`);
function xrLines(x, f, fmt) {
  if (!x) return "";
  const day = (t) => (t ? new Date(t).toISOString().slice(0, 10) : "n/a");
  const out = [];
  const v = (x.venues || []).filter((y) => y.funding8h != null || y.oiUsd);
  if (v.length > 1)
    out.push(`Futures across exchanges (funding per 8h; open interest): ${v.map((y) => `${y.venue} ${y.funding8h != null ? f(y.funding8h, 4) + "%" : "n/a"}, ${usd(y.oiUsd)}`).join("; ")}. Open-interest-weighted funding ${x.avgFunding8h != null ? f(x.avgFunding8h, 4) + "%" : "n/a"}; total open interest ${usd(x.totalOiUsd)}.`);
  const o = x.options;
  if (o)
    out.push(
      `Options (Deribit): ${usd(o.oiUsd)} in open options (calls ${usd(o.callOiUsd)}, puts ${usd(o.putOiUsd)}); put/call ratio ${f(o.putCallOi, 2)} by open interest and ${f(o.putCallVol, 2)} by 24h volume (above 1 = more puts, i.e. protection or bearish bets).` +
        (o.mainExpiry ? ` Biggest expiry within 45 days: ${day(o.mainExpiry)} (${usd(o.mainExpiryOiUsd)} open); its max pain (the price where option buyers collect least) is ${fmt(o.maxPain)}.` : "") +
        (o.skew ? ` Skew on the ${day(o.skew.expiry)} expiry: the ${fmt(o.skew.putStrike)} put trades at ${f(o.skew.putIv)}% implied volatility vs ${f(o.skew.callIv)}% for the ${fmt(o.skew.callStrike)} call (${o.skew.diff >= 0 ? "puts dearer: traders pay more for downside protection" : "calls dearer: traders pay more for upside"}).` : "") +
        (o.dvol ? ` DVOL implied volatility ${f(o.dvol.now)} (a month ago ${f(o.dvol.monthAgo)}; 1-year range ${f(o.dvol.yearLow)}-${f(o.dvol.yearHigh)}, higher than ${o.dvol.pctile}% of the past year's days), i.e. options price a typical daily move of about ${f(o.dvol.now / Math.sqrt(365), 2)}%.` : "")
    );
  if (x.coinbase) out.push(`Coinbase premium: ${x.coinbase.premiumPct >= 0 ? "+" : ""}${f(x.coinbase.premiumPct, 4)}% (Coinbase USD ${fmt(x.coinbase.coinbaseUsd)} vs Binance ${fmt(x.coinbase.binanceUsdt)} × USDT ${f(x.coinbase.usdtUsd, 4)}); positive = US buyers paying more.`);
  if (x.chain) out.push(`On-chain (DefiLlama, ${x.chain.name} network): ${usd(x.chain.tvlUsd)} locked in DeFi (${ud(x.chain.tvlChange7d)} in 7 days, ${ud(x.chain.tvlChange30d)} in 30 days); fees paid ${usd(x.chain.fees24hUsd)} in 24h, ${usd(x.chain.fees30dUsd)} in 30 days; DEX volume ${usd(x.chain.dexVol24hUsd)} in 24h (30 days vs the 30 before: ${f(x.chain.dexVolChange30d)}%).`);
  if (x.stables) out.push(`Stablecoins (whole market, DefiLlama): ${usd(x.stables.totalUsd)} in circulation, ${ud(x.stables.change7d, 2)} in 7 days, ${ud(x.stables.change30d, 2)} in 30 days (growing supply = more money ready to buy crypto).`);
  if (x.polymarket?.length) out.push(`Polymarket bettors (real-money odds, not a forecast): ${x.polymarket.map((m) => `"${m.question}" ${f(m.yesPct, 0)}% yes (${usd(m.volumeUsd)} traded, ends ${day(m.end)})`).join("; ")}.`);
  const um = (v) => (v == null ? "n/a" : usd(v));
  const k = x.okx;
  if (k)
    out.push(
      `OKX futures traders (all the coin's futures on OKX): open interest ${um(k.oiUsd)} (${ud(k.oi24h)} in 24h, ${ud(k.oi7d)} in 7 days${k.oi30d != null ? `, ${ud(k.oi30d)} in 30 days` : ""}); ` +
        `${k.longPctNow != null ? `${f(k.longPctNow, 1)}% of accounts hold longs (24h ago ${f(k.longPct24h, 1)}%, 7 days ago ${f(k.longPct7d, 1)}%, 30-day average ${f(k.longPct30dAvg, 1)}%; most accounts long is usually small traders, a crowded side)` : "no account split"}; ` +
        `takers bought ${f(k.takerBuy24hPct, 1)}% of futures volume in the last 24 hours (the 24 hours before: ${f(k.takerBuyPrevPct, 1)}%).`
    );
  const lq = x.liq;
  if (lq) {
    const mins = Math.max(1, Math.round((lq.to - lq.from) / 60000));
    out.push(`Forced closes on OKX (its last ${lq.longs + lq.shorts} liquidations of the USDT swap, over ${mins < 90 ? `${mins} minutes` : `${f(mins / 60, 1)} hours`}): longs ${um(lq.longsUsd)}, shorts ${um(lq.shortsUsd)}${lq.biggest ? `; the biggest a ${lq.biggest.side} of ${um(lq.biggest.usd)} at ${fmt(lq.biggest.price)}` : ""}. Longs forced out = sellers in a fall; shorts forced out = buyers in a rise.`);
  }
  const bs = x.basis;
  if (bs?.main) out.push(`Futures curve (Deribit dated futures vs the index): ${bs.curve.filter((r) => r.days >= 20).slice(0, 5).map((r) => `${r.name} ${f(r.days, 0)} days ${r.yearPct >= 0 ? "+" : ""}${f(r.yearPct, 1)}%/yr`).join("; ")}. Below zero = fear; 5-10% a year is normal in rising markets; over 15% = heavily borrowed longs.`);
  const bn = x.btcNet;
  if (bn) out.push(`Bitcoin miners (mempool.space): hashrate ${f(bn.hashrateEh, 0)} EH/s (${ud(bn.hash30d)} vs a month ago, ${ud(bn.hash90d)} over 3 months); next difficulty change about ${bn.nextDiffPct >= 0 ? "+" : ""}${f(bn.nextDiffPct, 1)}% on ${day(bn.retargetAt)} (${f(bn.diffProgress, 0)}% of the period done; the last one ${bn.lastDiffPct >= 0 ? "+" : ""}${f(bn.lastDiffPct, 1)}%); blocks every ${f(bn.blockMinutes, 1)} minutes lately.`);
  const fe = x.fees;
  if (fe?.fees) {
    const part = (lbl, b, times) => (b ? `${lbl} ${um(b.d30)} in 30 days (${b.growth30d != null ? `${b.growth30d >= 0 ? "+" : ""}${f(b.growth30d, 1)}% vs the 30 before` : "no earlier month"}; ${um(b.y1)} over a year)${times != null ? `, market cap = ${f(times, 1)} years of it at this pace` : ""}` : null);
    out.push(`${fe.category === "Chain" ? "Network fees" : "The business"} (DefiLlama, ${fe.name}): ${[part("users paid fees of", fe.fees, fe.mcapFees), part("the protocol kept revenue of", fe.revenue, fe.mcapRevenue), part("holders got (buybacks, payouts)", fe.holders, fe.mcapHolders)].filter(Boolean).join("; ")}.`);
  }
  return out.join("\n");
}

/** The short-term ranges in the AI's brief: sizes and reach, never a direction. */
const PLAN_WORDS = { wait: "wait for the level", now: "trade at once", either: "no tested edge: at once or at the level came out about the same" };
const planAct = (s) => (s.act === "either" ? PLAN_WORDS.either : `${s.sure ? "" : "leans (every year agreed but it could still be luck): "}${PLAN_WORDS[s.act]}`);
function planBrief(p, fmt) {
  if (!p) return "";
  const rec = (r, side) =>
    r
      ? `waiting got a price ${Math.abs(r.mean).toFixed(2)}% ${r.mean >= 0 ? "better" : "worse"} on average than ${side === "buy" ? "buying" : "selling"} at once (standard error ${r.se.toFixed(2)}%; ${r.n.toLocaleString("en-US")} past cases; filled ${r.fill.toFixed(0)}% of the time; by year ${r.years.map((y) => `${y >= 0 ? "+" : ""}${y.toFixed(2)}%`).join(", ")})`
      : "no record";
  const pos = `${p.trend >= 0 ? "+" : ""}${(p.trend * 100).toFixed(1)}% vs its 20-day average`;
  return [
    `Short-term plan for the next 24 hours (tested table of ${p.model?.coins || 30} big coins over ${p.model?.files?.length || 3} years; the price is ${pos}):`,
    `- someone buying: ${planAct(p.buy)}; buy level ${fmt(p.buy.at)}${p.buy.swing ? " (a real swing low of the last 14 days)" : " (the typical daily dip)"}${p.buy.fill != null ? `, ${p.buy.fill.toFixed(0)}% chance to be touched within 24 hours` : ""}; in past cases like now ${rec(p.buy.rec, "buy")}.`,
    `- someone selling: ${planAct(p.sell)}; sell level ${fmt(p.sell.at)}${p.sell.swing ? " (a real swing high of the last 14 days)" : " (the typical daily rise)"}${p.sell.fill != null ? `, ${p.sell.fill.toFixed(0)}% chance to be touched within 24 hours` : ""}; in past cases like now ${rec(p.sell.rec, "sell")}.`,
    `These edges are a fraction of a percent: timing help for someone who has already decided to buy or sell, never a reason to trade or a forecast of direction.`,
  ].join("\n");
}
function shortBrief(s, fmt, plan) {
  if (!s?.list?.length) return "";
  const hour = (h) => `${String(h).padStart(2, "0")}:00 UTC`;
  const f = s.hours ? s.hours.map((v, h) => ({ v, h })).sort((x, y) => y.v - x.v) : null;
  return [
    `Short-term outlook from the price now (the coin's own hourly and 4-hour candles; each range is where the price ended in 8 of 10 past cases like now, checked on later candles the engine never learned from):`,
    ...s.list.map(
      (h) =>
        `- next ${h.name}: ${fmt(h.q[0])} to ${fmt(h.q[4])} (half of the cases ${fmt(h.q[1])} to ${fmt(h.q[3])}); a typical move is about ${h.move.toFixed(1)}% either way; the highest price stayed under ${fmt(h.reachHi)} and the lowest above ${fmt(h.reachLo)} in 9 of 10 cases${h.held != null ? `; on later candles this range held ${h.held.toFixed(0)}% of ${h.tests} tests` : ""}.`
    ),
    `Up or down over these few hours is close to a coin toss; use the ranges for stops, targets and position size.`,
    planBrief(plan, fmt),
    f ? `Hours of the day (UTC) when it moves most: ${f.slice(0, 3).map((x) => hour(x.h)).join(", ")}; calmest: ${f.slice(-3).map((x) => hour(x.h)).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function brief(a, name, fmt, outlook = "") {
  const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? "n/a" : x.toFixed(d));
  const z = (list, side) =>
    list
      .map(
        (g, i) =>
          `${i + 1}) ${fmt(g.lo)}–${fmt(g.hi)} (${f(Math.abs(g.dist))}% ${g.dist < 0 ? "below" : "above"} the current price; why: ${g.reasons.join("; ")}; past tests: ${g.tests?.tests ? `${g.tests.held} of ${g.tests.tests} ${side === "below" ? "held (price above the zone's bottom 10 days later)" : "rejected price (below the zone's top 10 days later)"}` : "none"})`
      )
      .join("\n") || "none found";
  const sig = a.signals;
  const st = (x, k) => (x ? `${k} later: ${x.n} cases with data, higher ${f(x.up, 0)}% of the time, middle case ${ud(x.median)}` : `${k} later: n/a`);
  const fw = (k, x) => (x ? `${k}: ${x.n} cases, rose ${f(x.up, 0)}% of the time, middle case ${ud(x.median)}, 8 in 10 between ${ud(x.p10)} and ${ud(x.p90)}` : `${k}: n/a`);
  const lines = [
    `Coin: ${name} (${a.sym} on ${a.exName}). Price ${fmt(a.price)}, ${ud(a.chg24, 2)} in 24h, 24h volume ${usd(a.vol24)}.`,
    `Data read: ${a.stats.daily} daily candles since ${new Date(a.stats.since * 1000).toISOString().slice(0, 10)}, ${a.stats.weekly} weekly, ${a.stats.h4} 4h, ${a.stats.h1} 1h, ${a.stats.book} order-book levels, ${a.stats.trades} latest trades.`,
    outlook,
    shortBrief(a.short, fmt, a.plan),
    `Computed bias: ${a.bias} (research score ${f(a.score, 2)} on -1..1, confidence ${a.confidence}%).`,
    `Research scorecard (each pillar -1 bearish … +1 bullish):\n${a.pillars.map((p) => `- ${p.label}: ${p.score >= 0 ? "+" : ""}${f(p.score, 2)} (${p.note})`).join("\n")}`,
    `Timeframes: ${a.tfs.map((t) => `${t.id} ${t.verdict} (RSI ${f(t.rsi)})`).join("; ")}.`,
    `Averages (price is above or below each by the % shown): ${[["50-day", a.ma.ma50d], ["200-day", a.ma.ma200d], ["50-week", a.ma.ma50w], ["200-week", a.ma.ma200w]]
      .filter(([, v]) => v)
      .map(([k, v]) => `${k} ${fmt(v)} (price ${Math.abs(((a.price - v) / v) * 100).toFixed(1)}% ${a.price >= v ? "above" : "below"} it)`)
      .join(", ")}.`,
    `All-time high (${a.exName}) ${fmt(a.ath)} on ${new Date(a.athTime * 1000).toISOString().slice(0, 10)}; price is ${f(a.fromAth)}% from it. 1-year range ${fmt(a.yearLo)}–${fmt(a.yearHi)}.`,
    `Past deepest falls from a high: ${a.drawdowns.map((d) => `${f(d.dd, 0)}% (fell for ${d.fallDays} days to a low in ${new Date(d.lowT * 1000).toISOString().slice(0, 7)}; ${d.recoverDays != null ? `took ${d.recoverDays} days to get back above the old high` : "not back above the old high yet"})`).join(", ") || "n/a"}.`,
    a.volr ? `Volatility now: ${f(a.volr.now, 0)}% a year (30-day), higher than ${f(a.volr.pct, 0)}% of all past 30-day windows (median ${f(a.volr.median, 0)}%).` : "",
    a.range?.d7 ? `Typical moves (middle 80% of the last 2 years): 7 days ${f(a.range.d7.lo)}% to +${f(a.range.d7.hi)}% (${fmt(a.range.d7.priceLo)}–${fmt(a.range.d7.priceHi)} from here); 30 days ${f(a.range.d30?.lo)}% to +${f(a.range.d30?.hi)}% (${fmt(a.range.d30?.priceLo)}–${fmt(a.range.d30?.priceHi)}).` : "",
    `Daily ATR ${fmt(a.atrD)} (${f(a.atrPct, 2)}% a day); 30-day annualised volatility ${f(a.vol30, 0)}%.`,
    `Buy zones below:\n${z(a.buyZones, "below")}`,
    `Sell / take-profit zones above:\n${z(a.sellZones, "above")}`,
    `Invalidation price: ${a.stop ? fmt(a.stop) : "n/a"} (= the bottom of buy zone 1, ${first0(a, fmt)}, minus one average daily range of ${fmt(a.atrD)}; a daily close below it means the buy idea failed). Reward/risk from buy zone 1 to the first sell zone: ${a.rr ? f(a.rr, 2) : "n/a"}.`,
    a.analogs
      ? `Similar past setups (RSI ${f(a.analogs.now.rsi)}, ${f(a.analogs.now.dist)}% from 200D average, ${f(a.analogs.now.ret30)}% over 30 days)${a.analogs.widened ? " [tolerance widened]" : ""}: ${a.analogs.count} matches. ${fw("Next 7 days", a.analogs.d7)}. ${fw("Next 30 days", a.analogs.d30)}. ${fw("Next 90 days", a.analogs.d90)}.`
      : "Similar past setups: not enough history.",
    a.season ? `${monthName(a.season.month)} in past years: rose in ${f(a.season.up, 0)}% of ${a.season.years} years, middle case ${ud(a.season.median)}.` : "",
    a.flow.taker24h != null ? `Aggressive buyers' share of volume: last 24h ${f(a.flow.taker24h)}%, 7 days ${f(a.flow.taker7d)}%, 30 days ${f(a.flow.taker30d)}% (50% = balanced).` : "",
    a.book ? `Order book: bids ${usd(a.book.bid2)} vs asks ${usd(a.book.ask2)} within 2%; bids ${usd(a.book.bid5)} vs asks ${usd(a.book.ask5)} within 5%. Biggest bid walls: ${a.book.bidWalls.map((w) => `${fmt(w.price)} ${usd(w.usd)}`).join(", ")}. Biggest ask walls: ${a.book.askWalls.map((w) => `${fmt(w.price)} ${usd(w.usd)}`).join(", ")}.` : "",
    a.whales ? `Large trades (top 2%, ≥ ${usd(a.whales.cut)}) in the last ${f(a.whales.spanMin, 1)} minutes: ${a.whales.count}, bought ${usd(a.whales.buyUsd)} vs sold ${usd(a.whales.sellUsd)}.` : "",
    sig
      ? `Signal history on this coin: 50D/200D now in a ${sig.trendNow === "golden" ? "golden-cross (50D above 200D)" : "death-cross (50D below 200D)"} state. After golden crosses (${sig.golden.count}, last ${sig.golden.lastT ? new Date(sig.golden.lastT * 1000).toISOString().slice(0, 10) : "never"}): ${st(sig.golden.d30, "30 days")}; ${st(sig.golden.d90, "90 days")}. After death crosses (${sig.death.count}, last ${sig.death.lastT ? new Date(sig.death.lastT * 1000).toISOString().slice(0, 10) : "never"}): ${st(sig.death.d30, "30 days")}; ${st(sig.death.d90, "90 days")}. Weekly RSI now ${f(sig.weeklyRsiNow)}. After weekly RSI fell to 30 or less (${sig.weeklyRsiLow.count} times): ${st(sig.weeklyRsiLow.w12, "12 weeks")}; ${st(sig.weeklyRsiLow.w52, "52 weeks")}. After weekly RSI reached 70+ (${sig.weeklyRsiHigh.count} times): ${st(sig.weeklyRsiHigh.w12, "12 weeks")}; ${st(sig.weeklyRsiHigh.w52, "52 weeks")}.${sig.under200w ? ` Price is ${sig.under200w.now ? "below" : "above"} its 200-week average; after past drops below it (${sig.under200w.n}): ${st(sig.under200w.stats, "52 weeks")}.` : ""}`
      : "",
    a.rel
      ? `Versus Bitcoin: ${[["7 days", a.rel.d7], ["30 days", a.rel.d30], ["90 days", a.rel.d90]].filter(([, r]) => r).map(([k, r]) => `${k}: ${a.sym.replace(/USDT$/, "")} ${ud(r.coin)}, Bitcoin ${ud(r.btc)} (${a.sym.replace(/USDT$/, "")} did ${r.coin >= r.btc ? "better" : "worse"})`).join("; ")}. 90-day correlation with BTC ${f(a.rel.corr90, 2)}, beta ${f(a.rel.beta90, 2)} (beta 1.5 = moves ~1.5x BTC's daily moves).`
      : "",
    a.deriv
      ? `Binance futures (${a.deriv.symbol}): funding now ${f(a.deriv.fundingNow, 4)}% per 8h (${f(a.deriv.fundingYear, 1)}% a year), 7-day average ${f(a.deriv.funding7d, 4)}%, 30-day ${f(a.deriv.funding30d, 4)}% (positive ${f(a.deriv.fundingPositive, 0)}% of the time; positive = longs pay shorts). Open interest ${usd(a.deriv.oiUsd)}, ${f(a.deriv.oi7d)}% in 7 days, ${f(a.deriv.oi30d)}% in 30 days. Binance's top traders (by position) are ${f(a.deriv.topLongNow)}% long now vs ${f(a.deriv.topLong7d)}% 7 days ago and ${f(a.deriv.topLong30d)}% 30 days ago; all accounts ${f(a.deriv.allLongNow)}% long (7 days ago ${f(a.deriv.allLong7d)}%). Taker buy/sell ratio, 7-day average ${f(a.deriv.takerRatio7d, 2)} (above 1 = buyers more aggressive).`
      : "Binance futures data: unavailable for this coin.",
    xrLines(a.xr, f, fmt),
    a.fng?.now ? `Crypto Fear & Greed index: ${a.fng.now.value} (${a.fng.now.label}); a week ago ${a.fng.weekAgo?.value ?? "n/a"}, 30-day average ${f(a.fng.avg30, 0)}.` : "",
    a.mkt ? `Whole crypto market: ${usd(a.mkt.totalMcapUsd)} total, ${f(a.mkt.mcapChange24h, 2)}% in 24h; Bitcoin dominance ${f(a.mkt.btcDominance)}%, Ethereum ${f(a.mkt.ethDominance)}%.` : "",
    a.coin
      ? `Fundamentals: ${[
          a.coin.rank && `market-cap rank #${a.coin.rank}`,
          a.coin.mcapUsd > 0 && `market cap ${usd(a.coin.mcapUsd)}`,
          a.coin.fdvUsd > 0 && `fully diluted ${usd(a.coin.fdvUsd)}`,
          a.coin.circulating > 0 && `circulating ${Math.round(a.coin.circulating).toLocaleString("en-US")}${a.coin.max ? ` of max ${Math.round(a.coin.max).toLocaleString("en-US")} (${f((a.coin.circulating / a.coin.max) * 100, 1)}% issued)` : a.coin.total ? ` of total ${Math.round(a.coin.total).toLocaleString("en-US")}` : ""}`,
          a.coin.athUsd > 0 && `all-exchange high ${fmt(a.coin.athUsd)}${a.coin.athDate ? ` (${String(a.coin.athDate).slice(0, 10)})` : ""}`,
          a.coin.change1y != null && `1-year change ${f(a.coin.change1y)}%`,
          a.coin.sentimentUpPct != null && `CoinGecko community ${f(a.coin.sentimentUpPct, 0)}% bullish votes`,
          a.coin.categories?.length && `categories: ${a.coin.categories.join(", ")}`,
        ].filter(Boolean).join("; ")}.`
      : "",
  ];
  return lines.filter(Boolean).join("\n");
}
