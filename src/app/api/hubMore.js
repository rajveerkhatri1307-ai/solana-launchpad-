// More market-wide figures for Pro Hub, read by the market desk robot (hubData.js) from free public sources:
//   chain     Bitcoin's network: fees, queue, blocks, difficulty, computing power, who mines (mempool.space); addresses,
//             transfers and market value against what holders paid (Blockchain.com)
//   holders   companies that hold Bitcoin (CoinGecko)
//   fx        the dollar in rupees every day since 2010 and against nine other currencies (European Central Bank)
//   events    this week's economic calendar with the publishers' own dates
//   markets   gold, oil, share indices, shares and currencies as they trade on Lighter, with their daily closes
//   gold      an ounce of gold in dollars since 2020 (PAX Gold on Binance, a token for one ounce)
//   funding   what futures traders pay on Binance, Bybit and Hyperliquid for each coin, side by side
//   fundpast  the same payment day by day (Hyperliquid)
//   bets      open futures bets, accounts long and short, takers buying and selling (OKX)
//   liq       futures positions closed by force in the last hour (OKX)
//   options   every Bitcoin and Ether option: expected moves, open contracts, chances (Deribit)
//   tvl       money locked in apps by chain, with its past (DefiLlama)
//   defi      the biggest apps, kinds of apps, and value against yearly fees (DefiLlama)
//   yields    what dollar coins and staking pay (DefiLlama)
//   dollars   digital dollars since 2018 and the ones off $1 (DefiLlama)
//   dexpast   trading on decentralised exchanges day by day (DefiLlama)
//   perps     futures traded on-chain (DefiLlama)
//   hacks     every recorded hack: this year's, the biggest, how they happen (DefiLlama)
//   venues    the biggest futures exchanges (CoinGecko)
//   mood      the Fear & Greed index every day since 2018 (alternative.me)
//   hours     Bitcoin's move by hour of the day in India (Binance hourly candles)
//   solnet    Solana's network now (its own RPC)
//   eth       Ethereum's network: gas, blob fees, how full blocks are and the ETH burnt, block by block over the last
//             24 hours (public Ethereum servers: eth_feeHistory, 1,024 blocks a call, and the blocks' own times)
import { json, post, num, rd, sig, whole, sum } from "./hubJson";
import { cexRow } from "./cexCoins";
import { lighterMarkets } from "./lighterMarkets";
import { ltCandles } from "../lighter";
import { binanceJson } from "../binance";
import { withRpc } from "./solanaRpc";

const DAY = 86400000;
const dayOf = (ms) => Math.floor(ms / DAY);
const pc = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = (p) => p.catch(() => null);
const K = (globalThis.__prHubMore ||= { candles: {}, liq: new Map(), bc: {} });

/* ---------- Bitcoin's network ---------- */
const SUBSIDY = (h) => 50 / 2 ** Math.floor(h / 210000);
function mined(height) {
  let left = height + 1;
  let s = 0;
  for (let e = 0; left > 0; e++) {
    const n = Math.min(left, 210000);
    s += n * (50 / 2 ** e);
    left -= n;
  }
  return s;
}
// Blockchain.com answers one question at a time, and not always: each chart is kept a day and asked for in turn
async function bcChart(name, span) {
  const old = K.bc[name];
  if (old && Date.now() - old.at < 12 * 3600000) return old.v;
  const j = await calm(json(`https://api.blockchain.info/charts/${name}?timespan=${span}&sampled=true&metadata=false&format=json`, {}, 20000));
  const v = (j?.values || []).filter((p) => p.y > 0).map((p) => [dayOf(p.x * 1000), sig(p.y, 5)]);
  if (v.length > 50) K.bc[name] = { at: Date.now(), v };
  await wait(1500);
  return v.length > 50 ? v : old?.v || null;
}
async function chain() {
  const M = "https://mempool.space/api";
  const [fees, diff, mem, height, hash, pools, reward] = await Promise.all([json(`${M}/v1/fees/recommended`), json(`${M}/v1/difficulty-adjustment`), json(`${M}/mempool`), json(`${M}/blocks/tip/height`), calm(json(`${M}/v1/mining/hashrate/1y`)), calm(json(`${M}/v1/mining/pools/1w`)), calm(json(`${M}/v1/mining/reward-stats/144`))]);
  if (!(height > 900000)) throw new Error("no block height");
  const next = (Math.floor(height / 210000) + 1) * 210000;
  const rate = (hash?.hashrates || []).map((x) => [dayOf(x.timestamp * 1000), sig(x.avgHashrate / 1e18, 4)]);
  const price = num(cexRow("bitcoin")?.priceUsd);
  const blocks = reward ? reward.endBlock - reward.startBlock + 1 : 0;
  const paid = blocks ? Number(reward.totalReward) / 1e8 : null;
  const share = pools?.pools?.length ? pools.pools.map((p) => [p.name, p.blockCount]) : null;
  return {
    height,
    fees: { fast: fees.fastestFee, half: fees.halfHourFee, hour: fees.hourFee, low: fees.economyFee },
    queue: { n: mem?.count ?? null, blocks: mem?.vsize ? rd(mem.vsize / 1e6, 1) : null },
    diff: { change: rd(diff.difficultyChange, 1), was: rd(diff.previousRetarget, 1), at: diff.estimatedRetargetDate, left: diff.remainingBlocks, done: rd(diff.progressPercent, 0), blockS: whole(diff.timeAvg / 1000) },
    halving: { height: next, left: next - height, now: SUBSIDY(height), then: SUBSIDY(next), at: Date.now() + (next - height) * 600000 },
    mined: whole(mined(height)),
    hash: rate,
    now: num(hash?.currentHashrate) ? sig(hash.currentHashrate / 1e18, 4) : rate.at(-1)?.[1] || null,
    pools: share && share.slice(0, 8),
    poolBlocks: share ? share.reduce((s, p) => s + p[1], 0) : null,
    // what one petahash of computing power earned in the last day (144 blocks)
    reward: paid ? { btc: rd(paid, 1), feePct: rd((Number(reward.totalFee) / Number(reward.totalReward)) * 100, 1), tx: Number(reward.totalTx), usd: price ? whole(paid * price) : null, perPh: price && rate.length ? rd((paid * price) / (rate.at(-1)[1] * 1000), 2) : null } : null,
    addresses: await bcChart("n-unique-addresses", "3years"),
    transfers: await bcChart("n-transactions", "3years"),
    mvrv: await bcChart("mvrv", "all"),
  };
}
async function holders() {
  const j = await json("https://api.coingecko.com/api/v3/companies/public_treasury/bitcoin", { "x-pr-prio": "back" });
  if (!j?.companies?.length) throw new Error("an empty list");
  return { total: rd(j.total_holdings, 0), pct: rd(j.market_cap_dominance, 2), n: j.companies.length, rows: j.companies.slice(0, 15).map((c) => ({ name: c.name, sym: String(c.symbol || "").split(".")[0], land: c.country, btc: rd(c.total_holdings, 0), paid: num(c.total_entry_value_usd) > 0 ? whole(c.total_entry_value_usd) : null })) };
}

/* ---------- currencies, events, world markets ---------- */
async function fx() {
  const to = new Date().toISOString().slice(0, 10);
  const F = "https://api.frankfurter.dev/v1";
  const [inr, all] = await Promise.all([json(`${F}/2010-01-01..${to}?base=USD&symbols=INR`, {}, 30000), calm(json(`${F}/${new Date(Date.now() - 372 * DAY).toISOString().slice(0, 10)}..${to}?base=USD&symbols=INR,EUR,GBP,JPY,CNY,BRL,TRY,KRW,AUD,CHF`, {}, 30000))]);
  const days = Object.entries(inr?.rates || {}).map(([d, r]) => [Date.parse(d) / DAY, r.INR]).filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]);
  if (days.length < 1000) throw new Error("no rates");
  const rows = Object.entries(all?.rates || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const last = rows.at(-1);
  const back = (n) => rows.filter((r) => Date.parse(r[0]) <= Date.parse(last[0]) - n * DAY).at(-1);
  const other = last ? Object.keys(last[1]).map((c) => ({ c, now: last[1][c], m1: back(30) ? rd(pc(1 / last[1][c], 1 / back(30)[1][c])) : null, y1: back(365) ? rd(pc(1 / last[1][c], 1 / back(365)[1][c])) : null })) : [];
  return { inr: days, other, date: last?.[0] || null };
}
async function events() {
  const j = await json("https://nfs.faireconomy.media/ff_calendar_thisweek.json");
  if (!Array.isArray(j)) throw new Error("no calendar");
  return { rows: j.filter((e) => e.title && Date.parse(e.date) > 0 && /high|medium/i.test(e.impact) && ["USD", "EUR", "GBP", "JPY", "CNY"].includes(e.country)).map((e) => ({ t: Date.parse(e.date), name: String(e.title).slice(0, 60), cur: e.country, big: /high/i.test(e.impact), exp: e.forecast || null, was: e.previous || null })) };
}
const WORLD = { XAU: ["Gold", "metal"], XAG: ["Silver", "metal"], XCU: ["Copper", "metal"], XPT: ["Platinum", "metal"], WTI: ["Oil (WTI)", "energy"], BRENTOIL: ["Oil (Brent)", "energy"], NATGAS: ["Natural gas", "energy"], US500: ["S&P 500", "index"], US100: ["Nasdaq-100", "index"], IWM: ["Small US companies", "index"], EURUSD: ["Euro", "money"], GBPUSD: ["Pound", "money"], USDJPY: ["Dollar in yen", "money"], COIN: ["Coinbase", "crypto"], MSTR: ["Strategy", "crypto"], HOOD: ["Robinhood", "crypto"], CRCL: ["Circle", "crypto"], NVDA: ["Nvidia", "share"], TSLA: ["Tesla", "share"], AAPL: ["Apple", "share"], GOOGL: ["Alphabet", "share"], MSFT: ["Microsoft", "share"], AMZN: ["Amazon", "share"], META: ["Meta", "share"] };
async function markets() {
  const list = await lighterMarkets();
  if (list.length < 20) throw new Error("no markets");
  const rows = [];
  let read = 0;
  for (const [sym, [name, kind]] of Object.entries(WORLD)) {
    const m = list.find((x) => x.sym === sym && x.group !== "crypto");
    if (!m || !(m.mark > 0 || m.last > 0)) continue;
    let k = K.candles[sym];
    if ((!k || Date.now() - k.at > 6 * 3600000) && read < 24) {
      read++;
      const c = await calm(ltCandles(m.id, "1d", 420));
      // the day still running is left out: today is the live price
      if (c?.length > 20) k = K.candles[sym] = { at: Date.now(), v: c.filter((x) => x.time < Math.floor(Date.now() / DAY) * 86400).map((x) => [x.time / 86400, sig(x.close)]) };
      await wait(250);
    }
    const p = m.mark || m.last;
    const at = (n) => k?.v.filter((x) => x[0] <= dayOf(Date.now()) - n).at(-1)?.[1];
    rows.push({ sym, name, kind, p, h24: rd(m.change), m30: at(30) ? rd(pc(p, at(30))) : null, m90: at(90) ? rd(pc(p, at(90))) : null, vol: whole(m.vol), days: k?.v || [] });
  }
  if (rows.length < 8) throw new Error("no markets");
  return { rows };
}
async function gold() {
  let out = [];
  let end = "";
  for (let i = 0; i < 3; i++) {
    const l = await binanceJson(`/api/v3/klines?symbol=PAXGUSDT&interval=1d&limit=1000${end}`, 15000);
    if (!l?.length) break;
    out = [...l.map((k) => [dayOf(k[0]), Number(k[4])]), ...out];
    if (l.length < 1000) break;
    end = `&endTime=${l[0][0] - 1}`;
  }
  if (out.length < 500) throw new Error("no candles");
  return { days: out };
}
async function hours() {
  let out = [];
  let end = "";
  for (let i = 0; i < 9; i++) {
    const l = await binanceJson(`/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=1000${end}`, 15000);
    if (!l?.length) break;
    out = [...l, ...out];
    end = `&endTime=${l[0][0] - 1}`;
  }
  out = out.filter((k) => k[0] + 3600000 <= Date.now()).slice(-8760);
  if (out.length < 4000) throw new Error("no candles");
  // the hour a candle starts in India is a half hour (UTC + 5:30): 18:30 to 19:30 is called "18:30"
  const by = Array.from({ length: 24 }, () => []);
  for (const k of out) by[new Date(k[0]).getUTCHours()].push([pc(Number(k[4]), Number(k[1])), pc(Number(k[2]), Number(k[3])), Number(k[7])]);
  const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const rows = by.map((l, u) => ({ u, n: l.length, sum: rd(l.reduce((s, x) => s + x[0], 0)), up: whole((l.filter((x) => x[0] > 0).length / l.length) * 100), range: rd(mid(l.map((x) => x[1])), 2), vol: whole(l.reduce((s, x) => s + x[2], 0) / l.length) }));
  // the day split in three by where people are awake (UTC): Asia 0-8, Europe 8-14, America 14-24
  const part = (a, b) => {
    const r = rows.filter((x) => x.u >= a && x.u < b);
    return { sum: rd(r.reduce((s, x) => s + x.sum, 0), 1), range: rd(r.reduce((s, x) => s + x.range, 0) / r.length), vol: whole(r.reduce((s, x) => s + x.vol, 0) / r.length) };
  };
  return { n: out.length, from: out[0][0], rows, parts: { asia: part(0, 8), europe: part(8, 14), america: part(14, 24) } };
}

/* ---------- futures ---------- */
const HL = "https://api.hyperliquid.xyz/info";
const PLACE = { BinPerp: "bin", BybitPerp: "byb", HlPerp: "hl" };
async function funding() {
  const [pred, meta] = await Promise.all([post(HL, { type: "predictedFundings" }), post(HL, { type: "metaAndAssetCtxs" })]);
  if (!Array.isArray(pred) || !Array.isArray(meta?.[0]?.universe)) throw new Error("no funding");
  const ctx = new Map(meta[0].universe.map((u, i) => [u.name, meta[1][i]]));
  const rows = [];
  for (const [coin, list] of pred) {
    const x = ctx.get(coin);
    const r = { coin: coin.replace(/^k(?=[A-Z])/, "") };
    for (const [place, f] of list || []) {
      const v = num(f?.fundingRate);
      // every exchange pays at its own pace: all of them written as % a year
      if (PLACE[place] && v != null && f.fundingIntervalHours > 0) r[PLACE[place]] = rd(((v * 100) / f.fundingIntervalHours) * 8760, 1);
    }
    r.oi = x ? whole(num(x.openInterest) * num(x.markPx)) : 0;
    r.vol = x ? whole(num(x.dayNtlVlm)) : 0;
    r.h24 = x && num(x.prevDayPx) > 0 ? rd(pc(num(x.markPx), num(x.prevDayPx)), 1) : null;
    rows.push(r);
  }
  return { rows: rows.filter((r) => r.oi > 5e5).sort((a, b) => b.oi - a.oi).slice(0, 120), places: rows.length };
}
async function fundpast() {
  const out = {};
  for (const coin of ["BTC", "ETH", "SOL"]) {
    const by = new Map();
    let from = Date.now() - 120 * DAY;
    for (let i = 0; i < 7; i++) {
      const l = await post(HL, { type: "fundingHistory", coin, startTime: from });
      if (!Array.isArray(l) || !l.length) break;
      for (const f of l) {
        const d = dayOf(f.time);
        const g = by.get(d) || [0, 0];
        by.set(d, [g[0] + Number(f.fundingRate), g[1] + 1]);
      }
      if (l.length < 500) break;
      from = l.at(-1).time + 1;
      await wait(200);
    }
    // the day's average hourly payment as % a year
    out[coin] = [...by].filter(([, g]) => g[1] >= 12).sort((a, b) => a[0] - b[0]).map(([d, g]) => [d, rd((g[0] / g[1]) * 100 * 8760, 1)]);
  }
  if (out.BTC.length < 20) throw new Error("no history");
  return { coins: out };
}
const OKX = "https://www.okx.com/api/v5";
const okx = async (p) => {
  const j = await json(`${OKX}${p}`, {}, 12000);
  if (j?.code !== "0" || !Array.isArray(j.data)) throw new Error("no answer");
  return j.data;
};
async function bets() {
  const out = {};
  for (const c of ["BTC", "ETH", "SOL", "XRP", "DOGE"]) {
    const [oi, acc, tak] = await Promise.all([calm(okx(`/rubik/stat/contracts/open-interest-volume?ccy=${c}&period=1D`)), calm(okx(`/rubik/stat/contracts/long-short-account-ratio?ccy=${c}&period=1H`)), calm(okx(`/rubik/stat/taker-volume?ccy=${c}&instType=CONTRACTS&period=1H`))]);
    if (!oi) continue;
    out[c] = {
      oi: oi.map((r) => [dayOf(Number(r[0])), whole(Number(r[1])), whole(Number(r[2]))]).reverse(),
      // accounts long for each account short -> share of accounts that are long
      long: (acc || []).slice(0, 336).map((r) => [Number(r[0]), rd((Number(r[1]) / (1 + Number(r[1]))) * 100, 1)]).reverse(),
      // OKX answers [time, sold, bought] in dollars
      take: (tak || []).slice(0, 48).map((r) => [Number(r[0]), whole(Number(r[2])), whole(Number(r[1]))]).reverse(),
    };
    await wait(450);
  }
  if (!out.BTC) throw new Error("no answer");
  return { coins: out };
}
async function liq() {
  if (!K.ct || Date.now() - K.ctAt > DAY) {
    const l = await okx("/public/instruments?instType=SWAP");
    K.ct = new Map(l.filter((x) => x.ctType === "linear" && x.settleCcy === "USDT").map((x) => [x.instId, Number(x.ctVal) * (Number(x.ctMult) || 1)]));
    K.ctAt = Date.now();
  }
  const hour = Date.now() - 3600000;
  const rows = [];
  const big = [];
  let full = true;
  for (const c of ["BTC", "ETH", "SOL", "XRP", "DOGE", "HYPE", "ZEC", "SUI", "ADA", "LINK"]) {
    const size = K.ct.get(`${c}-USDT-SWAP`);
    if (!(size > 0)) continue;
    const r = { c, long: 0, short: 0, n: 0 };
    let after = "";
    for (let page = 0; page < 5; page++) {
      const d = await calm(okx(`/public/liquidation-orders?instType=SWAP&state=filled&uly=${c}-USDT&limit=100${after}`));
      const l = d?.[0]?.details || [];
      for (const x of l) {
        const t = Number(x.ts);
        if (t < hour) continue;
        const usd = Number(x.sz) * size * Number(x.bkPx);
        if (!(usd > 0)) continue;
        r.n++;
        r[x.posSide === "short" || (x.posSide !== "long" && x.side === "buy") ? "short" : "long"] += usd;
        if (usd >= 5000) big.push({ c, usd: whole(usd), long: !(x.posSide === "short" || (x.posSide !== "long" && x.side === "buy")), p: Number(x.bkPx), t });
      }
      const last = Number(l.at(-1)?.ts);
      if (l.length < 100 || last < hour) break;
      if (page === 4) full = false;
      after = `&after=${last}`;
      await wait(60);
    }
    rows.push({ ...r, long: whole(r.long), short: whole(r.short) });
  }
  if (!rows.length) throw new Error("no answer");
  return { rows, big: big.sort((a, b) => b.usd - a.usd).slice(0, 12), full };
}
async function venues() {
  const j = await json("https://api.coingecko.com/api/v3/derivatives/exchanges?per_page=20", { "x-pr-prio": "back" });
  const btc = num(cexRow("bitcoin")?.priceUsd);
  if (!Array.isArray(j) || !(btc > 0)) throw new Error("an empty list");
  return { rows: j.map((x) => ({ name: x.name.replace(/ \((Futures|Derivatives)\)/, ""), oi: whole(num(x.open_interest_btc) * btc), vol: whole(num(x.trade_volume_24h_btc) * btc), pairs: x.number_of_perpetual_pairs })).filter((x) => x.oi > 0 || x.vol > 0).slice(0, 14) };
}

/* ---------- options ---------- */
const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
export function parseOption(name) {
  const m = /^(\w+)-(\d{1,2})([A-Z]{3})(\d{2})-(\d+)-([CP])$/.exec(name || "");
  return m && MONTHS[m[3]] != null ? { end: Date.UTC(2000 + Number(m[4]), MONTHS[m[3]], Number(m[2]), 8), k: Number(m[5]), call: m[6] === "C" } : null;
}
/** One coin's options as Deribit lists them, by expiry: [strike, open calls, open puts, volatility, chance above]. */
export function optionBook(list, now = Date.now()) {
  const by = new Map();
  let spot = null;
  const top = [];
  for (const o of list) {
    const x = parseOption(o.instrument_name);
    if (!x || x.end <= now) continue;
    spot = num(o.estimated_delivery_price) || spot;
    const e = by.get(x.end) || { end: x.end, f: num(o.underlying_price), k: new Map(), calls: 0, puts: 0, vol: 0 };
    const s = e.k.get(x.k) || { c: 0, p: 0 };
    const oi = num(o.open_interest) || 0;
    s[x.call ? "c" : "p"] = oi;
    s[x.call ? "cm" : "pm"] = num(o.mark_price);
    if (num(o.mark_iv) > 0) s[x.call ? "ci" : "pi"] = o.mark_iv;
    e.k.set(x.k, s);
    e[x.call ? "calls" : "puts"] += oi;
    e.vol += num(o.volume) || 0;
    by.set(x.end, e);
    top.push({ ...x, oi, vol: num(o.volume) || 0, usd: num(o.volume_usd) || 0, iv: num(o.mark_iv) });
  }
  const ends = [];
  for (const e of [...by.values()].sort((a, b) => a.end - b.end)) {
    const ks = [...e.k.keys()].sort((a, b) => a - b);
    const T = (e.end - now) / (365 * DAY);
    if (ks.length < 5 || !(e.f > 0)) continue;
    const S = ks.map((k) => {
      const s = e.k.get(k);
      return { k, c: s.c, p: s.p, iv: k >= e.f ? s.ci ?? s.pi : s.pi ?? s.ci, call: s.cm != null ? s.cm * e.f : null };
    });
    // the volatility at today's price, between the two strikes around it
    const hi = S.findIndex((s) => s.k >= e.f);
    const a = S[Math.max(0, hi - 1)];
    const b = S[hi < 0 ? S.length - 1 : hi];
    const iv = !(a?.iv > 0) ? b?.iv : !(b?.iv > 0) || b.k === a.k ? a.iv : a.iv + ((b.iv - a.iv) * (e.f - a.k)) / (b.k - a.k);
    // the chance the market puts on ending above a strike: how fast a call loses value as its strike rises
    const above = S.map((s, i) => {
      const l = S[Math.max(0, i - 1)];
      const r = S[Math.min(S.length - 1, i + 1)];
      return l.call != null && r.call != null && r.k > l.k ? Math.min(1, Math.max(0, (l.call - r.call) / (r.k - l.k))) : null;
    });
    // the price at which today's open options would pay out least
    let pain = null;
    let least = Infinity;
    for (const s of S) {
      let pay = 0;
      for (const q of S) pay += q.c * Math.max(0, s.k - q.k) + q.p * Math.max(0, q.k - s.k);
      if (pay < least) ((least = pay), (pain = s.k));
    }
    const sd = iv > 0 ? (iv / 100) * Math.sqrt(T) : null;
    ends.push({ end: e.end, f: sig(e.f), calls: rd(e.calls, 1), puts: rd(e.puts, 1), vol: rd(e.vol, 1), pain: e.calls + e.puts > 0 ? pain : null, iv: rd(iv, 1), lo: sd && sig(e.f * Math.exp(-sd)), hi: sd && sig(e.f * Math.exp(sd)), pct: sd && rd(sd * 100, 1), k: S.map((s, i) => [s.k, rd(s.c, 1), rd(s.p, 1), rd(s.iv, 1), rd(above[i], 3)]) });
  }
  const face = (x) => ({ end: x.end, k: x.k, call: x.call, oi: rd(x.oi, 0), vol: rd(x.vol, 1), usd: whole(x.usd), iv: rd(x.iv, 0) });
  return { spot, ends, open: [...top].sort((a, b) => b.oi - a.oi).slice(0, 12).map(face), busy: [...top].filter((x) => x.usd > 0).sort((a, b) => b.usd - a.usd).slice(0, 12).map(face) };
}
async function options() {
  const D = "https://www.deribit.com/api/v2/public";
  const out = {};
  for (const c of ["BTC", "ETH"]) {
    const [book, fut, dv] = await Promise.all([json(`${D}/get_book_summary_by_currency?currency=${c}&kind=option`, {}, 20000), calm(json(`${D}/get_book_summary_by_currency?currency=${c}&kind=future`)), calm(json(`${D}/get_volatility_index_data?currency=${c}&start_timestamp=${Date.now() - 900 * DAY}&end_timestamp=${Date.now()}&resolution=1D`))]);
    if (!book?.result?.length) throw new Error("no options");
    const b = optionBook(book.result);
    const dated = (fut?.result || [])
      .map((f) => {
        const m = /-(\d{1,2})([A-Z]{3})(\d{2})$/.exec(f.instrument_name);
        const end = m ? Date.UTC(2000 + Number(m[3]), MONTHS[m[2]], Number(m[1]), 8) : null;
        const days = end ? (end - Date.now()) / DAY : null;
        return end && days > 5 && b.spot > 0 && f.mark_price > 0 && f.open_interest > 0 ? { end, p: f.mark_price, oi: whole(f.open_interest), pct: rd(pc(f.mark_price, b.spot)), year: rd((pc(f.mark_price, b.spot) / days) * 365, 1) } : null;
      })
      .filter(Boolean)
      .sort((x, y) => x.end - y.end);
    // a try without an answer keeps the line read before
    if (dv?.result?.data?.length) K.dvol = { ...K.dvol, [c]: dv.result.data.map((x) => [dayOf(x[0]), x[4]]) };
    out[c] = { ...b, dated, dvol: K.dvol?.[c] || [] };
  }
  return out;
}

/* ---------- money on the chains ---------- */
const CH = { BSC: "BNB Chain", "Hyperliquid L1": "Hyperliquid", "OP Mainnet": "Optimism" };
const thin = (l, fine = 400, step = 7) => l.filter((x, i) => i >= l.length - fine || (l.length - 1 - i) % step === 0); // days lately, weeks before
async function tvl() {
  const [now, past] = await Promise.all([json("https://api.llama.fi/v2/chains"), json("https://api.llama.fi/v2/historicalChainTvl")]);
  if (!Array.isArray(now) || !Array.isArray(past)) throw new Error("an empty list");
  const top = now.filter((c) => c.tvl > 0).sort((a, b) => b.tvl - a.tvl);
  const rows = [];
  for (const c of top.slice(0, 14)) {
    const h = await calm(json(`https://api.llama.fi/v2/historicalChainTvl/${encodeURIComponent(c.name)}`));
    const at = (n) => (h || []).filter((x) => x.date * 1000 <= Date.now() - n * DAY).at(-1)?.tvl;
    rows.push({ name: CH[c.name] || c.name, now: whole(c.tvl), d7: at(7) ? rd(pc(c.tvl, at(7)), 1) : null, d30: at(30) ? rd(pc(c.tvl, at(30)), 1) : null, y1: at(365) ? rd(pc(c.tvl, at(365)), 0) : null });
    await wait(150);
  }
  const days = past.filter((x) => x.tvl > 0).map((x) => [dayOf(x.date * 1000), whole(x.tvl)]).filter((x) => x[0] >= 18262);
  return { total: whole(top.reduce((s, c) => s + c.tvl, 0)), rows, days: thin(days) };
}
const PARENT_NAME = (s) => s.replace("parent#", "").replace(/[-_]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
async function defi() {
  const l = await json("https://api.llama.fi/protocols", {}, 60000);
  if (!Array.isArray(l) || l.length < 500) throw new Error("an empty list");
  const kinds = {};
  const by = new Map();
  for (const p of l) {
    const t = num(p.tvl) || 0;
    if (!(t > 0) || p.category === "CEX" || p.category === "Chain") continue;
    const k = (kinds[p.category] ||= { now: 0, was: 0 });
    const was = num(p.change_7d) != null && p.change_7d > -99 ? t / (1 + p.change_7d / 100) : null;
    if (was) ((k.now += t), (k.was += was));
    const key = p.parentProtocol || p.name;
    const g = by.get(key) || { key, name: p.parentProtocol ? PARENT_NAME(p.parentProtocol) : p.name, kind: p.category, best: 0, now: 0, was: 0, cg: null };
    g.now += t;
    if (was) g.was += was;
    if (t > g.best) ((g.best = t), (g.kind = p.category));
    g.cg ||= p.gecko_id || null;
    by.set(key, g);
  }
  const apps = [...by.values()].sort((a, b) => b.now - a.now).slice(0, 20).map((g) => ({ name: g.name, kind: g.kind, now: whole(g.now), d7: g.was > 0 ? rd(pc(g.now, g.was), 1) : null }));
  const cg = Object.fromEntries([...by.values()].filter((g) => g.cg && g.now > 1e6).map((g) => [g.key, g.cg]));
  return { cg, apps, kinds: Object.entries(kinds).map(([name, k]) => ({ name, now: whole(k.now), d7: k.was > 0 ? rd(pc(k.now, k.was), 1) : null })).sort((a, b) => b.now - a.now).slice(0, 14) };
}
/** Price against yearly fees: apps whose coin this site prices, with the fees of the last 30 days as a year. */
export function feeValue(cg, fees) {
  const value = [];
  for (const f of fees || []) {
    const c = cg?.[f.key] && cexRow(cg[f.key]);
    if (!c || !(c.marketCap > 3e7) || !(f.d30 > 1e5)) continue;
    value.push({ name: f.name, id: c.cgId, sym: c.baseToken.symbol, img: c.info.imageUrl, mcap: whole(c.marketCap), fees: whole((f.d30 / 30) * 365), x: rd(c.marketCap / ((f.d30 / 30) * 365), 1) });
  }
  return value.sort((a, b) => a.x - b.x);
}
const PROJ = (s) => s.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()).replace(/\b(Llp|Hlp|Rwa|Usd)\b/g, (m) => m.toUpperCase());
async function yields() {
  const l = (await json("https://yields.llama.fi/pools", {}, 60000))?.data;
  if (!Array.isArray(l) || l.length < 1000) throw new Error("an empty list");
  const row = (p) => ({ app: PROJ(p.project), chain: CH[p.chain] || p.chain, coin: String(p.symbol).slice(0, 16), apy: rd(p.apy), base: rd(num(p.apyBase)), extra: rd(num(p.apyReward)), avg: rd(num(p.apyMean30d)), tvl: whole(p.tvlUsd), days: p.count || null });
  const dollars = l.filter((p) => p.stablecoin && p.exposure === "single" && p.ilRisk === "no" && p.tvlUsd >= 5e7 && p.apy > 0 && !p.outlier && (p.count || 0) >= 90);
  const stake = (re) => l.filter((p) => re.test(p.symbol) && /staking|lido|jito|marinade|rocket|binance-staked|jupiter-staked|sanctum|coinbase-wrapped/i.test(p.project) && p.exposure === "single" && p.tvlUsd >= 5e7 && p.apy > 0).sort((a, b) => b.tvlUsd - a.tvlUsd);
  return { dollars: dollars.sort((a, b) => b.tvlUsd - a.tvlUsd).slice(0, 40).map(row), eth: stake(/^(W?STETH|RETH|CBETH|WBETH|METH|SWETH|OSETH|ANKRETH|WEETH)$/i).slice(0, 5).map(row), sol: stake(/SOL$/i).slice(0, 6).map(row) };
}
async function dollars() {
  const [past, now] = await Promise.all([json("https://stablecoins.llama.fi/stablecoincharts/all", {}, 30000), json("https://stablecoins.llama.fi/stablecoins?includePrices=true", {}, 30000)]);
  if (!Array.isArray(past) || !Array.isArray(now?.peggedAssets)) throw new Error("an empty list");
  const days = past.map((x) => [dayOf(Number(x.date) * 1000), whole(num(x.totalCirculatingUSD?.peggedUSD))]).filter((x) => x[1] > 1e8 && x[0] >= 17532);
  const pegs = now.peggedAssets.filter((a) => a.pegType === "peggedUSD" && num(a.price) > 0 && sum(a.circulating) >= 5e7).map((a) => ({ sym: a.symbol, name: a.name, p: sig(a.price, 5), now: whole(sum(a.circulating)), off: rd((a.price - 1) * 100) }));
  const other = Object.entries(past.at(-1).totalCirculatingUSD || {}).filter(([k, v]) => k !== "peggedUSD" && k !== "peggedVAR" && v > 1e7).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => ({ cur: k.replace("pegged", "").replace("REAL", "BRL"), usd: whole(v) }));
  return { days: thin(days), pegs: pegs.sort((a, b) => Math.abs(b.off) - Math.abs(a.off)).slice(0, 14), big: pegs.sort((a, b) => b.now - a.now).slice(0, 5), other };
}
async function dexpast() {
  const j = await json("https://api.llama.fi/overview/dexs?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true", {}, 45000);
  const d = (j?.totalDataChart || []).map((x) => [dayOf(x[0] * 1000), whole(x[1])]).filter((x) => x[1] > 1e6);
  if (d.length < 500) throw new Error("no history");
  if (d.at(-1)[0] >= dayOf(Date.now())) d.pop(); // today isn't over
  return { days: d.slice(-1100) };
}
async function perps() {
  const j = await json("https://api.llama.fi/overview/open-interest", {}, 45000);
  const d = (j?.totalDataChart || []).map((x) => [dayOf(x[0] * 1000), whole(x[1])]).filter((x) => x[1] > 1e6);
  if (d.length < 200) throw new Error("no history");
  return { days: d.slice(-800), rows: (j.protocols || []).filter((p) => num(p.total24h) > 2e7 && /deriv|perp/i.test(`${p.category} ${p.name}`)).sort((a, b) => b.total24h - a.total24h).slice(0, 10).map((p) => ({ name: p.displayName || p.name, oi: whole(p.total24h) })) };
}
async function hacks() {
  const l = await json("https://api.llama.fi/hacks", {}, 30000);
  if (!Array.isArray(l) || l.length < 200) throw new Error("an empty list");
  const ok = l.filter((h) => num(h.amount) > 0 && h.date > 0 && h.date * 1000 <= Date.now());
  const years = {};
  for (const h of ok) {
    const y = new Date(h.date * 1000).getUTCFullYear();
    const g = (years[y] ||= { y, usd: 0, n: 0 });
    g.usd += h.amount;
    g.n++;
  }
  const row = (h) => ({ t: h.date * 1000, name: String(h.name).slice(0, 44), usd: whole(h.amount), how: String(h.technique || h.classification || "").slice(0, 60), chain: (h.chain || []).slice(0, 2).join(", "), back: num(h.returnedFunds) > 0 ? whole(h.returnedFunds) : null });
  const yr = ok.filter((h) => h.date * 1000 > Date.now() - 365 * DAY);
  const how = {};
  for (const h of yr) {
    const k = h.classification || "Not known";
    (how[k] ||= { name: k, usd: 0, n: 0 }).usd += h.amount;
    how[k].n++;
  }
  return { years: Object.values(years).filter((y) => y.y >= 2016).map((y) => ({ ...y, usd: whole(y.usd) })), last: ok.sort((a, b) => b.date - a.date).filter((h) => h.amount >= 1e5).slice(0, 10).map(row), big: [...ok].sort((a, b) => b.amount - a.amount).slice(0, 10).map(row), how: Object.values(how).sort((a, b) => b.usd - a.usd).slice(0, 7).map((x) => ({ ...x, usd: whole(x.usd) })), year: { n: yr.length, usd: whole(yr.reduce((s, h) => s + h.amount, 0)), back: whole(yr.reduce((s, h) => s + (num(h.returnedFunds) || 0), 0)) } };
}
async function mood() {
  const j = await json("https://api.alternative.me/fng/?limit=0", {}, 20000);
  const d = (j?.data || []).map((x) => [dayOf(Number(x.timestamp) * 1000), num(x.value)]).filter((x) => x[1] != null).sort((a, b) => a[0] - b[0]);
  if (d.length < 500) throw new Error("no history");
  return { days: d };
}
async function solnet() {
  const [s, e] = await withRpc((c) => Promise.all([c.getRecentPerformanceSamples(30), c.getEpochInfo()]));
  if (!s?.length) throw new Error("no answer");
  const t = s.map((x) => ({ s: x.numNonVoteTransactions ?? x.numNonVoteTransaction ?? null, all: x.numTransactions, slots: x.numSlots, sec: x.samplePeriodSecs })).reverse();
  const own = t.every((x) => x.s != null);
  const slot = t.reduce((a, x) => a + x.sec, 0) / t.reduce((a, x) => a + x.slots, 0); // seconds
  return { own, min: t.map((x) => rd((own ? x.s : x.all) / x.sec, 0)), slotMs: whole(slot * 1000), epoch: e?.epoch ?? null, done: e ? rd((e.slotIndex / e.slotsInEpoch) * 100, 0) : null, left: e ? whole((e.slotsInEpoch - e.slotIndex) * slot) : null, height: e?.blockHeight ?? null };
}

/* ---------- Ethereum's network, block by block over the last 24 hours ---------- */
const ETH_RPC = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];
async function ethCall(method, params) {
  let last = null;
  for (const u of ETH_RPC) {
    const j = await post(u, { jsonrpc: "2.0", id: 1, method, params }, 12000).catch((e) => ((last = e), null));
    if (j?.result != null) return j.result;
    last = j?.error?.message || last;
  }
  throw new Error(`Ethereum servers aren't answering${last ? ` (${String(last).slice(0, 60)})` : ""}`);
}
const hx = (v) => (typeof v === "string" ? parseInt(v, 16) : Number(v));
async function eth() {
  const top = await ethCall("eth_getBlockByNumber", ["latest", false]);
  const latest = hx(top.number);
  // 8 pages of 1,024 blocks ≈ 27 hours; each page's first block gives the real time and gas limit there
  const pages = [];
  let end = latest;
  for (let i = 0; i < 8; i++) {
    const fh = await ethCall("eth_feeHistory", ["0x400", "0x" + end.toString(16), [10, 50, 90]]);
    const from = hx(fh.oldestBlock);
    const at = await ethCall("eth_getBlockByNumber", ["0x" + from.toString(16), false]);
    pages.push({ from, fh, t: hx(at.timestamp) * 1000, limit: hx(at.gasLimit) });
    end = from - 1;
  }
  // block times: each page's own first block and the next page's first block (or the newest block), in between in step
  const anchors = [...pages.map((p) => [p.from, p.t, p.limit]), [latest, hx(top.timestamp) * 1000, hx(top.gasLimit)]].sort((a, b) => a[0] - b[0]);
  const timeOf = (n) => {
    for (let i = 0; i < anchors.length - 1; i++) {
      const [a, ta] = anchors[i];
      const [b, tb] = anchors[i + 1];
      if (n >= a && n <= b) return ta + ((n - a) / Math.max(1, b - a)) * (tb - ta);
    }
    return null;
  };
  const limitOf = (n) => {
    let l = anchors[0][2];
    for (const [a, , lim] of anchors) if (n >= a) l = lim;
    return l;
  };
  const blocks = [];
  for (const p of pages) {
    const f = p.fh;
    const n = f.gasUsedRatio.length; // baseFeePerGas has one more: the next block's
    for (let i = 0; i < n; i++) {
      const num_ = p.from + i;
      const t = timeOf(num_);
      if (t == null) continue;
      blocks.push({
        n: num_,
        t,
        base: hx(f.baseFeePerGas[i]), // wei per gas
        used: f.gasUsedRatio[i],
        tip: f.reward?.[i] ? hx(f.reward[i][1]) : null,
        blob: f.baseFeePerBlobGas ? hx(f.baseFeePerBlobGas[i]) : null,
        blobUsed: f.blobGasUsedRatio ? f.blobGasUsedRatio[i] : null,
        limit: limitOf(num_),
      });
    }
  }
  blocks.sort((a, b) => a.n - b.n);
  const now = Date.now();
  const day = blocks.filter((b) => now - b.t <= 24 * 3600e3);
  if (day.length < 1000) throw new Error("too few blocks read");
  // hour by hour (start of each hour, UTC ms)
  const hours = new Map();
  for (const b of day) {
    const h = Math.floor(b.t / 3600e3) * 3600e3;
    if (!hours.has(h)) hours.set(h, { t: h, n: 0, base: 0, used: 0, tip: [], blob: 0, blobUsed: 0, burn: 0 });
    const x = hours.get(h);
    x.n++;
    x.base += b.base;
    x.used += b.used;
    if (b.tip != null) x.tip.push(b.tip);
    x.blob += b.blob || 0;
    x.blobUsed += b.blobUsed || 0;
    x.burn += (b.base * b.used * b.limit) / 1e18; // ETH: base fee × gas used (burnt by every block since 2021)
  }
  const mid = (l) => {
    const s2 = [...l].sort((a, b) => a - b);
    return s2.length ? s2[s2.length >> 1] : null;
  };
  const gw = (wei) => (wei == null ? null : sig(wei / 1e9, 4));
  const hourly = [...hours.values()]
    .sort((a, b) => a.t - b.t)
    .map((x) => ({ t: x.t, n: x.n, base: gw(x.base / x.n), tip: gw(mid(x.tip)), used: rd((x.used / x.n) * 100, 1), blob: gw(x.blob / x.n), blobUsed: rd((x.blobUsed / x.n) * 100, 1), burn: rd(x.burn, 3) }));
  const last = blocks.slice(-25);
  const ethUsd = num((await binanceJson("/api/v3/ticker/price?symbol=ETHUSDT").catch(() => null))?.price);
  const baseNow = blocks.at(-1).base;
  const tipNow = mid(last.map((b) => b.tip).filter((v) => v != null)) || 0;
  const cost = (gas) => (ethUsd > 0 ? sig(((baseNow + tipNow) * gas * ethUsd) / 1e18, 3) : null);
  const span = (day.at(-1).t - day[0].t) / 1000;
  return {
    block: latest,
    base: gw(baseNow),
    tip: gw(tipNow),
    blob: gw(blocks.at(-1).blob),
    used: rd((last.reduce((a, b) => a + b.used, 0) / last.length) * 100, 1),
    blobUsed: rd((last.reduce((a, b) => a + (b.blobUsed || 0), 0) / last.length) * 100, 1),
    limit: hx(top.gasLimit),
    every: rd(span / Math.max(1, day.length - 1), 2), // seconds between blocks, last 24 hours
    blocks24: day.length,
    burn24: rd(day.reduce((a, b) => a + (b.base * b.used * b.limit) / 1e18, 0), 2),
    ethUsd: ethUsd || null,
    costs: { send: cost(21000), token: cost(65000), swap: cost(180000) },
    hourly,
  };
}

// kind -> [reader, read again after (ms), how long an old answer may still be shown (ms), how much slower when nobody has
// asked for it lately (0 = not at all)]
const H = 3600000;
export const MORE = {
  chain: [chain, 5 * 60000, 12 * H, 6],
  holders: [holders, 12 * H, 7 * 24 * H, 2],
  fx: [fx, 6 * H, 7 * 24 * H, 2],
  events: [events, 3 * H, 7 * 24 * H, 2],
  markets: [markets, 3 * 60000, 12 * H, 40],
  gold: [gold, 6 * H, 7 * 24 * H, 2],
  hours: [hours, 12 * H, 7 * 24 * H, 2],
  funding: [funding, 2 * 60000, 3 * H, 0],
  fundpast: [fundpast, 6 * H, 48 * H, 2],
  bets: [bets, 20 * 60000, 24 * H, 0],
  liq: [liq, 90000, H, 0],
  venues: [venues, H, 48 * H, 3],
  options: [options, 5 * 60000, 6 * H, 0],
  tvl: [tvl, 4 * H, 72 * H, 2],
  defi: [defi, 8 * H, 96 * H, 2],
  yields: [yields, 8 * H, 96 * H, 2],
  dollars: [dollars, 4 * H, 72 * H, 2],
  dexpast: [dexpast, 8 * H, 96 * H, 2],
  perps: [perps, 8 * H, 96 * H, 2],
  hacks: [hacks, 12 * H, 7 * 24 * H, 2],
  mood: [mood, 6 * H, 7 * 24 * H, 2],
  solnet: [solnet, 60000, 30 * 60000, 0],
  eth: [eth, 5 * 60000, 3 * H, 0],
};
