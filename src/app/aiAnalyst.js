// Royal AI Analyst engine: reads a coin's full Binance history, live order book and latest trades,
// and turns them into a buy/sell plan. Every figure comes from that real data; nothing is invented.
// History is used honestly: "what followed similar setups" is a real count with its sample size,
// not a promise of what happens next.
import { binanceJson } from "./binance";
import { ema, sma, rsi, atr, technicalRead, volumeProfile } from "./analyzerMath";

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
export async function collect(sym, onStep = () => {}) {
  const t0 = performance.now();
  onStep("history", "Reading every daily and weekly candle on Binance…");
  const [daily, weekly] = await Promise.all([fullDaily(sym), klines(sym, "1w")]);
  if (daily.length < 60) throw new Error(`Binance has no ${sym} history (not listed there).`);
  onStep("history", `Read ${daily.length.toLocaleString("en-US")} daily + ${weekly.length.toLocaleString("en-US")} weekly candles`, true);

  onStep("intraday", "Reading 4-hour and 1-hour candles…");
  const [h4, h1] = await Promise.all([klines(sym, "4h"), klines(sym, "1h")]);
  onStep("intraday", `Read ${h4.length.toLocaleString("en-US")} 4h + ${h1.length.toLocaleString("en-US")} 1h candles`, true);

  onStep("book", "Reading the live order book and latest trades…");
  const [depth, trades, ticker] = await Promise.all([
    binanceJson(`/api/v3/depth?symbol=${sym}&limit=1000`, 8000).catch(() => null),
    binanceJson(`/api/v3/aggTrades?symbol=${sym}&limit=1000`, 8000).catch(() => null),
    binanceJson(`/api/v3/ticker/24hr?symbol=${sym}`, 8000).catch(() => null),
  ]);
  const bookLevels = (depth?.bids?.length || 0) + (depth?.asks?.length || 0);
  onStep("book", `Read ${bookLevels.toLocaleString("en-US")} order-book levels + ${(trades?.length || 0).toLocaleString("en-US")} latest trades`, true);

  return { sym, daily, weekly, h4, h1, depth, trades: Array.isArray(trades) ? trades : [], ticker, ms: performance.now() - t0 };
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
function drawdowns(daily) {
  let peak = 0, peakT = 0, worst = [];
  let cur = { dd: 0 };
  for (const c of daily) {
    if (c.high > peak) {
      if (cur.dd < -30) worst.push(cur);
      peak = c.high;
      peakT = c.time;
      cur = { dd: 0, peakT };
    }
    const dd = (c.low / peak - 1) * 100;
    if (dd < cur.dd) cur = { dd, peakT, lowT: c.time };
  }
  if (cur.dd < -30) worst.push(cur);
  return worst.sort((a, b) => a.dd - b.dd).slice(0, 3);
}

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

  // bias: trend first; history and flow can only nudge it
  let score = combined;
  if (an?.d30?.n >= 8) score += ((an.d30.up - 50) / 50) * 0.15;
  if (flow.taker24h != null) score += ((flow.taker24h - 50) / 50) * 0.1;
  const bias = score >= 0.35 ? "Strong bullish" : score >= 0.1 ? "Bullish" : score <= -0.35 ? "Strong bearish" : score <= -0.1 ? "Bearish" : "Neutral";
  const agree = tfs.filter((t) => Math.sign(t.score) === Math.sign(score) && t.score !== 0).length;
  const confidence = Math.round(Math.min(90, 35 + Math.abs(score) * 60 + agree * 5));

  const points = daily.length + weekly.length + h4.length + h1.length + ((depth?.bids?.length || 0) + (depth?.asks?.length || 0)) + trades.length;
  return {
    sym: data.sym,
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
    stats: {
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
  };
}

export function usd(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  return a >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : a >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;
}

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m) => MONTH[m];

const first0 = (a, fmt) => (a.buyZones[0] ? fmt(a.buyZones[0].lo) : "n/a");

// Compact brief for the AI writer: only the computed figures, so it can't invent any
export function brief(a, name, fmt) {
  const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? "n/a" : x.toFixed(d));
  const z = (list) =>
    list.map((g, i) => `${i + 1}) ${fmt(g.lo)}–${fmt(g.hi)} (${f(Math.abs(g.dist))}% ${g.dist < 0 ? "below" : "above"} the current price; why: ${g.reasons.join("; ")})`).join("\n") || "none found";
  const fw = (k, x) => (x ? `${k}: ${x.n} cases, rose ${f(x.up, 0)}% of the time, median ${f(x.median)}%, range p10 ${f(x.p10)}% to p90 ${f(x.p90)}%` : `${k}: n/a`);
  const lines = [
    `Coin: ${name} (${a.sym} on Binance). Price ${fmt(a.price)}, 24h ${f(a.chg24, 2)}%, 24h volume ${usd(a.vol24)}.`,
    `Data read: ${a.stats.daily} daily candles since ${new Date(a.stats.since * 1000).toISOString().slice(0, 10)}, ${a.stats.weekly} weekly, ${a.stats.h4} 4h, ${a.stats.h1} 1h, ${a.stats.book} order-book levels, ${a.stats.trades} latest trades.`,
    `Computed bias: ${a.bias} (score ${f(a.score, 2)} on -1..1, confidence ${a.confidence}%).`,
    `Timeframes: ${a.tfs.map((t) => `${t.id} ${t.verdict} (RSI ${f(t.rsi)})`).join("; ")}.`,
    `Averages: 50D ${fmt(a.ma.ma50d)}, 200D ${fmt(a.ma.ma200d)}, 50W ${fmt(a.ma.ma50w)}, 200W ${fmt(a.ma.ma200w)}.`,
    `All-time high (Binance) ${fmt(a.ath)} on ${new Date(a.athTime * 1000).toISOString().slice(0, 10)}; price is ${f(a.fromAth)}% from it. 1-year range ${fmt(a.yearLo)}–${fmt(a.yearHi)}.`,
    `Past deepest falls from a high: ${a.drawdowns.map((d) => `${f(d.dd, 0)}% (low ${new Date(d.lowT * 1000).toISOString().slice(0, 7)})`).join(", ") || "n/a"}.`,
    `Daily ATR ${fmt(a.atrD)} (${f(a.atrPct, 2)}% a day); 30-day annualised volatility ${f(a.vol30, 0)}%.`,
    `Buy zones below:\n${z(a.buyZones)}`,
    `Sell / take-profit zones above:\n${z(a.sellZones)}`,
    `Invalidation price: ${a.stop ? fmt(a.stop) : "n/a"} (= the bottom of buy zone 1, ${first0(a, fmt)}, minus one average daily range of ${fmt(a.atrD)}; a daily close below it means the buy idea failed). Reward/risk from buy zone 1 to the first sell zone: ${a.rr ? f(a.rr, 2) : "n/a"}.`,
    a.analogs
      ? `Similar past setups (RSI ${f(a.analogs.now.rsi)}, ${f(a.analogs.now.dist)}% from 200D average, ${f(a.analogs.now.ret30)}% over 30 days)${a.analogs.widened ? " [tolerance widened]" : ""}: ${a.analogs.count} matches. ${fw("Next 7 days", a.analogs.d7)}. ${fw("Next 30 days", a.analogs.d30)}. ${fw("Next 90 days", a.analogs.d90)}.`
      : "Similar past setups: not enough history.",
    a.season ? `${monthName(a.season.month)} in past years: rose in ${f(a.season.up, 0)}% of ${a.season.years} years, median ${f(a.season.median)}%.` : "",
    `Aggressive buyers' share of volume: last 24h ${f(a.flow.taker24h)}%, 7 days ${f(a.flow.taker7d)}%, 30 days ${f(a.flow.taker30d)}% (50% = balanced).`,
    a.book ? `Order book: bids ${usd(a.book.bid2)} vs asks ${usd(a.book.ask2)} within 2%; bids ${usd(a.book.bid5)} vs asks ${usd(a.book.ask5)} within 5%. Biggest bid walls: ${a.book.bidWalls.map((w) => `${fmt(w.price)} ${usd(w.usd)}`).join(", ")}. Biggest ask walls: ${a.book.askWalls.map((w) => `${fmt(w.price)} ${usd(w.usd)}`).join(", ")}.` : "",
    a.whales ? `Large trades (top 2%, ≥ ${usd(a.whales.cut)}) in the last ${f(a.whales.spanMin, 1)} minutes: ${a.whales.count}, bought ${usd(a.whales.buyUsd)} vs sold ${usd(a.whales.sellUsd)}.` : "",
  ];
  return lines.filter(Boolean).join("\n");
}
