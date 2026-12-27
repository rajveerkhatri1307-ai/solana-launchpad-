// Radar (Pro Hub → Radar): what is happening in the market right now. Every figure is real and comes from data the
// server already holds (pump.fun trades in the trade store, the coin index of worldCalls.js, scam-check verdicts) or
// from public sources read only while someone looks (Binance's book, trades and candles; public chain servers for
// network fees; mempool.space). Nothing is estimated. Each kind is cached for a few seconds and shared by every visitor.
import { binanceJson } from "../binance";
import { readCurves } from "./curveState";
import { withRpc } from "./solanaRpc";
import { getSolUsd } from "./solUsd";
import { cexAll, cexNew } from "./cexCoins";
import { chainRows } from "./chainCoins";
import { worldFeed } from "./worldCalls";
import { ltOffered } from "../ltScope";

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
  return { a: mint, y: c.baseToken.symbol, n: c.baseToken.name || "", i: c.info?.imageUrl || "", m: num(c.marketCap) || null, curve: c.onCurve ? 1 : undefined, born: msOf(c.createdAt || c.pairCreatedAt) || undefined };
}
// a time in ms (lists give seconds or ms)
function msOf(v) {
  const t = Number(v);
  if (!(t > 0)) return 0;
  return t < 1e12 ? t * 1000 : t;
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
  // more rows than a card shows at first: a card with room beside a longer one shows more of them (hub/room.js)
  const top = (l, f, k = 16) => l.sort((a, b) => f(b) - f(a)).slice(0, k);
  const now = Date.now();
  return {
    coins: per.length,
    trades,
    buys: top(buys, (x) => x.usd),
    sells: top(sells, (x) => x.usd),
    busy: top([...per], (x) => x.n, 14),
    inflow: top(per.filter((x) => x.net > 0), (x) => x.net, 12),
    outflow: top(per.filter((x) => x.net < 0), (x) => -x.net, 12),
    pressure: top(per.filter((x) => x.b + x.s >= 3000 && x.n >= 8), (x) => x.share ?? 0, 14),
    // the price from the first to the last real trade of the 15 minutes (coins with 6+ trades and $1,500+ traded)
    fast: top(per.filter((x) => x.ch > 0 && x.n >= 6 && x.b + x.s >= 1500), (x) => x.ch, 10),
    drop: top(per.filter((x) => x.ch < 0 && x.n >= 6 && x.b + x.s >= 1500), (x) => -x.ch, 10),
    // coins under 3 hours old (their list's own creation time) that traded in the last 15 minutes, busiest first
    young: top(per.filter((x) => x.born > 0 && now - x.born < 3 * 3600e3 && now - x.born >= 0), (x) => x.n, 12),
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
  return { rows: rows.sort((a, b) => b.done - a.done).slice(0, 16), read: st.size };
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
  // more big coins' parts of today (a short read: today's hourly candles only), shown when the card has room
  const dayStart = Math.floor(Date.now() / 86400000) * 86400000;
  const extra = [];
  for (const [c, sym] of DAY_MORE) {
    const k = await binanceJson(`/api/v3/klines?symbol=${sym}&interval=1h&limit=30`).catch(() => null);
    if (!Array.isArray(k) || !k.length) continue;
    const bars = k.map((x) => ({ t: x[0], o: Number(x[1]), c: Number(x[4]) })).filter((x) => x.t >= dayStart);
    if (!bars.length) continue;
    const parts = PARTS.map(([name, a, b]) => {
      const inPart = bars.filter((x) => x.t >= dayStart + a * 3600000 && x.t < dayStart + b * 3600000);
      if (!inPart.length) return { name, a, b, move: null };
      return { name, a, b, move: rd((inPart[inPart.length - 1].c / inPart[0].o - 1) * 100, 2), live: inPart[inPart.length - 1].t + 3600000 > Date.now() || undefined };
    });
    extra.push({ c, parts, day: rd((bars[bars.length - 1].c / bars[0].o - 1) * 100, 2) });
  }
  return { coins: out, extra };
}
const DAY_MORE = [["BNB", "BNBUSDT"], ["XRP", "XRPUSDT"], ["DOGE", "DOGEUSDT"], ["ADA", "ADAUSDT"], ["LINK", "LINKUSDT"], ["AVAX", "AVAXUSDT"], ["TRX", "TRXUSDT"], ["SUI", "SUIUSDT"]];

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
// only the markets the site offers (ltScope.js: crypto, gold & commodities, US stocks & indices)
async function lighterNow() {
  const j = await fetch("https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails", { cache: "no-store", signal: AbortSignal.timeout(9000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const one = (v) => v == null || Number(v) === 1;
  const l = (j?.order_book_details || [])
    .filter((m) => m.status === "active" && m.market_type === "perp" && !m.market_config?.hidden && !m.is_frozen && one(m.multiplier) && one(m.quote_multiplier) && ltOffered(m))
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
    top: [...l].sort((a, b) => b.oi - a.oi).slice(0, 16),
    syms: l.map((m) => m.s), // every offered market (the funding card's gap list keeps to them)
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
    up: live.filter((r) => r.priceChange.h1 > 0).sort((a, b) => b.priceChange.h1 - a.priceChange.h1).slice(0, 12).map(face),
    down: live.filter((r) => r.priceChange.h1 < 0).sort((a, b) => a.priceChange.h1 - b.priceChange.h1).slice(0, 12).map(face),
    listed: [...listed].sort((a, b) => b.t - a.t).slice(0, 12).map((x) => ({ id: x.id, y: x.sym, n: x.name, i: x.image || "", ex: x.ex, t: x.t, then: x.then, p: x.price, since: x.since })),
    // while no exchange added a coin lately: the youngest coins the exchanges trade (their real launch dates)
    young: cexNew()
      .young.filter((x) => x?.id && x.price > 0)
      .slice(0, 12)
      .map((x) => ({ id: x.id, y: x.sym, n: x.name, i: x.image || "", p: x.price, h24: x.h24, born: x.born, on: x.on?.length || 0 })),
  };
}

/* ---------- Bitcoin's waiting room (mempool.space) ---------- */
async function btcqNow() {
  const get = (u) => fetch(`https://mempool.space/api${u}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [m, blocks, fees, found] = await Promise.all([get("/mempool"), get("/v1/fees/mempool-blocks"), get("/v1/fees/recommended"), get("/v1/blocks")]);
  if (!m?.count) throw new Error("mempool.space isn't answering");
  return {
    count: m.count,
    vmb: rd(m.vsize / 1e6, 1),
    next: (Array.isArray(blocks) ? blocks : []).slice(0, 8).map((b) => ({ n: b.nTx, fee: rd(b.medianFee, 2), lo: rd(b.feeRange?.[0], 2), hi: rd(b.feeRange?.[b.feeRange.length - 1], 1) })),
    fast: fees?.fastestFee ?? null,
    hour: fees?.hourFee ?? null,
    // the last blocks found: when, by which miner, how many payments, their typical fee
    recent: (Array.isArray(found) ? found : []).slice(0, 10).map((b) => ({
      h: b.height,
      t: b.timestamp * 1000,
      n: b.tx_count,
      fee: rd(b.extras?.medianFee, 2),
      pool: b.extras?.pool?.name || null,
    })),
  };
}


/* ---------- funding on four exchanges (Lighter's own funding list: Lighter, Binance, Bybit, Hyperliquid) ---------- */
// Lighter publishes every exchange's current funding for the markets it lists, all per 8 hours (checked: Hyperliquid's
// own hourly figure × 8 matches it). Positive = holders of long bets pay those of short ones.
async function fundingNow() {
  const [j, lt] = await Promise.all([
    fetch("https://mainnet.zklighter.elliot.ai/api/v1/funding-rates", { cache: "no-store", signal: AbortSignal.timeout(9000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    radarKind("lighter"),
  ]);
  const rows = j?.funding_rates || [];
  if (!rows.length) throw new Error("Lighter's funding list isn't answering");
  const by = new Map();
  for (const x of rows) {
    const r = num(x.rate);
    if (r == null || !x.symbol) continue;
    const k = { lighter: "l", binance: "b", bybit: "y", hyperliquid: "h" }[x.exchange];
    if (!k) continue;
    if (!by.has(x.symbol)) by.set(x.symbol, {});
    by.get(x.symbol)[k] = r;
  }
  const markets = lt?.d?.top || [];
  const out = [];
  for (const m of markets) {
    const f = by.get(m.s);
    if (!f || f.l == null) continue;
    const others = ["b", "y", "h"].filter((k) => f[k] != null);
    if (!others.length) continue;
    out.push({ s: m.s, oi: m.oi, px: m.px, l: f.l, b: f.b ?? null, y: f.y ?? null, h: f.h ?? null });
  }
  // the widest gaps between exchanges among every market Lighter lists with 3+ exchanges
  const gaps = [];
  const offeredSyms = new Set(lt?.d?.syms || []);
  for (const [s, f] of by) {
    if (offeredSyms.size && !offeredSyms.has(s)) continue; // forex, Asian stocks, pre-IPO: not offered here
    const v = ["l", "b", "y", "h"].filter((k) => f[k] != null).map((k) => [k, f[k]]);
    if (v.length < 3) continue;
    v.sort((a, b) => a[1] - b[1]);
    gaps.push({ s, lo: v[0], hi: v[v.length - 1], gap: v[v.length - 1][1] - v[0][1] });
  }
  gaps.sort((a, b) => b.gap - a.gap);
  return { rows: out.slice(0, 14), gaps: gaps.slice(0, 10), markets: by.size };
}

/* ---------- the biggest options trades of the last hour (Deribit, BTC and ETH) ---------- */
const MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
function optName(n) {
  // BTC-27DEC26-47500-P
  const m = /^([A-Z]+)-(\d{1,2})([A-Z]{3})(\d{2})-([\d.]+)-([CP])$/.exec(n || "");
  if (!m || MON[m[3]] == null) return null;
  return { coin: m[1], exp: Date.UTC(2000 + Number(m[4]), MON[m[3]], Number(m[2]), 8), strike: Number(m[5]), put: m[6] === "P" };
}
async function optsNow() {
  const from = Date.now() - 60 * MIN;
  const get = (cur) =>
    fetch(`https://www.deribit.com/api/v2/public/get_last_trades_by_currency_and_time?currency=${cur}&kind=option&start_timestamp=${from}&end_timestamp=${Date.now()}&count=1000&sorting=desc`, { cache: "no-store", signal: AbortSignal.timeout(9000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.result?.trades || [])
      .catch(() => null);
  const [btc, eth] = await Promise.all([get("BTC"), get("ETH")]);
  if (!btc && !eth) throw new Error("Deribit isn't answering");
  const sum = { callBuy: 0, callSell: 0, putBuy: 0, putSell: 0 };
  // one order filled against several sellers at the same moment comes as several trades: added together here
  const orders = new Map();
  let n = 0;
  for (const t of [...(btc || []), ...(eth || [])]) {
    const o = optName(t.instrument_name);
    const idx = num(t.index_price);
    const px = num(t.price);
    const amt = num(t.amount);
    if (!o || !(idx > 0) || !(px >= 0) || !(amt > 0)) continue;
    n++;
    const prem = px * idx * amt; // the option's price is in the coin itself
    const side = t.direction === "buy" ? "Buy" : "Sell";
    sum[(o.put ? "put" : "call") + side] += prem;
    const k = `${t.timestamp}|${t.instrument_name}|${t.direction}`;
    const had = orders.get(k);
    if (had) {
      had.amt += amt;
      had.prem += prem;
      had.size += amt * idx;
    } else orders.set(k, { ...o, side: t.direction === "buy" ? "b" : "s", amt, prem, size: amt * idx, iv: rd(num(t.iv), 1), ms: t.timestamp, blk: t.block_trade_id ? 1 : undefined, idx: whole(idx) });
  }
  const all = [...orders.values()].map((x) => ({ ...x, amt: rd(x.amt, 2), prem: whole(x.prem), size: whole(x.size) })).sort((a, b) => b.prem - a.prem);
  return { trades: n, top: all.slice(0, 14), sum: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, whole(v)])) };
}

/* ---------- other chains this hour (the all-chains robot's rows: scam-checked coins on every chain but Solana) ---------- */
async function chainsNow() {
  const rows = chainRows().filter((r) => r.chainSafe && r.chainId && r.chainId !== "solana" && Number(r.priceUsd) > 0);
  if (!rows.length) throw new Error("the all-chains robot is starting");
  const now = Date.now();
  const face = (r) => ({ c: r.chainId, a: r.baseToken?.address, y: r.baseToken?.symbol || "", n: r.baseToken?.name || "", i: r.info?.imageUrl || "", p: num(r.priceUsd), h1: num(r.priceChange?.h1), h24: num(r.priceChange?.h24), v: whole(num(r.volume?.h24) || 0), l: whole(num(r.liquidity?.usd) || 0), t: msOf(r.createdAt || r.pairCreatedAt) || null });
  const busy = rows.filter((r) => num(r.volume?.h24) >= 50000 && num(r.liquidity?.usd) >= 20000 && num(r.priceChange?.h1) != null);
  const fresh = rows
    .filter((r) => {
      const t = msOf(r.createdAt || r.pairCreatedAt);
      return t > 0 && now - t < 6 * 3600e3 && now - t >= 0 && num(r.liquidity?.usd) >= 10000 && num(r.volume?.h24) >= 10000;
    })
    .sort((a, b) => num(b.volume?.h24) - num(a.volume?.h24));
  // each chain's typical coin this hour (coins with $20K+ traded in 24 hours, chains with 8+ of them)
  const per = new Map();
  for (const r of rows) {
    const h1 = num(r.priceChange?.h1);
    if (h1 == null || !(num(r.volume?.h24) >= 20000)) continue;
    if (!per.has(r.chainId)) per.set(r.chainId, []);
    per.get(r.chainId).push({ h1, h24: num(r.priceChange?.h24), v: num(r.volume?.h24) || 0 });
  }
  const mid = (l) => {
    const s = l.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    if (!s.length) return null;
    const k = s.length >> 1;
    return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
  };
  const chains = [...per]
    .filter(([, l]) => l.length >= 8)
    .map(([c, l]) => ({ c, n: l.length, h1: rd(mid(l.map((x) => x.h1)), 2), h24: rd(mid(l.map((x) => x.h24)), 1), up: rd((l.filter((x) => x.h1 > 0).length / l.length) * 100, 0), v: whole(l.reduce((s, x) => s + x.v, 0)) }))
    .sort((a, b) => b.h1 - a.h1);
  return {
    coins: busy.length,
    up: busy.filter((r) => num(r.priceChange.h1) > 0).sort((a, b) => num(b.priceChange.h1) - num(a.priceChange.h1)).slice(0, 12).map(face),
    down: busy.filter((r) => num(r.priceChange.h1) < 0).sort((a, b) => num(a.priceChange.h1) - num(b.priceChange.h1)).slice(0, 12).map(face),
    fresh: fresh.slice(0, 14).map(face),
    chains: chains.slice(0, 16),
  };
}

/* ---------- callouts: the last hour's, and the best of the day since their call (world callout robot) ---------- */
async function callsNow() {
  const last = worldFeed({ sort: "new", within: 60 * MIN, n: 16 }).calls;
  const best = worldFeed({ sort: "now", within: 24 * 60 * MIN, n: 14 }).calls;
  const face = (x) => ({ s: x.s, t: x.t, p0: x.p0, p: x.p, c: x.c, a: x.a, y: x.y, n: x.n, i: x.i, m: x.m, d: x.d });
  return { last: last.map(face), best: best.filter((x) => !x.d && x.p > 0 && x.p0 > 0).map(face) };
}

/* ---------- cache ---------- */
// kind -> [reader, fresh for (ms)]
const KINDS = { cex: [cexNow, 30000], sol: [solNow, 8000], curves: [curvesNow, 30000], tape: [tapeNow, 15000], walls: [wallsNow, 15000], day: [dayNow, 120000], fees: [feesNow, 30000], lighter: [lighterNow, 30000], btcq: [btcqNow, 30000], funding: [fundingNow, 60000], opts: [optsNow, 60000], chains: [chainsNow, 30000], calls: [callsNow, 20000] };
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
