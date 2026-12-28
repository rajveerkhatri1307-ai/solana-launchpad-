// Exchange coins robot: every coin traded on Binance, CoinDCX, WazirX, OKX, Bybit, Coinbase, KuCoin, Gate, Bitget or
// MEXC, with its real figures.
//   - Who a coin is, its supply, market cap, all-time high and 24h line: CoinGecko's list, 250 coins per page, one page
//     at a time (PAGES pages in turn; the top page most often).
//   - Where it trades and its price right now: the exchanges' own public price lists (exchanges.js), once a minute. A
//     pair is tied to a coin only when the ticker AND the price agree (several coins share a ticker), or, on the two
//     exchanges whose lists carry no usable price, the ticker and the coin's full name.
//   - Listed: the 250 biggest, and any coin at least one of those exchanges trades that really trades (MIN_VOL a day;
//     more for coins only Gate or MEXC list). A coin nobody trades can't be sold, so it isn't shown.
//   - 1h change: from this robot's own minute-by-minute record of the exchange price once it is an hour long, before
//     that CoinGecko's. 24h change: the exchange's own. A figure nobody gives stays empty ("—").
// Browsers get it in pieces (/api/cex-coins), live prices of the rows on screen from /api/cex-live, charts, order book
// and trades of a coin from its busiest pair (cexCandles, cexMarket).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EXCHANGES, EX_IDS } from "./exchanges";
import { heard } from "./worldInbox";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { noteLogos } from "./logoBot";
import { warmCoinAges, ageOf } from "./coinAges";

const PAGES = 14; // 3,500 coins by market cap
const TOP = 250;
const TICK_MS = 5000;
const MIN_VOL = 10000;
const MIN_VOL_SMALL = 50000; // coins only Gate or MEXC list
const FILE = path.join(os.tmpdir(), "createcrypto-exchange-coins-v1.json");
const INDEX_FILE = path.join(os.tmpdir(), "createcrypto-cg-index-v1.json");
const USD = new Set(["USDT", "USDC", "USD"]);
const SMALL = new Set(["gate", "mexc"]);
// India's exchanges: every coin they list is shown, down to MIN_VOL_INDIA a day (the owner's rule: every CoinDCX coin on the site)
const INDIAN = new Set(["coindcx", "wazirx"]);
const MIN_VOL_INDIA = 100;

const S = (globalThis.__prCex ||= {
  on: false,
  cg: new Map(), // coin id -> CoinGecko's figures
  bySym: new Map(),
  pageAt: {},
  nextPage: 2,
  ex: {}, // exchange -> { at, ok, err, pairs, coins, inr }
  pairs: new Map(), // coin id -> { exchange: { pair, vol, mult, price, pct, at } }
  hist: new Map(), // coin id -> { p: Float64Array(64), m: Uint32Array(64) }
  rows: [],
  byId: new Map(),
  builtAt: 0,
  live: {}, // exchange -> { at, map, job }
  asked: 0,
  savedAt: 0,
});

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const r2 = (v) => (v == null ? null : Number(Number(v).toFixed(2)));
const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* ---------- CoinGecko's pages: who each coin is ---------- */
function indexSyms() {
  const m = new Map();
  for (const c of S.cg.values()) {
    const a = m.get(c.sym);
    if (a) a.push(c);
    else m.set(c.sym, [c]);
  }
  for (const a of m.values()) a.sort((x, y) => (y.mcap || 0) - (x.mcap || 0));
  S.bySym = m;
}
// one coin of CoinGecko's market list (a page, or the extra read below)
function takeCg(c, page, now) {
    if (!c?.id || !(Number(c.current_price) > 0)) return;
    // CoinGecko keeps coins whose last trade was days ago: their price isn't a price any more
    const seen = Date.parse(c.last_updated || "") || now;
    if (now - seen > 6 * 3600000) {
      S.cg.delete(c.id);
      return;
    }
    const line = c.sparkline_in_7d?.price;
    S.cg.set(c.id, {
      id: c.id,
      sym: String(c.symbol || "").toUpperCase().slice(0, 14),
      name: String(c.name || c.symbol || "").slice(0, 28),
      image: c.image || "",
      price: Number(c.current_price),
      h1: num(c.price_change_percentage_1h_in_currency),
      h24: num(c.price_change_percentage_24h_in_currency),
      vol: num(c.total_volume),
      mcap: num(c.market_cap),
      rank: num(c.market_cap_rank),
      supply: num(c.circulating_supply),
      max: num(c.max_supply) ?? num(c.total_supply),
      fdv: num(c.fully_diluted_valuation),
      ath: num(c.ath_change_percentage),
      athUsd: num(c.ath),
      athAt: Date.parse(c.ath_date || "") || null,
      high: num(c.high_24h),
      low: num(c.low_24h),
      line: Array.isArray(line) && line.length > 24 ? line.slice(-25).map((v) => Number(Number(v).toPrecision(6))) : S.cg.get(c.id)?.line || null,
      at: now,
      page,
    });
}
async function readPage(page, prio = "back") {
  const r = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}&sparkline=true&price_change_percentage=1h,24h`, {
    headers: { Accept: "application/json", "x-pr-prio": prio },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) return false;
  const list = await r.json();
  if (!Array.isArray(list) || !list.length) return false;
  const now = Date.now();
  // a coin that left this page is on another one now; one gone from every page goes stale and is dropped (prune)
  for (const c of list) takeCg(c, page, now);
  S.pageAt[page] = now;
  if (page === 1) {
    // someone has a new coin in the top 250: the ones that left it are read with their own page
    const top = new Set(list.map((c) => c.id));
    for (const c of S.cg.values()) if (c.page === 1 && !top.has(c.id)) c.page = 2;
  }
  indexSyms();
  return true;
}

/* ---------- the exchanges' price lists: where it trades, at what price ---------- */
// "1000SATS" on an exchange is 1,000 SATS: the same coin, its price a thousand times higher
// an exchange's own name for a coin CoinGecko lists under another ticker (Binance and CoinDCX: BEAMX is Beam, BTTC is
// BitTorrent); the price must still agree, so a wrong alias ties nothing
const ALIAS = { BEAMX: "BEAM", BTTC: "BTT", RONIN: "RON", DOGELONMARS: "ELON", WENSOL: "WEN", AIGENSYN: "AI", LUNC: "LUNC", NEIROETH: "NEIRO" };
const forms = (s) => {
  const out = [[s, 1]];
  if (ALIAS[s] && ALIAS[s] !== s) out.push([ALIAS[s], 1]);
  const k = /^1000(?=[A-Z])(.+)$/.exec(s);
  if (k) out.push([k[1], 1000]);
  const m = /^(?:1M|1000000)(?=[A-Z])(.+)$/.exec(s);
  if (m) out.push([m[1], 1e6]);
  return out;
};
const LEVERAGED = /(\d[LS]|UP|DOWN|BULL|BEAR)$/;

function whichCoin(ex, r, usd, now) {
  const wasId = S.ex[ex]?.ids?.get(r.pair);
  for (const [sym, mult] of forms(r.sym)) {
    const list = S.bySym.get(sym);
    if (!list) continue;
    if (usd > 0) {
      const p = usd / mult;
      // the pair already tied to a coin stays with it while its price is anywhere near (CoinGecko's copy of a small
      // coin's price can be some minutes old)
      const was = wasId && list.find((c) => c.id === wasId);
      if (was && Math.abs(p / was.price - 1) < 0.25) return [was, mult];
      const hit = list.find((c) => Math.abs(p / c.price - 1) < Math.min(0.12, 0.035 + ((now - c.at) / 60000) * 0.006));
      if (hit) return [hit, mult];
    } else if (r.name) {
      const nm = plain(r.name);
      const hit = nm && list.find((c) => plain(c.name) === nm || (nm.length > 3 && (plain(c.name).startsWith(nm) || nm.startsWith(plain(c.name)))));
      if (hit) return [hit, mult];
    }
  }
  return null;
}

const reading = new Map();
/** One reading of an exchange's list at a time, shared by everyone who asks for it. */
function readOnce(ex) {
  if (!reading.has(ex)) reading.set(ex, readExchange(ex).finally(() => reading.delete(ex)));
  return reading.get(ex);
}
async function readExchange(ex) {
  const st = (S.ex[ex] ||= { at: 0, ok: 0, err: null, pairs: 0, coins: 0, ids: new Map() });
  st.at = Date.now();
  let list;
  try {
    list = await EXCHANGES[ex].tickers();
  } catch (e) {
    st.err = String(e?.message || e).slice(0, 100);
    st.fails = (st.fails || 0) + 1;
    return false;
  }
  st.fails = 0;
  if (!Array.isArray(list) || !list.length) {
    st.err = "an empty list";
    return false;
  }
  const now = Date.now();
  // rupee pairs: this exchange's own USDT price in rupees turns them into dollars
  const inr = list.find((r) => r.sym === "USDT" && r.quote === "INR")?.price || 0;
  st.inr = inr || null;
  const best = new Map(); // coin id -> its busiest pair here
  const ids = new Map();
  const rupee = new Map(); // coin id -> its rupee price here and what that market traded, in dollars
  let unknown = 0;
  for (const r of list) {
    // leveraged tokens (BTC3L, ETHUP…), but not a real coin whose name happens to end that way (SYRUP)
    if (LEVERAGED.test(r.sym) && r.sym.length > 4 && !S.bySym.has(r.sym) && !ALIAS[r.sym]) continue;
    const isUsd = USD.has(r.quote);
    if (!isUsd && !(r.quote === "INR" && (inr > 0 || r.name))) continue;
    const usd = r.price > 0 ? (isUsd ? r.price : inr > 0 ? r.price / inr : 0) : 0;
    const w = whichCoin(ex, r, usd, now);
    if (!w) {
      if (isUsd) {
        unknown++;
        // a real market for a coin none of CoinGecko's pages hold (no market cap there, or past page 14): looked up by ticker
        if (usd > 0 && (r.vol >= MIN_VOL || (INDIAN.has(ex) && r.vol > 0))) noteUnmatched(r.sym, usd, r.vol * (SMALL.has(ex) || ex === "bitget" ? 0.05 : 1), now, r.name);
      }
      continue;
    }
    const [c, mult] = w;
    ids.set(r.pair, c.id);
    if (r.quote === "INR" && r.price > 0) rupee.set(c.id, { price: r.price / mult, vol: inr > 0 ? r.vol / inr : 0 });
    const cur = best.get(c.id);
    const score = (r.quote === "USDT" ? 3 : isUsd ? 2 : 0) + (r.vol > 0 ? Math.min(1, r.vol / 1e12) : 0);
    if (!cur || score > cur.score) best.set(c.id, { pair: r.pair, vol: isUsd ? r.vol : inr > 0 ? r.vol / inr : 0, mult, price: isUsd && usd > 0 ? usd / mult : 0, pct: isUsd ? r.pct : null, at: now, score });
  }
  // coins this exchange no longer lists lose it
  for (const [id, p] of S.pairs) if (p[ex] && !best.has(id)) delete p[ex];
  for (const [id, b] of best) {
    const p = S.pairs.get(id) || {};
    const own = rupee.get(id);
    // both of its markets count: the dollar one and the rupee one
    p[ex] = { pair: b.pair, vol: b.vol + (own && b.price > 0 ? own.vol : 0), mult: b.mult, price: b.price, pct: b.pct, at: b.at, inr: own?.price || undefined };
    S.pairs.set(id, p);
  }
  hearNewPairs(ex, list, ids, now);
  Object.assign(st, { ok: now, err: null, pairs: list.length, coins: best.size, unknown, ids });
  // the same list serves live prices for the next seconds
  if (!EXCHANGES[ex].listOnly) S.live[ex] = { ...(S.live[ex] || {}), at: now, map: new Map(list.map((r) => [r.pair, r])) };
  return true;
}

// Listings: a pair an exchange has never shown before (its list followed for at least 12 hours) is a coin that
// exchange has just started trading: told to the world callout robot. The pairs seen are kept in a file, so a
// deploy never makes an old pair look new; more than 12 "new" ones at once is a list that came back changed.
const PAIRS_FILE = path.join(os.tmpdir(), "createcrypto-exchange-pairs-v1.json");
const LISTED_FILE = path.join(os.tmpdir(), "createcrypto-new-listings-v1.json");
const LISTED_DAYS = 45;
// The listings heard so far: { id, ex, pair, t, usd: the coin's price at that moment }
function newListings() {
  if (!S.listed) {
    S.listed = [];
    try {
      const j = JSON.parse(fs.readFileSync(LISTED_FILE, "utf8"));
      if (Array.isArray(j)) S.listed = j;
    } catch {}
  }
  return S.listed;
}
function noteListing(ex, r, id, now) {
  const l = newListings();
  if (l.some((x) => x.id === id && x.ex === ex)) return;
  l.unshift({ id, ex, pair: r.pair, t: now, usd: S.pairs.get(id)?.[ex]?.price || pairOf(id)?.price || S.cg.get(id)?.price || null });
  S.listed = l.filter((x) => now - x.t < LISTED_DAYS * 86400000).slice(0, 600);
  fs.promises.writeFile(LISTED_FILE, JSON.stringify(S.listed)).catch(() => {});
}
function hearNewPairs(ex, list, ids, now) {
  if (!S.seenPairs) {
    S.seenPairs = {};
    try {
      const j = JSON.parse(fs.readFileSync(PAIRS_FILE, "utf8"));
      for (const [k, v] of Object.entries(j || {})) if (Array.isArray(v?.p)) S.seenPairs[k] = { since: v.since, p: new Set(v.p) };
    } catch {}
  }
  const first = !S.seenPairs[ex];
  const seen = (S.seenPairs[ex] ||= { since: now, p: new Set() });
  const fresh = list.filter((r) => (USD.has(r.quote) || r.quote === "INR") && !seen.p.has(r.pair));
  if (!fresh.length) return;
  if (!first && now - seen.since > 12 * 3600000 && fresh.length <= 12) {
    // a second pair of a coin it already trades (BTC/USDC next to BTC/USDT) isn't a listing
    const had = new Set([...ids].filter(([pair]) => seen.p.has(pair)).map(([, id]) => id));
    for (const r of fresh) {
      const id = ids.get(r.pair);
      if (!id || had.has(id)) continue;
      had.add(id);
      heard("list", "", id, { on: ex, t: now });
      noteListing(ex, r, id, now);
    }
  }
  for (const r of fresh) seen.p.add(r.pair);
  clearTimeout(S.pairsT);
  S.pairsT = setTimeout(() => fs.promises.writeFile(PAIRS_FILE, JSON.stringify(Object.fromEntries(Object.entries(S.seenPairs).map(([k, v]) => [k, { since: v.since, p: [...v.p] }])))).catch(() => {}), 20000);
  S.pairsT.unref?.();
}

// The pair a coin is priced and charted from: Binance when it trades there (visitors' browsers follow it live),
// else the busiest of the others that gives a price
export function pairOf(id) {
  const p = S.pairs.get(id);
  if (!p) return null;
  if (p.binance?.price > 0 && p.binance.vol >= 20000) return { ex: "binance", ...p.binance };
  let best = null;
  for (const ex of EX_IDS) {
    const x = p[ex];
    if (!x || EXCHANGES[ex].listOnly || !(x.price > 0)) continue;
    if (!best || x.vol > best.vol) best = { ex, ...x };
  }
  return best;
}

/* ---------- our own record of prices, one a minute: the true 1h change ---------- */
function record(id, price) {
  const m = Math.floor(Date.now() / 60000);
  let h = S.hist.get(id);
  if (!h) S.hist.set(id, (h = { p: new Float64Array(64), m: new Uint32Array(64) }));
  h.p[m % 64] = price;
  h.m[m % 64] = m;
}
function hourAgo(id) {
  const h = S.hist.get(id);
  if (!h) return 0;
  const m = Math.floor(Date.now() / 60000);
  for (const back of [60, 61, 59]) if (h.m[(m - back) % 64] === m - back) return h.p[(m - back) % 64];
  return 0;
}

/* ---------- the list ---------- */
// Visitors' browsers follow Binance's own stream by ticker; a pair with another name ("1000SATSUSDT") or another
// dollar is priced through /api/cex-live like the other exchanges
const streamed = (sym, p) => p.ex === "binance" && p.mult === 1 && p.pair === `${sym}USDT`;
function rowOf(c, now) {
  const p = pairOf(c.id);
  const fresh = p && now - p.at < 5 * 60000;
  const price = fresh ? p.price : c.price;
  const before = hourAgo(c.id);
  // CoinGecko's own 1h reference price, moved to the live price (only while its page is recent)
  const h1 = before > 0 && fresh ? (price / before - 1) * 100 : c.h1 != null && now - c.at < 20 * 60000 ? (price / (c.price / (1 + c.h1 / 100)) - 1) * 100 : null;
  const on = Object.keys(S.pairs.get(c.id) || {});
  const born = ageOf(c.id);
  return {
    cgId: c.id,
    pairAddress: `${c.sym}USDT`,
    baseToken: { address: c.id, name: c.name, symbol: c.sym.slice(0, 12) },
    info: { imageUrl: c.image },
    priceUsd: price,
    sparkline: c.line ? [...c.line.slice(0, -1), price] : null,
    priceChange: { m5: null, h1: r2(h1), h6: null, h24: r2(fresh && p.pct != null ? p.pct : c.h24) },
    volume: { h24: c.vol || 0 },
    liquidity: { usd: null },
    // market cap = price x the coins in circulation; CoinGecko's own figure when it doesn't count them
    // (none from CoinGecko: shown as "—", never worked out from a supply it doesn't vouch for)
    marketCap: c.supply > 0 && c.mcap > 0 ? price * c.supply : c.mcap > 0 ? c.mcap : null,
    cex: { supply: c.supply, athPct: c.athUsd > 0 ? r2(Math.min(0, (price / c.athUsd - 1) * 100)) : c.ath, ...(c.athUsd > 0 ? { ath: Math.max(c.athUsd, price) } : {}), on, live: fresh ? (streamed(c.sym, p) ? "binance" : p.ex === "binance" ? "bn" : p.ex) : "" },
    ...(born ? { createdAt: born.t, ...(born.first ? { firstTrade: true } : {}) } : {}),
    ...(c.page > 1 ? { cexMore: true } : {}),
  };
}
const REAL = (on) => on.some((x) => !SMALL.has(x));
function build() {
  const now = Date.now();
  const rows = [];
  for (const c of S.cg.values()) {
    // funds and share certificates with their long names (no exchange lets visitors trade them), and the site tells
    // an exchange coin from a contract address by its shorter id
    if (c.id.length >= 32) continue;
    const top = c.page === 1;
    if (top && !((c.vol || 0) >= MIN_VOL)) continue; // nobody trades it: it couldn't be sold
    // a page not read for 40 min: only coins an exchange still prices are kept from it
    const p = S.pairs.get(c.id);
    const on = p ? Object.keys(p) : [];
    if (!top) {
      if (!on.length) continue;
      if (!((c.vol || 0) >= (on.some((x) => INDIAN.has(x)) ? MIN_VOL_INDIA : REAL(on) ? MIN_VOL : MIN_VOL_SMALL))) continue;
      // CoinGecko counts no market cap for some traded coins (FTT, ACH): only a coin a main exchange trades is listed without one
      if (!(c.mcap > 0) && !REAL(on)) continue;
      if (now - c.at > 45 * 60000 && !(pairOf(c.id)?.at > now - 5 * 60000)) continue;
    }
    rows.push(rowOf(c, now));
  }
  rows.sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0));
  S.rows = rows;
  S.byId = new Map(rows.map((r) => [r.cgId, r]));
  S.builtAt = now;
  S.json = new Map(); // answers already packed for this build
  noteLogos(rows.slice(0, 1500), 1500);
  // launch dates not known yet are looked up in the background, the biggest coins first
  const unknown = rows.filter((r) => !r.createdAt);
  if (unknown.length) warmCoinAges(unknown.map((r) => ({ id: r.cgId, symbol: r.baseToken.symbol, name: r.baseToken.name })));
}

/* ---------- for the routes ---------- */
const sorts = {
  mcap: (a, b) => b.marketCap - a.marketCap,
  gain: (a, b) => (b.priceChange.h24 ?? -1e9) - (a.priceChange.h24 ?? -1e9),
  loss: (a, b) => (a.priceChange.h24 ?? 1e9) - (b.priceChange.h24 ?? 1e9),
  move: (a, b) => Math.abs(b.priceChange.h1 ?? 0) - Math.abs(a.priceChange.h1 ?? 0),
  vol: (a, b) => b.volume.h24 - a.volume.h24,
};
/** Rows `from`..`from + n` of the whole list, or of one exchange's coins, in one of the orders above. */
export function cexList({ from = 0, n = 250, ex = "", sort = "mcap" } = {}) {
  S.asked = Date.now();
  let list = ex && EXCHANGES[ex] ? S.rows.filter((r) => r.cex.on.includes(ex)) : S.rows;
  if (sort !== "mcap" && sorts[sort]) list = [...list].sort(sorts[sort]);
  return { coins: list.slice(from, from + n), more: list.length > from + n, ts: S.builtAt };
}
/** The day's strongest and the hour's fastest exchange coins outside the top 250 (for Trending and Movers). */
export function cexMovers(n = 60) {
  const pool = S.rows.filter((r) => r.cexMore && r.volume.h24 >= 300000 && r.cex.live);
  const out = new Map();
  for (const s of ["gain", "move"]) for (const r of [...pool].sort(sorts[s]).slice(0, n)) out.set(r.cgId, r);
  return [...out.values()];
}
export const cexRow = (id) => S.byId.get(String(id || "").toLowerCase()) || null;
export const cexTop = () => ({ coins: S.rows.filter((r) => !r.cexMore), ts: S.pageAt[1] || 0 });
export const cexAll = () => S.rows;
/** CoinGecko's own facts of a coin that its row doesn't carry: the day of its all-time high, today's range, supply. */
export function cexFacts(id) {
  const c = S.cg.get(id);
  return c ? { athAt: c.athAt || null, athUsd: c.athUsd || null, high: c.high, low: c.low, rank: c.rank, supply: c.supply, max: c.max } : null;
}
export function cexSearch(q, n = 40) {
  const k = String(q || "").trim().toLowerCase().replace(/^\$/, "");
  if (!k) return [];
  const score = (r) => {
    const s = r.baseToken.symbol.toLowerCase();
    const nm = r.baseToken.name.toLowerCase();
    return s === k || nm === k || r.cgId === k ? 3 : s.startsWith(k) || nm.startsWith(k) ? 2 : k.length > 2 && (nm.includes(k) || s.includes(k)) ? 1 : 0;
  };
  return S.rows
    .map((r) => [score(r), r])
    .filter((x) => x[0])
    .sort((a, b) => b[0] - a[0] || b[1].marketCap - a[1].marketCap)
    .slice(0, n)
    .map((x) => x[1]);
}
/** Which exchanges answered, for the exchange picker (never how many coins). */
export const cexExchanges = () => EX_IDS.filter((ex) => S.ex[ex]?.ok && S.ex[ex].coins > 0).map((ex) => ({ id: ex, name: EXCHANGES[ex].name }));

// Live prices of the coins on someone's screen: the exchange's own list, at most every 2.5 s (slower when the server
// is busy), one call for everybody
const LIVE_MS = 2500;
function freshList(ex) {
  const l = (S.live[ex] ||= { at: 0, map: new Map(), job: null });
  const every = LIVE_MS * (1 + 2 * easeLevel());
  if (Date.now() - l.at < every || Date.now() < (l.pauseUntil || 0)) return null;
  l.job ||= EXCHANGES[ex]
    .tickers()
    .then((list) => {
      if (list?.length) Object.assign(l, { at: Date.now(), map: new Map(list.map((r) => [r.pair, r])), misses: 0 });
    })
    .catch(() => {
      l.misses = (l.misses || 0) + 1;
      l.pauseUntil = Date.now() + Math.min(60000, 4000 * l.misses);
    })
    .finally(() => (l.job = null));
  return l.job;
}
const BN = (globalThis.__prCexBn ||= new Map()); // Binance pair -> its last answer
async function someBinance(pairs) {
  const now = Date.now();
  const ask = pairs.filter((p) => now - (BN.get(p)?.at || 0) > LIVE_MS).slice(0, 40);
  if (!ask.length) return;
  for (const r of await EXCHANGES.binance.some(ask).catch(() => [])) BN.set(r.pair, { ...r, at: Date.now() });
}
/** `binance`: the caller can't hear Binance's own stream, so its coins are priced here too. */
export async function cexLive(ids, { binance = false } = {}) {
  S.asked = Date.now();
  const want = ids.map((id) => [id, pairOf(id)]).filter((x) => x[1]);
  const mine = ([id, p]) => p.ex === "binance" && (binance || !streamed(S.cg.get(id)?.sym, p));
  const onBinance = want.filter(mine);
  const jobs = [...new Set(want.map((x) => x[1].ex))].filter((ex) => ex !== "binance").map(freshList).filter(Boolean);
  if (onBinance.length) jobs.push(someBinance(onBinance.map((x) => x[1].pair)));
  if (jobs.length) await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 1800))]);
  const out = {};
  for (const [id, p] of want) {
    if (p.ex === "binance") {
      const t = BN.get(p.pair);
      out[id] = mine([id, p]) && t && Date.now() - t.at < 30000 ? { p: t.price / p.mult, c: r2(t.pct), ex: "binance", at: t.at } : { ex: "binance" };
      continue;
    }
    const l = S.live[p.ex];
    const t = l?.map.get(p.pair);
    if (!t || !(t.price > 0) || Date.now() - l.at > 60000) continue;
    out[id] = { p: t.price / p.mult, c: r2(t.pct), ex: p.ex, at: l.at };
  }
  return out;
}

/** Real candles of the coin's own pair (null when no exchange here trades it), oldest first. */
export async function cexCandles(id, tf, end = 0) {
  const p = pairOf(id);
  if (!p) return null;
  const order = [p.ex, ...EX_IDS.filter((ex) => ex !== p.ex && !EXCHANGES[ex].listOnly && S.pairs.get(id)?.[ex]?.price > 0)].slice(0, 3);
  for (const ex of order) {
    const q = S.pairs.get(id)[ex];
    try {
      const rows = (await EXCHANGES[ex].candles(q.pair, tf, end)).filter((c) => c.time > 0 && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0);
      if (rows.length < 2) continue;
      // the same coin at the same price, or it isn't this coin's chart
      const ref = p.price;
      if (!end && Math.abs(rows[rows.length - 1].close / q.mult / ref - 1) > 0.1) continue;
      return { ex, name: EXCHANGES[ex].name, pair: q.pair, candles: q.mult === 1 ? rows : rows.map((c) => ({ ...c, open: c.open / q.mult, high: c.high / q.mult, low: c.low / q.mult, close: c.close / q.mult })) };
    } catch {}
  }
  return null;
}

// Order book and latest trades of the coin's busiest pair, shared by everyone looking at it (1 s)
const MARKET = (globalThis.__prCexMarket ||= new Map());
export async function cexMarket(id) {
  const p = pairOf(id);
  if (!p) return null;
  const hit = MARKET.get(id);
  if (hit && Date.now() - hit.at < 1000) return hit.data;
  if (hit?.job) return hit.job;
  const job = (async () => {
    const [book, trades] = await Promise.all([EXCHANGES[p.ex].book(p.pair).catch(() => null), EXCHANGES[p.ex].trades(p.pair).catch(() => null)]);
    const k = p.mult;
    const data = {
      ex: p.ex,
      name: EXCHANGES[p.ex].name,
      pair: p.pair,
      book: book && { bids: book.bids.map(([a, b]) => [a / k, b * k]), asks: book.asks.map(([a, b]) => [a / k, b * k]) },
      trades: trades && trades.filter((t) => t.price > 0).map((t) => ({ ...t, price: t.price / k, size: t.size * k })),
      ts: Date.now(),
    };
    MARKET.set(id, { at: Date.now(), data, job: null });
    if (MARKET.size > 200) MARKET.delete(MARKET.keys().next().value);
    return data;
  })().catch(() => hit?.data || null);
  MARKET.set(id, { ...(hit || { at: 0, data: null }), job });
  return job;
}

/** The coin on every exchange that lists it (its price, 24h change and volume there, the rupee price on Indian ones),
 *  busiest first, with CoinGecko's figures about the coin itself. */
export async function cexVenues(id) {
  const c = S.cg.get(id);
  if (!c) return null;
  const now = Date.now();
  // someone is looking at this coin: lists over a minute old are read again first
  const old = Object.keys(S.pairs.get(id) || {}).filter((ex) => now - (S.ex[ex]?.ok || 0) > 60000 && !S.ex[ex]?.fails);
  if (old.length) await Promise.race([Promise.all(old.map(readOnce)), new Promise((r) => setTimeout(r, 2000))]);
  const p = S.pairs.get(id) || {};
  const venues = EX_IDS.filter((ex) => p[ex] && (p[ex].price > 0 || p[ex].inr > 0))
    .map((ex) => ({ ex, name: EXCHANGES[ex].name, pair: p[ex].pair, price: p[ex].price || null, pct: r2(p[ex].pct), vol: p[ex].vol || null, inr: p[ex].inr || null, usdtInr: S.ex[ex]?.inr || null, at: p[ex].at }))
    .sort((a, b) => (b.vol || 0) - (a.vol || 0));
  const main = pairOf(id);
  return {
    venues,
    main: main?.ex || "",
    // the browser follows Binance's own pair live
    stream: main && streamed(c.sym, main) ? main.pair : "",
    about: { rank: c.rank, supply: c.supply, max: c.max ?? null, fdv: c.fdv ?? null, mcap: c.mcap, vol: c.vol, high: c.high, low: c.low, athPct: c.ath, ath: c.athUsd || null, athAt: c.athAt || null },
  };
}

/** What each Indian exchange asks for the coin in rupees, and its dollar price elsewhere: the "India premium". */
export function indiaPrices() {
  const out = [];
  for (const [id, p] of S.pairs) {
    const main = pairOf(id);
    const c = S.cg.get(id);
    if (!main || !c) continue;
    for (const ex of ["coindcx", "wazirx"]) if (p[ex]?.inr > 0) out.push({ id, sym: c.sym, name: c.name, image: c.image, ex, inr: p[ex].inr, usd: main.price, vol: p[ex].vol, mcap: c.mcap });
  }
  return { rows: out, usdtInr: { coindcx: S.ex.coindcx?.inr || null, wazirx: S.ex.wazirx?.inr || null } };
}

/** Coins exchanges started trading lately, with the real move since, and the youngest coins on the exchanges. */
export function cexNew() {
  const now = Date.now();
  const face = (id) => {
    const r = S.byId.get(id);
    return r ? { id, sym: r.baseToken.symbol, name: r.baseToken.name, image: r.info.imageUrl, price: r.priceUsd, h24: r.priceChange.h24, mcap: r.marketCap, vol: r.volume.h24, on: r.cex.on } : null;
  };
  const listed = newListings()
    .filter((x) => now - x.t < LISTED_DAYS * 86400000)
    .map((x) => {
      const f = face(x.id);
      return f && { ...f, ex: EXCHANGES[x.ex]?.name || x.ex, t: x.t, then: x.usd, since: x.usd > 0 && f.price > 0 ? r2((f.price / x.usd - 1) * 100) : null };
    })
    .filter(Boolean);
  const young = S.rows
    .filter((r) => r.createdAt && now - r.createdAt < 120 * 86400000 && r.cex.on.length)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 60)
    .map((r) => ({ ...face(r.cgId), born: r.createdAt, first: Boolean(r.firstTrade) }));
  // how long each exchange's list has been followed: before that, a new pair can't be told from an old one
  const followed = Object.entries(S.seenPairs || {}).map(([ex, v]) => ({ ex: EXCHANGES[ex]?.name || ex, since: v.since }));
  return { listed, young, followed };
}

/* ---------- coins none of CoinGecko's pages hold ---------- */
// CoinGecko gives some traded coins no market cap (FTX Token, Alchemy Pay, BounceBit, Wrapped Bitcoin: rank "none"), so they
// never come up in its pages by market cap, and a page reads only 3,500 coins. An exchange market none of them match, with
// real trading, is looked up by its ticker in CoinGecko's full coin index (read once a day) and those coins are read by id
// (`coins/markets?ids=`, 100 a call, once a minute while CoinGecko has room; markets on the main and Indian exchanges first, Gate,
// MEXC and Bitget's count a 20th); the pair is then tied by ticker and price as usual.
function noteUnmatched(sym, usd, vol, now, name) {
  const m = (S.unmatched ||= new Map());
  const was = m.get(sym);
  // the busiest market sets the order; a name from any exchange that gives one is kept (Binance's list has none)
  if (!was || vol > was.vol || now - was.at > 600000) m.set(sym, { usd, vol, at: now, name: name || was?.name || "" });
  else if (name && !was.name) was.name = name;
}
async function readIndex() {
  const r = await fetch("https://api.coingecko.com/api/v3/coins/list", { headers: { Accept: "application/json", "x-pr-prio": "back" }, cache: "no-store", signal: AbortSignal.timeout(30000) });
  if (!r.ok) return false;
  const list = await r.json();
  if (!Array.isArray(list) || list.length < 1000) return false;
  const bySym = new Map();
  for (const c of list) {
    const sym = String(c?.symbol || "").toUpperCase();
    if (!sym || !c.id || c.id.length >= 32) continue;
    const e = [c.id, plain(c.name)];
    const a = bySym.get(sym);
    if (a) a.push(e);
    else bySym.set(sym, [e]);
  }
  S.index = { at: Date.now(), bySym };
  // kept on disk for the day, so a restart (a deploy) doesn't read 1.4 MB from CoinGecko again
  fs.promises.writeFile(INDEX_FILE, JSON.stringify({ at: S.index.at, bySym: [...bySym] })).catch(() => {});
  return true;
}
function loadIndex() {
  try {
    const d = JSON.parse(fs.readFileSync(INDEX_FILE, "utf8"));
    if (d?.at && Date.now() - d.at < 24 * 3600000 && Array.isArray(d.bySym) && Array.isArray(d.bySym[0]?.[1]?.[0])) S.index = { at: d.at, bySym: new Map(d.bySym) };
  } catch {}
}
async function readExtras() {
  const now = Date.now();
  const tried = (S.extraTried ||= new Map());
  // each ticker's likeliest coin first (the one its exchange's name points to, else the first of a short list), then the
  // next candidates in turn, so one call tries a hundred tickers rather than a dozen look-alikes of one
  const groups = [];
  for (const [sym, u] of [...(S.unmatched || new Map())].sort((a, b) => b[1].vol - a[1].vol)) {
    if (now - u.at > 30 * 60000) {
      S.unmatched.delete(sym);
      continue;
    }
    // a crowded ticker ("BB", "ACH": dozens of coins) is narrowed by the exchange's own name for the coin (CoinDCX, WazirX give one)
    const nm = plain(u.name);
    const ids = [];
    for (const [base] of forms(sym)) {
      const all = S.index?.bySym.get(base) || [];
      const named = nm ? all.filter(([, n]) => n && (n === nm || (nm.length > 3 && (n.startsWith(nm) || nm.startsWith(n))))) : [];
      for (const [id] of named.length ? named : all.slice(0, 12)) if (!S.cg.has(id) && now - (tried.get(id) || 0) >= 3 * 3600000 && !ids.includes(id)) ids.push(id);
    }
    if (ids.length) groups.push(ids);
    if (groups.length >= 400) break;
  }
  // the extra coins already held come first (up to 30), read again before their figures go stale
  const want = [];
  for (const c of S.cg.values()) if (c.page === 99 && now - c.at > 25 * 60000 && want.length < 30) want.push(c.id);
  for (let round = 0; want.length < 100 && round < 12; round++) {
    for (const g of groups) {
      if (g[round] && !want.includes(g[round])) want.push(g[round]);
      if (want.length >= 100) break;
    }
  }
  if (!want.length) return true;
  const ids = want.slice(0, 100);
  const r = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.join(",")}&per_page=100&sparkline=true&price_change_percentage=1h,24h`, {
    headers: { Accept: "application/json", "x-pr-prio": "back" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) return false; // refused (CoinGecko's limit): the same coins are asked for next time
  const list = await r.json();
  if (!Array.isArray(list)) return false;
  // only an answer counts as tried: a coin it left out is asked again in 3 h
  for (const id of ids) tried.set(id, now);
  if (tried.size > 20000) for (const k of [...tried.keys()].slice(0, 5000)) tried.delete(k);
  for (const c of list) {
    // a coin a page holds keeps its page; the others are "extra" (page 99)
    const had = S.cg.get(c?.id);
    takeCg(c, had && had.page !== 99 ? had.page : 99, now);
  }
  S.extraRead = (S.extraRead || 0) + list.length;
  indexSyms();
  return true;
}

/** Why a coin is or isn't listed (for checks like "is every CoinDCX coin here?"). */
export function cexWhy(id) {
  // "$BB": what the robot knows about that ticker (an exchange market none of its coins matched, and the candidates)
  if (id.startsWith("$")) {
    const sym = id.slice(1).toUpperCase();
    const u = S.unmatched?.get(sym);
    const cands = (S.index?.bySym.get(sym) || []).map(([i, n]) => ({ id: i, name: n, held: S.cg.has(i), tried: S.extraTried?.has(i) || false }));
    return { id, unmatched: u || null, candidates: cands.slice(0, 40), coinsWithTicker: (S.bySym.get(sym) || []).map((c) => [c.id, c.price]) };
  }
  const c = S.cg.get(id);
  if (!c) return { id, known: false, why: "not in CoinGecko's pages or the extra reads yet" };
  const on = Object.keys(S.pairs.get(id) || {});
  const listed = S.byId.has(id);
  let why = listed ? "listed" : "";
  if (!listed) {
    if (!on.length) why = "no exchange pair matched it (ticker and price)";
    else if (!((c.vol || 0) >= (on.some((x) => INDIAN.has(x)) ? MIN_VOL_INDIA : REAL(on) ? MIN_VOL : MIN_VOL_SMALL))) why = "too little trading";
    else why = "its figures are stale";
  }
  return { id, known: true, sym: c.sym, page: c.page, price: c.price, vol: c.vol, mcap: c.mcap, on, listed, why };
}

/* ---------- the robot ---------- */
function due() {
  const now = Date.now();
  const ease = easeLevel();
  const seen = now - S.asked < 5 * 60000; // someone is looking at these coins
  const jobs = [];
  // one CoinGecko page at a time
  if (!S.pageJob) {
    const topEvery = seen ? 75000 : 240000;
    let page = 0;
    if (now - (S.pageAt[1] || 0) > topEvery && now - (S.triedTop || 0) > 25000) {
      page = 1;
      S.triedTop = now;
    } else if (ease < 2 && now - (S.triedPage || 0) > (S.cg.size < PAGES * 200 ? 15000 : 42000)) {
      page = S.nextPage;
      S.triedPage = now;
    }
    // CoinGecko allows only a few calls a minute: every second of these turns goes to the coins none of its pages hold
    // (its full index once a day, then those coins by id), so the robot asks no more often than before
    if (page > 1 && S.cg.size > 200 && (S.slot = (S.slot || 0) + 1) % 2 === 0 && (!S.index || now - S.index.at > 24 * 3600000 || S.unmatched?.size)) {
      const job = !S.index || now - S.index.at > 24 * 3600000 ? readIndex() : readExtras();
      S.pageJob = job.catch(() => false).then(() => (S.pageJob = null));
      jobs.push(S.pageJob);
    } else if (page) {
      S.pageJob = readPage(page, page === 1 ? "normal" : "back")
        .catch(() => false)
        .then((ok) => {
          if (page > 1 && ok) S.nextPage = page >= PAGES ? 2 : page + 1;
          S.pageJob = null;
        });
      jobs.push(S.pageJob);
    }
  }
  if (S.cg.size > 200) {
    for (const ex of EX_IDS) {
      const st = S.ex[ex];
      const every = EXCHANGES[ex].listOnly ? 10 * 60000 : (seen ? 60000 : 180000) * (1 + ease);
      // an exchange that doesn't answer from here is asked less and less often (up to half an hour)
      const wait = st?.fails ? Math.min(1800000, 60000 * 2 ** Math.min(5, st.fails)) : every;
      if (now - (st?.at || 0) > wait) {
        jobs.push(readOnce(ex));
        if (jobs.length >= 4) break;
      }
    }
  }
  return jobs;
}
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    const jobs = due();
    if (jobs.length) {
      await Promise.all(jobs);
      for (const id of S.pairs.keys()) {
        const p = pairOf(id);
        if (p && Date.now() - p.at < 90000) record(id, p.price);
      }
      build();
    }
    if (S.cg.size && Date.now() - S.savedAt > 5 * 60000) save();
    beat("cex");
  } catch (e) {
    beat("cex", e);
  } finally {
    busy = false;
  }
}
function prune() {
  const now = Date.now();
  for (const [id, c] of S.cg) if (now - c.at > 3 * 3600000) S.cg.delete(id);
  for (const id of S.pairs.keys()) if (!S.cg.has(id)) S.pairs.delete(id);
  for (const id of S.hist.keys()) if (!S.cg.has(id)) S.hist.delete(id);
}
function save() {
  prune();
  S.savedAt = Date.now();
  const pairs = {};
  for (const [id, p] of S.pairs) pairs[id] = p;
  fs.promises.writeFile(FILE, JSON.stringify({ ts: Date.now(), cg: [...S.cg.values()], pairs, pageAt: S.pageAt })).catch(() => {});
}
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (!Array.isArray(j?.cg) || Date.now() - j.ts > 3 * 3600000) return;
    for (const c of j.cg) S.cg.set(c.id, c);
    for (const [id, p] of Object.entries(j.pairs || {})) S.pairs.set(id, p);
    S.pageAt = j.pageAt || {};
    indexSyms();
    build();
  } catch {}
}
export function startCexCoins() {
  registerRobot({ id: "cex", name: "Exchange coins robot", job: "Every coin on Binance, CoinDCX, WazirX, OKX and other big exchanges, with live prices", everyMs: TICK_MS, restart: () => start(true) });
  start(false);
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  if (S.timer) clearInterval(S.timer);
  if (!S.cg.size) load();
  if (!S.index) loadIndex();
  onMemoryShort("cex", () => {
    for (const l of Object.values(S.live)) l.map = new Map();
    MARKET.clear();
  });
  S.timer = setInterval(tick, TICK_MS);
  S.timer.unref?.();
  setTimeout(tick, 1500).unref?.();
}
export function cexStatus() {
  const now = Date.now();
  return {
    running: S.on,
    coinsKnown: S.cg.size,
    listed: S.rows.length,
    extra: { held: [...S.cg.values()].filter((c) => c.page === 99).length, read: S.extraRead || 0, unmatchedTickers: S.unmatched?.size || 0, indexAt: S.index?.at ? new Date(S.index.at).toISOString() : null },
    builtSecondsAgo: S.builtAt ? Math.round((now - S.builtAt) / 1000) : null,
    pagesMinutesAgo: Object.fromEntries(Object.entries(S.pageAt).map(([p, t]) => [p, Math.round((now - t) / 6000) / 10])),
    exchanges: Object.fromEntries(EX_IDS.map((ex) => [ex, S.ex[ex] ? { secondsAgo: S.ex[ex].ok ? Math.round((now - S.ex[ex].ok) / 1000) : null, pairs: S.ex[ex].pairs, coins: S.ex[ex].coins, notMatched: S.ex[ex].unknown, usdtInr: S.ex[ex].inr || undefined, error: S.ex[ex].err || undefined } : "not asked yet"])),
    pricedFrom: S.rows.reduce((a, r) => ((a[r.cex.live || "coingecko"] = (a[r.cex.live || "coingecko"] || 0) + 1), a), {}),
    coingecko: globalThis.__cgGateStats?.() || null,
  };
}
