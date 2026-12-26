// Radar (Pro Hub → Radar): what is happening in the market right now. Every figure is real and comes from data the
// server already holds (pump.fun trades in the trade store, the coin index of worldCalls.js, scam-check verdicts) or
// from public sources read only while someone looks (Binance's book, trades and candles; public chain servers for
// network fees; mempool.space). Nothing is estimated. Each kind is cached for a few seconds and shared by every visitor.
import { binanceJson } from "../binance";
import { readCurves } from "./curveState";
import { withRpc } from "./solanaRpc";
import { getSolUsd } from "./solUsd";
import { cexAll, cexNew } from "./cexCoins";

const R = (globalThis.__prRadar ||= { cache: new Map(), busy: new Map() });
const MIN = 60000;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const whole = (v) => Math.round(v);
const rd = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/* ---------- Solana coins people are watching: their real trades of the last 15 minutes ---------- */
// The coins: every Solana coin the site lists (worldCalls.js index) that passed the scam check (coinSafety.js)
function solMeta(mint) {
  const hit = globalThis.__prWorld?.idx?.get(`solana:${mint}`);
  const c = hit?.row;
  if (!c?.baseToken?.symbol) return null;
  const v = globalThis.__ccSafety?.map?.get(mint);
  if (!v?.ok || v.sell === "no") return null;
  return { a: mint, y: c.baseToken.symbol, n: c.baseToken.name || "", i: c.info?.imageUrl || "", m: num(c.marketCap) || null, curve: c.onCurve ? 1 : undefined };
}
async function solNow() {
  const coins = globalThis.__prTradeStore?.coins;
  if (!coins) throw new Error("the trade store is starting");
  const from = Date.now() - 15 * MIN;
  const buys = [];
  const sells = [];
  const per = [];
  let trades = 0;
  for (const [mint, c] of coins) {
    const list = c?.trades || [];
    if (!list.length || list[list.length - 1].ms < from) continue;
    const meta = solMeta(mint);
    if (!meta) continue;
    let n = 0;
    let bUsd = 0;
    let sUsd = 0;
    let nb = 0;
    let p0 = 0;
    const p1 = list[list.length - 1].price;
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      if (t.ms < from) break;
      if (t.price > 0) p0 = t.price;
      if (!(t.usd > 0)) continue;
      n++;
      if (t.side === "b") {
        bUsd += t.usd;
        nb++;
        buys.push({ ...meta, usd: rd(t.usd, 0), ms: t.ms });
      } else {
        sUsd += t.usd;
        sells.push({ ...meta, usd: rd(t.usd, 0), ms: t.ms });
      }
    }
    if (!n) continue;
    trades += n;
    per.push({ ...meta, n, nb, b: whole(bUsd), s: whole(sUsd), net: whole(bUsd - sUsd), share: bUsd + sUsd > 0 ? rd((bUsd / (bUsd + sUsd)) * 100, 0) : null, ch: p0 > 0 && p1 > 0 ? rd((p1 / p0 - 1) * 100, 1) : null });
  }
  const top = (l, f, k = 8) => l.sort((a, b) => f(b) - f(a)).slice(0, k);
  return {
    coins: per.length,
    trades,
    buys: top(buys, (x) => x.usd),
    sells: top(sells, (x) => x.usd),
    busy: top([...per], (x) => x.n),
    inflow: top(per.filter((x) => x.net > 0), (x) => x.net, 6),
    outflow: top(per.filter((x) => x.net < 0), (x) => -x.net, 6),
    pressure: top(per.filter((x) => x.b + x.s >= 3000 && x.n >= 8), (x) => x.share ?? 0),
    // the price from the first to the last real trade of the 15 minutes (coins with 6+ trades and $1,500+ traded)
    fast: top(per.filter((x) => x.ch > 0 && x.n >= 6 && x.b + x.s >= 1500), (x) => x.ch, 6),
    drop: top(per.filter((x) => x.ch < 0 && x.n >= 6 && x.b + x.s >= 1500), (x) => -x.ch, 6),
  };
}

/* ---------- pump.fun curves closest to finishing (read on-chain) ---------- */
const CURVE_TOKENS = 793_100_000; // coins a pump.fun curve sells before it is complete
async function curvesNow() {
  const idx = globalThis.__prWorld?.idx;
  if (!idx) throw new Error("the coin index is starting");
  const cand = [];
  for (const [k, hit] of idx) {
    if (!k.startsWith("solana:") || !hit?.row?.onCurve) continue;
    const mint = k.slice(7);
    if (!mint.endsWith("pump")) continue;
    const meta = solMeta(mint);
    if (meta) cand.push({ meta, v: num(hit.row.volume?.h24) || 0 });
  }
  cand.sort((a, b) => b.v - a.v);
  const pick = cand.slice(0, 100);
  if (!pick.length) return { rows: [], read: 0 };
  const [st, sol] = await Promise.all([readCurves(pick.map((x) => x.meta.a), { ttl: 60000, prio: "list" }), getSolUsd().catch(() => 0)]);
  const rows = [];
  for (const { meta, v } of pick) {
    const s = st.get(meta.a);
    if (!s || s.complete || !s.solQuote || !(s.realTok >= 0) || s.mayhem) continue;
    const done = Math.max(0, Math.min(100, ((CURVE_TOKENS - s.realTok) / CURVE_TOKENS) * 100));
    const mcap = s.priceSol > 0 && sol > 0 ? s.priceSol * s.supply * sol : null;
    rows.push({ ...meta, done: rd(done, 1), sol: rd(s.realSol, 2), m: mcap ? whole(mcap) : meta.m, v: whole(v) });
  }
  return { rows: rows.sort((a, b) => b.done - a.done).slice(0, 10), read: st.size };
}

/* ---------- big coins on Binance: trades, the book, today's sessions ---------- */
const BIG = [
  ["BTC", "BTCUSDT"],
  ["ETH", "ETHUSDT"],
  ["SOL", "SOLUSDT"],
];
async function tapeNow() {
  const out = [];
  for (const [c, sym] of BIG) {
    const l = await binanceJson(`/api/v3/aggTrades?symbol=${sym}&limit=1000`);
    if (!Array.isArray(l) || !l.length) continue;
    let buy = 0;
    let all = 0;
    const big = [];
    for (const t of l) {
      const usd = Number(t.p) * Number(t.q);
      if (!(usd > 0)) continue;
      all += usd;
      // m = the buyer was the maker: the taker sold
      if (!t.m) buy += usd;
      big.push({ usd: whole(usd), p: Number(t.p), buy: !t.m, t: t.T });
    }
    out.push({ c, buyShare: all > 0 ? rd((buy / all) * 100, 1) : null, usd: whole(all), from: l[0].T, to: l[l.length - 1].T, big: big.sort((a, b) => b.usd - a.usd).slice(0, 6) });
  }
  if (!out.length) throw new Error("Binance isn't answering");
  return { coins: out };
}
async function wallsNow() {
  const out = [];
  for (const [c, sym] of BIG) {
    const d = await binanceJson(`/api/v3/depth?symbol=${sym}&limit=500`);
    if (!d?.bids?.length || !d?.asks?.length) continue;
    const mid = (Number(d.bids[0][0]) + Number(d.asks[0][0])) / 2;
    const step = mid * 0.001; // levels grouped by 0.1% of the price
    const group = (side, dir) => {
      const m = new Map();
      let near = 0;
      for (const [p0, q0] of side) {
        const p = Number(p0);
        const usd = p * Number(q0);
        if (Math.abs(p / mid - 1) > 0.02) continue;
        if (Math.abs(p / mid - 1) <= 0.01) near += usd;
        const b = dir < 0 ? Math.floor(p / step) * step : Math.ceil(p / step) * step;
        m.set(b, (m.get(b) || 0) + usd);
      }
      return { near, walls: [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, usd]) => ({ p: rd(p, p > 100 ? 1 : 3), usd: whole(usd), away: rd((p / mid - 1) * 100, 2) })) };
    };
    const bid = group(d.bids, -1);
    const ask = group(d.asks, 1);
    out.push({ c, mid: rd(mid, mid > 100 ? 2 : 4), bids: bid.walls, asks: ask.walls, bid1: whole(bid.near), ask1: whole(ask.near) });
  }
  if (!out.length) throw new Error("Binance isn't answering");
  return { coins: out };
}
// Today's parts of the world (UTC): Asia 00-08, Europe 08-14, America 14-21, late 21-24; and how wild the last 24 hours
// were against the last 30 days (average hourly high-low range)
const PARTS = [
  ["Asia", 0, 8],
  ["Europe", 8, 14],
  ["America", 14, 21],
  ["Late", 21, 24],
];
async function dayNow() {
  const out = [];
  for (const [c, sym] of BIG) {
    const k = await binanceJson(`/api/v3/klines?symbol=${sym}&interval=1h&limit=721`);
    if (!Array.isArray(k) || k.length < 48) continue;
    const bars = k.map((x) => ({ t: x[0], o: Number(x[1]), h: Number(x[2]), l: Number(x[3]), c: Number(x[4]) }));
    const dayStart = Math.floor(Date.now() / 86400000) * 86400000;
    const parts = PARTS.map(([name, a, b]) => {
      const inPart = bars.filter((x) => x.t >= dayStart + a * 3600000 && x.t < dayStart + b * 3600000);
      if (!inPart.length) return { name, a, b, move: null };
      return { name, a, b, move: rd((inPart[inPart.length - 1].c / inPart[0].o - 1) * 100, 2), live: inPart[inPart.length - 1].t + 3600000 > Date.now() || undefined };
    });
    const range = (l) => l.reduce((s, x) => s + (x.h - x.l) / x.o, 0) / l.length * 100;
    const last24 = bars.slice(-24);
    const month = bars.slice(0, -24);
    const today = bars.filter((x) => x.t >= dayStart);
    out.push({
      c,
      price: bars[bars.length - 1].c,
      day: today.length ? rd((today[today.length - 1].c / today[0].o - 1) * 100, 2) : null,
      hour: rd((bars[bars.length - 1].c / bars[bars.length - 1].o - 1) * 100, 2),
      parts,
      wild24: rd(range(last24), 3),
      wild30: rd(range(month), 3),
    });
  }
  if (!out.length) throw new Error("Binance isn't answering");
  return { coins: out };
}

/* ---------- what it costs to send money on each network right now ---------- */
const EVM = [
  ["Ethereum", "ethereum-rpc.publicnode.com", "ETH"],
  ["Base", "base-rpc.publicnode.com", "ETH", true],
  ["Arbitrum", "arbitrum-one-rpc.publicnode.com", "ETH", true],
  ["Optimism", "optimism-rpc.publicnode.com", "ETH", true],
  ["Polygon", "polygon-bor-rpc.publicnode.com", "POL"],
  ["BNB Chain", "bsc-rpc.publicnode.com", "BNB"],
  ["Avalanche", "avalanche-c-chain-rpc.publicnode.com", "AVAX"],
];
const rpc = (host, method, params = []) =>
  fetch(`https://${host}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store", signal: AbortSignal.timeout(7000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => j?.result ?? null)
    .catch(() => null);
async function feesNow() {
  const syms = ["ETHUSDT", "BNBUSDT", "POLUSDT", "AVAXUSDT", "BTCUSDT", "SOLUSDT"];
  const [px, gas, btc, solFees] = await Promise.all([
    binanceJson(`/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(syms))}`),
    Promise.all(EVM.map(([, host]) => rpc(host, "eth_gasPrice"))),
    fetch("https://mempool.space/api/v1/fees/recommended", { cache: "no-store", signal: AbortSignal.timeout(7000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    withRpc((c) => c.getRecentPrioritizationFees()).catch(() => null),
  ]);
  const price = {};
  for (const x of Array.isArray(px) ? px : []) price[x.symbol.replace("USDT", "")] = Number(x.price);
  const rows = [];
  EVM.forEach(([name, , coin, l2], i) => {
    const wei = gas[i] ? parseInt(gas[i], 16) : NaN;
    const p = price[coin];
    if (!(wei > 0) || !(p > 0)) return;
    const gwei = wei / 1e9;
    rows.push({ name, coin, gwei: rd(gwei, gwei < 0.01 ? 5 : 3), send: rd((wei * 21000 / 1e18) * p, 5), token: rd((wei * 65000 / 1e18) * p, 5), swap: rd((wei * 180000 / 1e18) * p, 5), l2: l2 || undefined });
  });
  if (btc?.fastestFee > 0 && price.BTC > 0) {
    // a typical one-input, two-output payment is about 140 vbytes
    rows.push({ name: "Bitcoin", coin: "BTC", satvb: btc.fastestFee, hour: btc.hourFee, send: rd((btc.fastestFee * 140 / 1e8) * price.BTC, 4), slow: rd((btc.hourFee * 140 / 1e8) * price.BTC, 4) });
  }
  if (price.SOL > 0) {
    const pri = (Array.isArray(solFees) ? solFees : []).map((x) => Number(x.prioritizationFee) || 0).sort((a, b) => a - b);
    const med = pri.length ? pri[pri.length >> 1] : 0; // micro-lamports per compute unit
    // a plain send: 5,000 lamports base fee; a swap: base fee + the median priority fee for ~200,000 compute units
    rows.push({ name: "Solana", coin: "SOL", send: rd((5000 / 1e9) * price.SOL, 5), token: rd((5000 / 1e9) * price.SOL, 5), swap: rd(((5000 + (med * 200000) / 1e6) / 1e9) * price.SOL, 5), pri: med });
  }
  if (!rows.length) throw new Error("no network answered");
  return { rows: rows.sort((a, b) => a.send - b.send) };
}

/* ---------- futures on Lighter: the biggest open bets and today's movers ---------- */
async function lighterNow() {
  const j = await fetch("https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails", { cache: "no-store", signal: AbortSignal.timeout(9000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const one = (v) => v == null || Number(v) === 1;
  const l = (j?.order_book_details || [])
    .filter((m) => m.status === "active" && m.market_type === "perp" && !m.market_config?.hidden && !m.is_frozen && one(m.multiplier) && one(m.quote_multiplier))
    .map((m) => {
      const px = num(m.last_trade_price);
      return { s: m.symbol, id: m.market_id, px, oi: px > 0 ? whole((num(m.open_interest) || 0) * px) : 0, vol: whole(num(m.daily_quote_token_volume) || 0), ch: num(m.daily_price_change) };
    })
    .filter((m) => m.px > 0);
  if (!l.length) throw new Error("Lighter isn't answering");
  const busy = l.filter((m) => m.vol >= 100000 && m.ch != null);
  return {
    markets: l.length,
    oi: whole(l.reduce((s, m) => s + m.oi, 0)),
    top: [...l].sort((a, b) => b.oi - a.oi).slice(0, 10),
    up: [...busy].sort((a, b) => b.ch - a.ch).slice(0, 5),
    down: [...busy].sort((a, b) => a.ch - b.ch).slice(0, 5),
  };
}

/* ---------- exchange coins: this hour's movers and new listings (the exchange coins robot's memory) ---------- */
async function cexNow() {
  const rows = cexAll();
  if (!rows?.length) throw new Error("the exchange coins robot is starting");
  const face = (r) => ({ id: r.cgId, y: r.baseToken.symbol, n: r.baseToken.name, i: r.info?.imageUrl || "", p: r.priceUsd, h1: r.priceChange.h1, h24: r.priceChange.h24, v: whole(r.volume.h24), on: r.cex.on.length });
  const live = rows.filter((r) => r.cex?.live && r.volume?.h24 >= 1_000_000 && r.priceChange?.h1 != null && r.priceUsd > 0);
  const { listed } = cexNew();
  return {
    coins: live.length,
    up: live.filter((r) => r.priceChange.h1 > 0).sort((a, b) => b.priceChange.h1 - a.priceChange.h1).slice(0, 8).map(face),
    down: live.filter((r) => r.priceChange.h1 < 0).sort((a, b) => a.priceChange.h1 - b.priceChange.h1).slice(0, 8).map(face),
    listed: [...listed].sort((a, b) => b.t - a.t).slice(0, 8).map((x) => ({ id: x.id, y: x.sym, n: x.name, i: x.image || "", ex: x.ex, t: x.t, then: x.then, p: x.price, since: x.since })),
  };
}

/* ---------- Bitcoin's waiting room (mempool.space) ---------- */
async function btcqNow() {
  const get = (u) => fetch(`https://mempool.space/api${u}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [m, blocks, fees] = await Promise.all([get("/mempool"), get("/v1/fees/mempool-blocks"), get("/v1/fees/recommended")]);
  if (!m?.count) throw new Error("mempool.space isn't answering");
  return {
    count: m.count,
    vmb: rd(m.vsize / 1e6, 1),
    next: (Array.isArray(blocks) ? blocks : []).slice(0, 6).map((b) => ({ n: b.nTx, fee: rd(b.medianFee, 2), lo: rd(b.feeRange?.[0], 2), hi: rd(b.feeRange?.[b.feeRange.length - 1], 1) })),
    fast: fees?.fastestFee ?? null,
    hour: fees?.hourFee ?? null,
  };
}

/* ---------- cache ---------- */
// kind -> [reader, fresh for (ms)]
const KINDS = { cex: [cexNow, 30000], sol: [solNow, 8000], curves: [curvesNow, 30000], tape: [tapeNow, 15000], walls: [wallsNow, 15000], day: [dayNow, 120000], fees: [feesNow, 30000], lighter: [lighterNow, 30000], btcq: [btcqNow, 30000] };
export const RADAR_KINDS = Object.keys(KINDS);
export async function radarKind(k) {
  const job = KINDS[k];
  if (!job) return { error: "unknown kind" };
  const had = R.cache.get(k);
  const fresh = had && Date.now() - had.at < job[1];
  if (fresh) return had;
  const run = () => {
    if (R.busy.get(k)) return R.busy.get(k);
    const p = job[0]()
      .then((d) => {
        const v = { at: Date.now(), d };
        R.cache.set(k, v);
        return v;
      })
      .catch((e) => (had ? had : { at: Date.now(), error: String(e?.message || e).slice(0, 120) }))
      .finally(() => R.busy.delete(k));
    R.busy.set(k, p);
    return p;
  };
  // an older answer is served at once while a fresh one is read (up to 10 minutes old)
  if (had?.d && Date.now() - had.at < 10 * MIN) {
    run();
    return had;
  }
  return run();
}
