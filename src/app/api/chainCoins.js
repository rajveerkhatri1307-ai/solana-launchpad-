// All-chains coin robot (started in instrumentation.js): finds every coin being actively traded on
// any chain GeckoTerminal and DexScreener cover (BNB Chain, Base, Ethereum, Arbitrum, Sui, TON, Tron…
// and Solana), keeps each one's real figures fresh, and serves the ones that pass the safety checks
// (api/chainSafety.js; Solana coins are checked by api/coinSafety.js in the browser's path).
//   Finding coins: GeckoTerminal's trending pools of every network (5m/1h/6h/24h) and its newest pools
//   (through gtGate, priority "back": never in an opened chart's way), each network's own trending and
//   most-traded pools, and DexScreener's latest profiles, boosts and community takeovers (all chains).
//   Each new coin's pools are read once (DexScreener token-pairs): its main pool is the one it trades in
//   (pickPool.js rule) and its first pool's opening is when it started trading (its age).
//   Keeping figures fresh: main pools re-read in batches of 30 (DexScreener pairs), busiest first.
//   Dropped: under $1K liquidity, no trading for a day, not seen in any source for 2 days.
// Nothing is estimated: every figure is the main pool's own (a window longer than the coin's life is
// its change since its first trade only when the main pool is its first pool; else "—").
import { registerRobot, beat, easeLevel } from "./robots";
import fs from "fs";
import os from "os";
import path from "path";
import { chainFromGt, splitGtId, SWEEP_NETS } from "../chains";
import { pickTradingPool } from "../pickPool";
import { isOtherCurve } from "../curveDex";
import { paperCap, fakeReason } from "../coinQuality";
import { gateByAge, finishedCurves, peekCurve } from "./curveState";
import { withCheckedChanges, recentQuote } from "./priceBot";
import { queueChainCoins, chainVerdict, chainChecked } from "./chainSafety";
import { noteLogos } from "./logoBot";
import { heard } from "./worldInbox";
import { heardLinks } from "./socialInbox";
import { noteFeedCoin } from "./feedCoins";

const DS = "https://api.dexscreener.com";
const GT = "https://api.geckoterminal.com/api/v2";
const GT_HEADERS = { Accept: "application/json;version=20230302", "x-pr-prio": "back" };
const MAX_COINS = 8000;
const FILE = path.join(os.tmpdir(), "createcrypto-chain-coins-v1.json");
// the mini charts (notePoint) survive restarts too: every deploy restarts the site, and with hundreds of coins
// each one's pool is read only every 10-15 min (DexScreener's budget), so a fresh line took half an hour
const LINES_FILE = path.join(os.tmpdir(), "createcrypto-chain-lines-v1.json");
const SERVE_FRESH = 30 * 60000; // a row is served while its pool was read in the last 30 min
const MIN_LIQ = 1000;
const DAY = 864e5;

// GeckoTerminal networks swept one by one (their own trending and most-traded pools)
const NETS = SWEEP_NETS;
const GLOBAL_URLS = [
  ...[1, 2, 3].flatMap((p) => ["5m", "1h", "6h", "24h"].map((d) => `networks/trending_pools?include=base_token&page=${p}&duration=${d}`)),
  ...[1, 2, 3, 4, 5].map((p) => `networks/new_pools?include=base_token&page=${p}`),
];
const NET_URLS = NETS.flatMap((n) => [
  `networks/${n}/trending_pools?include=base_token&page=1&duration=24h`,
  `networks/${n}/pools?include=base_token&page=1&sort=h24_volume_usd_desc`,
  `networks/${n}/trending_pools?include=base_token&page=1&duration=1h`,
]);
const DS_FEEDS = ["token-profiles/latest/v1", "token-boosts/latest/v1", "token-boosts/top/v1", "community-takeovers/latest/v1", "ads/latest/v1"];

// Stablecoins and wrapped majors are exchange coins (Big Market Cap), not DEX listings
const NOT_A_LISTING = new Set([
  "USDT", "USDC", "DAI", "USDE", "FDUSD", "TUSD", "USDD", "PYUSD", "USDS", "USD1", "BUSD", "USDB", "USDC.E", "USDT.E", "USDBC", "FRAX", "LUSD", "GHO", "CRVUSD",
  "WETH", "WBNB", "WBTC", "CBBTC", "BTCB", "WSOL", "SOL", "ETH", "BNB", "WAVAX", "WMATIC", "WPOL", "WS", "WHYPE", "WBERA", "WTRX", "WTON", "STETH", "WSTETH", "WEETH", "RETH", "CBETH", "TBTC", "SOLVBTC", "LBTC",
]);

// a stablecoin by its ticker (USDT, USD1, sUSD, crvUSD, EURC…) or by its price (holding $1.00 all day)
const STABLE_SYM = /USD|^EURC$|^EURT$|^U$|^DAI$|^GHO$|^FRAX$/i;
function notAListing(r) {
  const sym = String(r.baseToken?.symbol || "").toUpperCase();
  if (NOT_A_LISTING.has(sym) || STABLE_SYM.test(sym)) return true;
  const p = Number(r.priceUsd);
  const h24 = r.priceChange?.h24;
  return Math.abs(p - 1) < 0.01 && h24 != null && Math.abs(Number(h24)) < 0.5;
}

const g = globalThis;
const S = (g.__prChainCoins = g.__prChainCoins || {
  coins: new Map(), // "chain:addr" -> { chain, addr, pool, born, poolBorn, row, at, resolvedAt, seenAt, src }
  resolveQ: new Map(), // "chain:addr" -> priority time
  gtIdx: 0,
  gtTries: 0,
  lastGt: 0,
  lastFeeds: 0,
  started: false,
  pausedDs: 0,
  served: null, // { all, byChain, chains, ts }
  loaded: false,
  savedAt: 0,
  stats: { gtCalls: 0, gtFailed: 0, dsCalls: 0, dsFailed: 0, found: 0, scouted: 0, resolved: 0, refreshed: 0, dropped: 0 },
});

const isEvm = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || ""));
const norm = (a) => (isEvm(a) ? String(a).toLowerCase() : String(a || ""));
const keyOf = (chain, addr) => `${chain}:${norm(addr)}`;
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const ms = (t) => {
  if (!t) return 0;
  const n = typeof t === "number" ? t : Date.parse(t);
  return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : 0;
};

async function getJson(url, init = {}) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000), ...init });
  if (r.status === 429) {
    if (url.startsWith(DS)) S.pausedDs = Date.now() + 60000;
    throw new Error("429");
  }
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// A coin a source just listed: remembered and queued for its pools to be read
function found(chain, addr, src, hint = null) {
  if (!chain || !addr) return;
  const k = keyOf(chain, addr);
  const now = Date.now();
  const c = S.coins.get(k);
  if (c) {
    c.seenAt = now;
    if (hint?.row && !c.row) c.row = hint.row;
    return;
  }
  S.coins.set(k, { chain, addr: norm(addr), src, seenAt: now, at: 0, resolvedAt: 0, ...(hint || {}) });
  S.resolveQ.set(k, now);
  S.stats.found++;
}

// GeckoTerminal pool (+ its token) -> a first row, until its pools are read on DexScreener.
// The network is the pool's own (Sui/Aptos coin types can hold "_", so the id is cut at the network).
function rowFromGt(pool, tok, knownNet = "") {
  const a = pool?.attributes || {};
  const id = String(pool?.relationships?.base_token?.data?.id || "");
  const net0 = pool?.relationships?.network?.data?.id || knownNet || String(pool?.id || "").split("_")[0];
  const [net, addr] = net0 && id.startsWith(`${net0}_`) ? [net0, id.slice(net0.length + 1)] : splitGtId(id);
  const chain = chainFromGt(net);
  const price = num(a.base_token_price_usd);
  if (!chain || !addr || !(price > 0)) return null;
  const dexId = pool?.relationships?.dex?.data?.id || "";
  const curve = isOtherCurve(dexId) || dexId === "pump-fun";
  const pc = a.price_change_percentage || {};
  const tx = a.transactions || {};
  const t = (w) => (tx[w] ? { buys: Number(tx[w].buys || 0), sells: Number(tx[w].sells || 0) } : undefined);
  const sym = String(tok?.symbol || String(a.name || "").split("/")[0] || "").trim();
  return {
    chain,
    addr,
    row: {
      chainId: chain,
      dexId,
      pairAddress: a.address || "",
      baseToken: { address: norm(addr), name: String(tok?.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
      info: { imageUrl: tok?.image_url && !String(tok.image_url).includes("missing") ? tok.image_url : "" },
      priceUsd: price,
      priceChange: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
      volume: { m5: num(a.volume_usd?.m5), h1: num(a.volume_usd?.h1), h6: num(a.volume_usd?.h6), h24: num(a.volume_usd?.h24) },
      txns: { m5: t("m5"), h1: t("h1"), h6: t("h6"), h24: t("h24") },
      liquidity: { usd: curve ? null : num(a.reserve_in_usd) },
      marketCap: num(a.market_cap_usd) || num(a.fdv_usd) || 0,
      fdv: num(a.fdv_usd),
      createdAt: ms(a.pool_created_at) || null,
      onCurve: curve || undefined,
    },
  };
}

// DexScreener pair -> the coin's row. born = its first pool's opening (when it started trading).
// Each coin's real prices as the robot reads its main pool (every few minutes): the server's mini chart for coins
// on other chains (the sparkline route draws Solana coins from its own records). One point a minute at most, the
// last 25 hours, and a line starts over when the coin's main pool changes (another pool's prices are another
// market). Kept in memory only (times and prices in two flat number arrays, 400 points and 3,000 coins at most:
// under ~20 MB): after a restart the visitor's browser fills the earlier hours from GeckoTerminal.
const LINE_COINS = 3000;
const LINE_POINTS = 400;
S.lines ||= new Map(); // chain:address -> { pool, t: [unix s], p: [price] }
function notePoint(c, price) {
  if (!(price > 0) || !c.pool) return;
  const key = keyOf(c.chain, c.addr);
  const t = Math.floor(Date.now() / 1000);
  let L = S.lines.get(key);
  if (!L || L.pool !== c.pool) L = { pool: c.pool, t: [], p: [] };
  const n = L.t.length;
  if (n && t - L.t[n - 1] < 60) L.p[n - 1] = price; // a newer real price within the same minute
  else {
    L.t.push(t);
    L.p.push(price);
  }
  let cut = 0;
  while (cut < L.t.length && L.t[cut] < t - 25 * 3600) cut++;
  cut = Math.max(cut, L.t.length - LINE_POINTS);
  if (cut > 0) {
    L.t.splice(0, cut);
    L.p.splice(0, cut);
  }
  S.lines.delete(key); // newest last: the coins read longest ago go first when the map is full
  S.lines.set(key, L);
  while (S.lines.size > LINE_COINS) S.lines.delete(S.lines.keys().next().value);
}
// Coins on a visitor's screen (the sparkline route reports them): their pools are read first, every 2 min
S.wanted ||= new Map(); // chain:address -> last time a visitor's screen showed it
export function noteWanted(chain, addr) {
  if (!chain || chain === "solana" || !addr) return;
  const k = keyOf(chain, norm(addr));
  if (!S.coins.has(k)) return;
  S.wanted.set(k, Date.now());
  if (S.wanted.size > 2000) S.wanted.delete(S.wanted.keys().next().value);
}
// The recorded line of a coin on another chain (address as the lists key it) and the pool it comes from
export function chainSpark(chain, addr) {
  const L = S.lines.get(keyOf(chain, norm(addr)));
  if (!L || L.t.length < 2) return null;
  return { pts: L.t.map((t, i) => [t, L.p[i]]), pool: L.pool };
}

function rowFromPair(p, born) {
  const links = p.info ? [...(p.info.socials || []), ...(p.info.websites || [])] : null;
  if (links?.length) heardLinks(p.chainId, p.baseToken?.address, { y: p.baseToken?.symbol, n: p.baseToken?.name, i: p.info.imageUrl, m: p.marketCap, b: born || ms(p.pairCreatedAt) || 0 }, links.map((l) => l?.url));
  const poolBorn = ms(p.pairCreatedAt);
  const first = born && poolBorn ? Math.min(born, poolBorn) : born || poolBorn || 0;
  // a main pool that opened after the coin was already trading elsewhere: its windows longer than its
  // own life measure from its opening, not the coin's change
  // (no opening time given and a coin under a day old: its 6h and 24h can't be told apart from the pool's)
  const late = born > 0 && (poolBorn > 0 ? poolBorn - born > 10 * 60000 : Date.now() - born < DAY);
  const age = poolBorn > 0 ? Date.now() - poolBorn : 2 * 3600e3;
  const pc = p.priceChange || {};
  const w = (k, span) => (late && age < span ? null : num(pc[k]));
  const curve = p.dexId === "pumpfun" || isOtherCurve(p.dexId);
  const row = {
    chainId: p.chainId,
    dexId: p.dexId || "",
    pairAddress: p.pairAddress,
    baseToken: { address: norm(p.baseToken?.address), name: String(p.baseToken?.name || p.baseToken?.symbol || "").slice(0, 28), symbol: String(p.baseToken?.symbol || "").slice(0, 12) },
    info: { imageUrl: p.info?.imageUrl || "" },
    priceUsd: Number(p.priceUsd),
    priceChange: { m5: w("m5", 5 * 60000), h1: w("h1", 3600e3), h6: w("h6", 6 * 3600e3), h24: w("h24", DAY) },
    volume: { m5: num(p.volume?.m5), h1: num(p.volume?.h1), h6: num(p.volume?.h6), h24: num(p.volume?.h24) },
    txns: p.txns || undefined,
    liquidity: { usd: curve ? null : num(p.liquidity?.usd) },
    marketCap: num(p.marketCap) || num(p.fdv) || 0,
    fdv: num(p.fdv),
    createdAt: first || null,
    // the main pool is where the coin first traded: its young windows are the coin's own change. Not for a
    // Solana coin: its change since launch comes from coin-level sources (pump.fun, Jupiter, its curve) and the
    // price robot's check, never from one DexScreener pool (a pool that opened as its curve filled at launch
    // measures from DexScreener's own first record, e.g. +1,839% where the first real trade says +790%)
    lifeStart: (!late && born > 0 && poolBorn > 0 && p.chainId !== "solana") || undefined,
    onCurve: curve || undefined,
    paper: (!curve && paperCap(p)) || undefined, // hidden everywhere (coinQuality.js)
  };
  return gateByAge(row);
}

async function sweepGt() {
  const now = Date.now();
  // one GeckoTerminal list every 30 s, and none while the gate rests after a 429 or is busy: Hostinger's shared
  // address gets few GeckoTerminal answers, which opened charts and the price robot's checks need first
  // (visitors' browsers scout the other chains' lists too: chainScout.js)
  if (now - S.lastGt < 30000) return;
  const g = typeof globalThis.__gtGateStats === "function" ? globalThis.__gtGateStats() : null;
  if (g && (g.pausedUntil > now || g.sentLastMinute >= 12)) return;
  S.lastGt = now;
  // global lists every other turn, one network's lists in between
  const turn = S.gtIdx;
  const url = turn % 2 === 0 ? GLOBAL_URLS[(turn / 2) % GLOBAL_URLS.length] : NET_URLS[Math.floor(turn / 2) % NET_URLS.length];
  const knownNet = url.startsWith("networks/") && !url.startsWith("networks/trending_pools") && !url.startsWith("networks/new_pools") ? url.split("/")[1] : "";
  try {
    const j = await getJson(`${GT}/${url}`, { headers: GT_HEADERS });
    S.stats.gtCalls++;
    S.gtIdx++;
    S.gtTries = 0;
    const toks = new Map((j?.included || []).filter((x) => x.type === "token").map((x) => [x.id, x.attributes || {}]));
    // the world callout robot hears each trending list as it is read: a coin's best place in it
    const trend = /trending_pools/.test(url) ? { d: url.match(/duration=(\w+)/)?.[1] || "24h", page: Number(url.match(/page=(\d+)/)?.[1] || 1) } : null;
    const placed = new Set();
    (j?.data || []).forEach((pool, i) => {
      const hit = rowFromGt(pool, toks.get(pool?.relationships?.base_token?.data?.id), knownNet);
      if (!hit) return;
      found(hit.chain, hit.addr, "gt", { row: hit.row });
      const k = keyOf(hit.chain, hit.addr);
      if (!trend || placed.has(k)) return;
      placed.add(k);
      heard("gt", hit.chain, hit.addr, { r: (trend.page - 1) * 20 + i + 1, d: trend.d, n: knownNet ? hit.chain : "" });
    });
  } catch (e) {
    S.stats.gtFailed++;
    // refused for want of budget (the gate answers 429) or a busy/slow GeckoTerminal: the same page is
    // asked again next turn (3 tries), so a busy minute delays a list instead of skipping it
    const busy = e?.name === "TimeoutError" || /^(429|5\d\d)$/.test(String(e?.message || ""));
    if (!busy || ++S.gtTries >= 3) {
      S.gtIdx++;
      S.gtTries = 0;
    }
  }
}

// Coins visitors' browsers saw in GeckoTerminal's lists of other chains (chainScout.js): only their
// addresses are taken, and each one is read and checked here like any other find (its pools on
// DexScreener, the safety check), so a browser can't add a coin that isn't really traded or safe.
// At most 150 per report, 400 new coins a minute and 1,500 waiting, so the robot's own finds keep moving.
const SCOUT_CHAINS = new Set(SWEEP_NETS.filter((n) => n !== "solana").map(chainFromGt));
const NON_EVM = new Set(["sui", "ton", "tron", "aptos", "near", "xrpl"]);
const scoutWin = [];
/** A living coin another robot of this server found (pumpFinder.js) */
export function foundCoin(chain, addr, src) {
  const known = S.coins.has(keyOf(chain, norm(addr)));
  if (!known && S.coins.size >= MAX_COINS) return;
  found(chain, addr, src);
}
export function scoutCoins(items) {
  if (!Array.isArray(items)) return { took: 0, known: 0 };
  const now = Date.now();
  while (scoutWin.length && now - scoutWin[0] > 60000) scoutWin.shift();
  let waiting = 0;
  for (const k of S.resolveQ.keys()) if (S.coins.get(k)?.src === "scout") waiting++;
  let took = 0;
  let known = 0;
  for (const it of items.slice(0, 150)) {
    const chain = String(it?.chain || "");
    const addr = String(it?.addr || "").trim();
    const sym = String(it?.sym || "").toUpperCase();
    if (!SCOUT_CHAINS.has(chain)) continue;
    if (NON_EVM.has(chain) ? !/^[A-Za-z0-9:._-]{3,140}$/.test(addr) : !isEvm(addr)) continue;
    if (sym && (NOT_A_LISTING.has(sym) || STABLE_SYM.test(sym))) continue;
    const c = S.coins.get(keyOf(chain, addr));
    if (c) {
      c.seenAt = now; // still in a list somewhere: kept
      known++;
      continue;
    }
    if (scoutWin.length >= 400 || waiting >= 1500 || S.coins.size >= MAX_COINS) continue;
    found(chain, addr, "scout");
    scoutWin.push(now);
    waiting++;
    took++;
  }
  S.stats.scouted += took;
  return { took, known };
}

async function readFeeds() {
  const now = Date.now();
  if (now - S.lastFeeds < 60000 || now < S.pausedDs) return;
  S.lastFeeds = now;
  await Promise.all(
    DS_FEEDS.map(async (f) => {
      try {
        const j = await getJson(`${DS}/${f}`);
        S.stats.dsCalls++;
        for (const t of Array.isArray(j) ? j : []) {
          if (!t?.chainId || !t?.tokenAddress) continue;
          found(t.chainId, t.tokenAddress, "ds");
          if (t.links) heardLinks(t.chainId, t.tokenAddress, {}, t.links.map((l) => l?.url));
          if (f.startsWith("community-takeovers")) heard("cto", t.chainId, t.tokenAddress, { t: ms(t.claimDate) || undefined });
          // boosts are paid for by a coin's team: said so on every callout
          else if (f.startsWith("token-boosts") && Number(t.totalAmount || t.amount) >= 50) heard("boost", t.chainId, t.tokenAddress, { b: Number(t.totalAmount || t.amount) });
        }
      } catch {
        S.stats.dsFailed++;
      }
    })
  );
}

// Reads a coin's pools: its main pool and when it started trading
async function resolve(k) {
  const c = S.coins.get(k);
  if (!c) return;
  try {
    const pairs = await getJson(`${DS}/token-pairs/v1/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.addr)}`);
    S.stats.dsCalls++;
    const mine = (Array.isArray(pairs) ? pairs : []).filter((p) => norm(p?.baseToken?.address) === c.addr && Number(p?.priceUsd) > 0);
    c.resolvedAt = Date.now();
    S.stats.resolved++;
    if (!mine.length) return;
    const born = Math.min(...mine.map((p) => ms(p.pairCreatedAt)).filter((t) => t > 0));
    c.born = Number.isFinite(born) ? born : 0;
    // a Solana coin's finished pump.fun curve (read on-chain) is never its market, even minutes after it filled
    const done = c.chain === "solana" && mine.some((p) => p.dexId === "pumpfun") ? (await finishedCurves([c.addr]).catch(() => new Set())).has(c.addr) : false;
    const best = pickTradingPool(mine.map((p) => ({ ...p, baseToken: { ...p.baseToken, address: c.addr } })), c.addr, c.chain, { done });
    if (c.chain === "solana") noteFeedCoin(c.addr, best?.dexId);
    if (!best) {
      // only its finished curve is left: no market to show
      if (done) {
        c.row = null;
        c.pool = "";
      }
      return;
    }
    c.pool = best.pairAddress;
    c.row = rowFromPair(best, c.born);
    c.at = Date.now();
    notePoint(c, Number(best.priceUsd));
  } catch {
    S.stats.dsFailed++;
  }
}

// The robot's list survives restarts (every deploy restarts the site): kept in a temp file, read at start
function loadSaved() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const now = Date.now();
    for (const c of Array.isArray(j?.coins) ? j.coins : []) {
      if (!c?.chain || !c?.addr || now - (c.seenAt || 0) > 2 * DAY) continue;
      S.coins.set(keyOf(c.chain, c.addr), c);
    }
  } catch {}
  try {
    const j = JSON.parse(fs.readFileSync(LINES_FILE, "utf8"));
    const from = Math.floor(Date.now() / 1000) - 25 * 3600;
    for (const [k, pool, t, p] of Array.isArray(j?.lines) ? j.lines : []) {
      if (!S.coins.has(k) || S.coins.get(k).pool !== pool || !Array.isArray(t) || !Array.isArray(p) || t.length !== p.length) continue;
      const i = t.findIndex((x) => x >= from);
      if (i < 0 || t.length - i < 2) continue;
      S.lines.set(k, { pool, t: t.slice(i), p: p.slice(i) });
    }
  } catch {}
}
function saveSoon() {
  const now = Date.now();
  if (now - S.savedAt < 3 * 60000) return;
  S.savedAt = now;
  const coins = [...S.coins.values()].filter((c) => c.resolvedAt);
  fs.promises.writeFile(FILE, JSON.stringify({ coins, ts: now })).catch(() => {});
  // the mini charts, at most 150 points each (every k-th real point, the newest always kept): a few MB
  if (now - (S.linesSavedAt || 0) < 6 * 60000) return;
  S.linesSavedAt = now;
  const lines = [];
  for (const [k, L] of S.lines) {
    if (L.t.length < 2) continue;
    const step = Math.ceil(L.t.length / 150);
    const idx = [];
    for (let i = 0; i < L.t.length; i += step) idx.push(i);
    if (idx[idx.length - 1] !== L.t.length - 1) idx.push(L.t.length - 1);
    lines.push([k, L.pool, idx.map((i) => L.t[i]), idx.map((i) => L.p[i])]);
  }
  fs.promises.writeFile(LINES_FILE, JSON.stringify({ ts: now, lines })).catch(() => {});
}

// Re-reads main pools in batches of 30 per chain (busiest coins first)
async function refresh() {
  const now = Date.now();
  if (now < S.pausedDs) return;
  // a coin on a visitor's screen in the last 3 min: read again after 2 min, before any other (its row and its
  // mini chart are being looked at); the rest every 4 min, busiest first
  const seen = (c) => now - (S.wanted.get(keyOf(c.chain, c.addr)) || 0) < 3 * 60000;
  const due = [...S.coins.values()]
    .filter((c) => c.pool && now - Math.max(c.at || 0, c.tried || 0) > (seen(c) ? 2 : 4) * 60000)
    .sort((a, b) => seen(b) - seen(a) || Number(b.row?.volume?.h24 || 0) - Number(a.row?.volume?.h24 || 0));
  if (!due.length) return;
  const chain = due[0].chain;
  const batch = due.filter((c) => c.chain === chain).slice(0, 30);
  return refreshBatch(chain, batch);
}

async function refreshBatch(chain, batch) {
  try {
    const j = await getJson(`${DS}/latest/dex/pairs/${encodeURIComponent(chain)}/${batch.map((c) => encodeURIComponent(c.pool)).join(",")}`);
    S.stats.dsCalls++;
    const byPool = new Map((j?.pairs || []).map((p) => [norm(p.pairAddress), p]));
    const onCurve = chain === "solana" ? batch.filter((c) => c.row?.dexId === "pumpfun").map((c) => c.addr) : [];
    const finished = onCurve.length ? await finishedCurves(onCurve).catch(() => new Set()) : new Set();
    for (const c of batch) {
      if (finished.has(c.addr)) {
        // it left its curve since the last read: its new pool is looked up now, the curve's price goes at once
        c.tried = Date.now();
        c.row = null;
        c.pool = "";
        S.resolveQ.set(keyOf(c.chain, c.addr), Date.now());
        continue;
      }
      const p = byPool.get(norm(c.pool));
      c.tried = Date.now();
      if (!p || norm(p.baseToken?.address) !== c.addr || !(Number(p.priceUsd) > 0)) {
        // its main pool is gone from DexScreener: its pools are read again (another may be its market now)
        S.resolveQ.set(keyOf(c.chain, c.addr), Date.now());
        continue;
      }
      c.at = Date.now();
      c.row = rowFromPair(p, c.born);
      notePoint(c, Number(p.priceUsd));
      S.stats.refreshed++;
    }
  } catch {
    S.stats.dsFailed++;
    for (const c of batch) c.tried = Date.now() - 2 * 60000; // try again in ~2 min
  }
}

/** Reads these coins' main pools now if their price is over `maxAge` old (the table's first screen: a handful of
 *  rows a minute; one call per chain). */
export async function refreshNow(items, maxAge = 25000) {
  const now = Date.now();
  if (now < S.pausedDs) return;
  const by = new Map();
  for (const it of items) {
    const c = S.coins.get(keyOf(it.chain, norm(it.addr)));
    if (!c?.pool || now - Math.max(c.at || 0, c.tried || 0) < maxAge) continue;
    if (!by.has(c.chain)) by.set(c.chain, []);
    by.get(c.chain).push(c);
  }
  await Promise.all([...by].slice(0, 5).map(([chain, list]) => refreshBatch(chain, list.slice(0, 30))));
  if (by.size) build();
}

function prune() {
  const now = Date.now();
  for (const [k, c] of S.coins) {
    const r = c.row;
    if (c.chain === "solana" && r) noteFeedCoin(c.addr, r.dexId);
    const dead =
      now - c.seenAt > 2 * DAY ||
      (c.resolvedAt && !c.pool && now - c.resolvedAt > 30 * 60000) ||
      (r && !r.onCurve && Number(r.liquidity?.usd || 0) < MIN_LIQ && c.resolvedAt) ||
      (r && c.resolvedAt && Number(r.volume?.h24 || 0) <= 0 && now - (ms(r.createdAt) || now) > DAY);
    if (dead) {
      S.coins.delete(k);
      S.resolveQ.delete(k);
      S.stats.dropped++;
    }
  }
  if (S.coins.size > MAX_COINS) {
    const order = [...S.coins.entries()].sort((a, b) => Number(a[1].row?.volume?.h24 || 0) - Number(b[1].row?.volume?.h24 || 0));
    for (const [k] of order.slice(0, S.coins.size - MAX_COINS)) S.coins.delete(k);
  }
}

// The list the site serves: coins with real figures that passed the safety checks
function build() {
  const now = Date.now();
  const rows = [];
  const check = [];
  for (const c of S.coins.values()) {
    const r = c.row;
    if (!r || !(Number(r.priceUsd) > 0) || !c.resolvedAt || now - (c.at || 0) > SERVE_FRESH) continue;
    if (!r.onCurve && !(Number(r.liquidity?.usd || 0) >= MIN_LIQ)) continue;
    if (notAListing(r)) continue;
    if (c.chain !== "solana") {
      if (chainChecked(c.chain)) {
        const v = chainVerdict(c.chain, c.addr);
        // the scanner answers one coin a call: only coins that would be shown are asked about, the busiest first
        if (!fakeReason(r)) check.push({ chain: c.chain, addr: c.addr, p: Number(r.volume?.h24) || 0 });
        if (!v?.ok) continue;
      } else {
        // no contract check for this chain: only real depth (the browser's rule for such chains)
        const born = ms(r.createdAt);
        if (!(Number(r.liquidity?.usd || 0) >= 50000) || !(born > 0 && now - born >= 3 * DAY)) continue;
      }
    }
    if (c.chain === "solana") {
      if (r.dexId === "pumpfun" && peekCurve(c.addr)?.complete) continue;
      // a coin launched on a site DexScreener doesn't list is older than its first pool there (Jupiter knows)
      const born = recentQuote(c.addr, 6 * 3600e3)?.born;
      const older = born > 0 && born < (ms(r.createdAt) || Infinity);
      rows.push(withCheckedChanges([{ ...r, ...(older ? { createdAt: born } : {}), fillOnly: true }])[0]);
      continue;
    }
    rows.push({ ...r, chainSafe: true });
  }
  if (check.length) queueChainCoins(check);
  rows.sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0));
  const byChain = new Map();
  for (const r of rows) {
    if (!byChain.has(r.chainId)) byChain.set(r.chainId, []);
    byChain.get(r.chainId).push(r);
  }
  // what every visitor downloads: the top of each table tab (busiest, biggest 24h gainers, newest, biggest
  // 1h movers), not the whole list (phones on mobile data); one chain's full list comes by ?chain=
  const pick = new Set();
  const add = (list, n) => list.slice(0, n).forEach((r) => pick.add(r));
  add(rows, 700);
  add(rows.filter((r) => r.priceChange?.h24 != null).sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24)), 500);
  add([...rows].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)), 400);
  add(rows.filter((r) => r.priceChange?.h1 != null).sort((a, b) => Math.abs(Number(b.priceChange.h1)) - Math.abs(Number(a.priceChange.h1))), 400);
  // only the figures the site shows (5m/6h volumes and trade counts and fdv aren't used): a lighter download
  const slim = (r) => ({
    ...r,
    fdv: undefined,
    volume: { h1: r.volume?.h1 ?? null, h24: r.volume?.h24 ?? null },
    txns: r.txns ? { h1: r.txns.h1, h24: r.txns.h24 } : undefined,
  });
  const all = rows.filter((r) => pick.has(r)).map(slim);
  S.served = { all, byChain, chains: [...byChain.keys()], ts: now, total: rows.length };
  noteLogos(all, 150);
}

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    // a busy server leaves looking for new coins for later and only keeps the listed ones fresh
    const ease = easeLevel();
    if (!ease) await Promise.all([sweepGt(), readFeeds()]);
    // new coins first (their pools are read 5 at a time: ~60 a minute, DexScreener allows 300), then pools re-read
    const todo = ease ? [] : [...S.resolveQ.entries()].sort((a, b) => a[1] - b[1]).slice(0, 5).map(([k]) => k);
    todo.forEach((k) => S.resolveQ.delete(k));
    if (Date.now() >= S.pausedDs) await Promise.all(todo.map(resolve));
    else todo.forEach((k) => S.resolveQ.set(k, Date.now()));
    // a coin's pools are read again every 30 min (its main pool can change)
    if (S.resolveQ.size < 20) {
      const now = Date.now();
      for (const [k, c] of S.coins) if (c.resolvedAt && now - c.resolvedAt > 30 * 60000 && now - c.seenAt < DAY) S.resolveQ.set(k, now + 60000);
    }
    // two batches of up to 30 pools (~24 calls a minute, DexScreener allows 300)
    await refresh();
    if (ease < 2) await refresh();
    prune();
    build();
    saveSoon();
  } finally {
    ticking = false;
    beat("coins");
  }
}

export function startChainCoins() {
  if (S.started) return;
  S.started = true;
  loadSaved();
  setTimeout(() => tick().catch(() => {}), 15000);
  let timer = null;
  const go = () => {
    clearInterval(timer);
    ticking = false;
    timer = setInterval(() => tick().catch((e) => beat("coins", e)), 5000);
  };
  go();
  registerRobot({ id: "coins", name: "All-chains coin robot", job: "Finds every coin being traded on any chain and keeps its figures fresh", everyMs: 30000, restart: go });
}

/** The served list: all chains (busiest first) or one chain's coins */
export function chainCoinsList(chain = "", limit = 2000) {
  if (!S.served) build();
  const list = chain ? S.served.byChain.get(chain) || [] : S.served.all;
  return { coins: list.slice(0, limit), chains: S.served.chains, ts: S.served.ts };
}

/** Every listed row of every chain (not only what visitors download), for the site's own robots */
export function chainRows() {
  if (!S.served) build();
  return [...S.served.byChain.values()].flat();
}
/** One coin's newest row (not whether it is safe: ask chainVerdict) */
export const chainRow = (chain, addr) => S.coins.get(keyOf(chain, norm(addr)))?.row || null;
/** When this coin's main pool was last read (0 = never) */
export const chainReadAt = (chain, addr) => S.coins.get(keyOf(chain, norm(addr)))?.at || 0;

export function chainCoinsStatus() {
  const byChain = {};
  for (const c of S.coins.values()) byChain[c.chain] = (byChain[c.chain] || 0) + 1;
  return {
    started: S.started,
    tracked: S.coins.size,
    waitingForPools: S.resolveQ.size,
    served: S.served?.total || 0,
    sentToVisitors: S.served?.all.length || 0,
    servedChains: S.served?.chains.length || 0,
    trackedByChain: byChain,
    dexScreenerPaused: Date.now() < S.pausedDs,
    ...S.stats,
    pumpFinder: globalThis.__prPumpFinder?.stats, // pumpFinder.js
  };
}
