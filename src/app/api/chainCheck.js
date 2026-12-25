import { chainRow, chainReadAt, noteWanted, refreshNow } from "./chainCoins";
import { gtNetworkOf } from "../chains";
import { registerRobot, beat, easeLevel } from "./robots";

// The price robot for coins of other chains (api/priceBot.js checks Solana's): every coin of another chain on a
// visitor's screen (the table's checker sends its rows) gets one checked quote from two independent sources:
//   - its main pool on DexScreener (the all-chains robot's pick, `pickTradingPool`; read again when over 15 s old)
//   - DefiLlama's price of the coin (coins.llama.fi, up to 100 coins per call, every 10 s; only a price DefiLlama
//     itself recorded in the last 5 minutes counts) and GeckoTerminal's own (simple token price, 30 coins per call,
//     gate priority "warm", when the gate has room: charts and the Solana robot's history checks come first)
// The pool read recently (<= 45 s) and a second source within 3% = verified; second sources all over 10% away =
// conflict (logged once per 10 min per coin); otherwise single. Market cap, liquidity, volume and % changes are the main pool's own (a
// window longer than the pool's life stays empty, `gateByAge`); a 24h change both sources give alike is verified.
// Nothing is estimated: a coin GeckoTerminal doesn't know stays "single".
const g = globalThis;
const S = (g.__prChainCheck ||= {
  coins: new Map(), // chain:address -> { chain, addr, net, seen, gt: { price, mcap, vol, h24, reserve, at }, ll: { price, at, ts } }
  lastLl: 0,
  started: false,
  lastGt: 0,
  pausedGt: 0,
  logged: new Map(),
  stats: { gtCalls: 0, gtBusy: 0, asked: 0, verified: 0, conflict: 0, single: 0 },
  conflicts: [],
});
const SEEN_MS = 90000; // a coin is kept fresh while a screen showed it in the last 90 s
const GT_EVERY = 15000; // at most one GeckoTerminal call per 15 s: Hostinger's shared address gets few
const GT_AGAIN = 60000; // each coin's GeckoTerminal price is read again after a minute
const GT_FRESH = 120000;
const POOL_FRESH = 45000;
const AGREE = 0.03;
const LL_EVERY = 10000;
const LL_AGAIN = 30000;
// DexScreener chain id -> DefiLlama's chain name (a chain missing here simply gets no DefiLlama price)
const LLAMA = {
  ethereum: "ethereum", bsc: "bsc", base: "base", arbitrum: "arbitrum", polygon: "polygon", avalanche: "avax", optimism: "optimism",
  sonic: "sonic", robinhood: "robinhood", ink: "ink", sui: "sui", tron: "tron", hyperevm: "hyperliquid", pulsechain: "pulse", monad: "monad",
  ton: "ton", abstract: "abstract", linea: "linea", zksync: "era", cronos: "cronos", fantom: "fantom", aptos: "aptos", near: "near",
  berachain: "berachain", unichain: "unichain", mantle: "mantle", scroll: "scroll", celo: "celo", gnosis: "xdai", blast: "blast", mode: "mode",
};
const EVM = /^0x[0-9a-fA-F]{40}$/;
const norm = (a) => (EVM.test(String(a || "")) ? String(a).toLowerCase() : String(a || ""));
const keyOf = (chain, addr) => `${chain}:${norm(addr)}`;
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const close = (a, b) => Math.abs(a - b) <= Math.max(3, Math.abs(a) * 0.1);

/** Coins of other chains on a visitor's screen: [{ chain, addr }] */
export function noteChainView(items) {
  const now = Date.now();
  for (const it of items || []) {
    const chain = String(it?.chain || "");
    const net = gtNetworkOf(chain);
    if (!chain || chain === "solana" || (!net && !LLAMA[chain]) || !/^[A-Za-z0-9:_.-]{20,140}$/.test(String(it?.addr || ""))) continue;
    const k = keyOf(chain, it.addr);
    const prev = S.coins.get(k);
    S.coins.delete(k);
    S.coins.set(k, { ...(prev || {}), chain, addr: norm(it.addr), net, seen: now });
    noteWanted(chain, it.addr);
  }
  while (S.coins.size > 800) S.coins.delete(S.coins.keys().next().value);
}

async function readGt() {
  const now = Date.now();
  if (now - S.lastGt < GT_EVERY * (easeLevel() ? 2 : 1) || now < S.pausedGt) return;
  const due = [...S.coins.values()].filter((c) => c.net && now - c.seen < SEEN_MS && now - (c.gt?.at || 0) > GT_AGAIN);
  if (!due.length) return;
  const by = new Map();
  for (const c of due) {
    if (!by.has(c.net)) by.set(c.net, []);
    by.get(c.net).push(c);
  }
  // the network whose coins waited longest
  const [net, list] = [...by.entries()].sort((a, b) => Math.min(...a[1].map((c) => c.gt?.at || 0)) - Math.min(...b[1].map((c) => c.gt?.at || 0)))[0];
  const batch = list.sort((a, b) => (a.gt?.at || 0) - (b.gt?.at || 0)).slice(0, 30);
  S.lastGt = now;
  try {
    const r = await fetch(
      `https://api.geckoterminal.com/api/v2/simple/networks/${net}/token_price/${batch.map((c) => c.addr).join(",")}?include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true&include_total_reserve_in_usd=true`,
      { headers: { Accept: "application/json;version=20230302", "x-pr-prio": "warm" }, signal: AbortSignal.timeout(15000) }
    );
    if (r.status === 429) {
      S.pausedGt = Date.now() + 30000;
      S.stats.gtBusy++;
      return;
    }
    if (!r.ok) return;
    const a = (await r.json())?.data?.attributes || {};
    S.stats.gtCalls++;
    const at = Date.now();
    const pick = (m, addr) => (m ? (m[addr] ?? m[addr.toLowerCase()] ?? null) : null);
    for (const c of batch) {
      const price = num(pick(a.token_prices, c.addr));
      c.gt = {
        price: price > 0 ? price : null,
        mcap: num(pick(a.market_cap_usd, c.addr)),
        vol: num(pick(a.h24_volume_usd, c.addr)),
        h24: num(pick(a.h24_price_change_percentage, c.addr)),
        reserve: num(pick(a.total_reserve_in_usd, c.addr)),
        at,
      };
    }
  } catch {
    S.stats.gtBusy++;
  }
}

async function readLlama() {
  const now = Date.now();
  if (now - S.lastLl < LL_EVERY * (easeLevel() ? 2 : 1)) return;
  const due = [...S.coins.values()]
    .filter((c) => LLAMA[c.chain] && now - c.seen < SEEN_MS && now - (c.ll?.at || 0) > LL_AGAIN)
    .sort((a, b) => (a.ll?.at || 0) - (b.ll?.at || 0))
    .slice(0, 100);
  if (!due.length) return;
  S.lastLl = now;
  try {
    const ids = due.map((c) => `${LLAMA[c.chain]}:${c.addr}`);
    // addresses here only hold letters, digits and ":_.-" (checked when noted): sent as they are, since DefiLlama
    // doesn't read an escaped ":" in "chain:address"
    const r = await fetch(`https://coins.llama.fi/prices/current/${ids.join(",")}?searchWidth=15m`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) {
      S.stats.llBusy = (S.stats.llBusy || 0) + 1;
      return;
    }
    const got = new Map(Object.entries((await r.json())?.coins || {}).map(([k, v]) => [k.toLowerCase(), v]));
    S.stats.llCalls = (S.stats.llCalls || 0) + 1;
    const at = Date.now();
    due.forEach((c, i) => {
      const v = got.get(ids[i].toLowerCase());
      const ts = Number(v?.timestamp) * 1000;
      c.ll = { price: Number(v?.price) > 0 && Number(v?.confidence ?? 1) >= 0.9 ? Number(v.price) : null, ts: ts || 0, at };
    });
  } catch {
    S.stats.llBusy = (S.stats.llBusy || 0) + 1;
  }
}

function quoteOf(c) {
  const row = chainRow(c.chain, c.addr);
  if (!row) return null;
  const now = Date.now();
  const poolAt = chainReadAt(c.chain, c.addr);
  const p = num(row.priceUsd);
  const gt = c.gt && now - c.gt.at <= GT_FRESH ? c.gt : null;
  // DefiLlama's own price time must be recent too (it can hold a price from hours ago; most coins it refreshes about every
  // 10 min): one up to 15 min old can confirm the pool, only one under 5 min old can contradict it (a fast coin moves)
  const ll = c.ll?.price > 0 && now - c.ll.at <= GT_FRESH && now - c.ll.ts <= 15 * 60000 ? c.ll : null;
  const poolFresh = poolAt > 0 && now - poolAt <= POOL_FRESH;
  const seconds = [gt?.price, ll?.price].filter((x) => x > 0);
  const judges = [gt?.price, ll && now - ll.ts <= 5 * 60000 ? ll.price : 0].filter((x) => x > 0);
  let status = !(p > 0) ? "none" : "single";
  if (p > 0 && poolFresh && seconds.some((x) => Math.abs(p / x - 1) <= AGREE)) status = "verified";
  // apart by more than 10% = conflict (3-10%: two sources reading a fast coin a little apart, not a sign of trouble)
  else if (p > 0 && poolFresh && judges.length && judges.every((x) => Math.abs(p / x - 1) > 0.1)) status = "conflict";
  if (status === "conflict" && now - (S.logged.get(keyOf(c.chain, c.addr)) || 0) > 600000) {
    S.logged.set(keyOf(c.chain, c.addr), now);
    if (S.logged.size > 2000) S.logged.delete(S.logged.keys().next().value);
    S.conflicts.unshift({ at: now, chain: c.chain, coin: row.baseToken?.symbol || "", addr: c.addr, pool: p, gt: gt?.price ?? null, llama: ll?.price ?? null, offPct: Number(((p / judges[0] - 1) * 100).toFixed(1)) });
    S.conflicts.length = Math.min(S.conflicts.length, 40);
  }
  const h24 = num(row.priceChange?.h24);
  const h24Status = h24 == null ? "none" : status === "verified" && gt?.h24 != null ? (close(h24, gt.h24) ? "verified" : "single") : "single";
  return {
    price: p,
    status,
    ageMs: poolAt > 0 ? now - poolAt : null,
    src: "pool",
    pool: row.pairAddress || null,
    gtPrice: gt?.price ?? null,
    llamaPrice: ll?.price ?? null,
    gtAgeMs: c.gt?.at ? now - c.gt.at : null,
    mcap: num(row.marketCap) || null,
    liq: row.onCurve ? null : num(row.liquidity?.usd),
    vol: num(row.volume?.h24),
    h24,
    h1: num(row.priceChange?.h1),
    h24Status,
    h24Disputed: h24Status === "single" && gt?.h24 != null && status === "verified",
    gtH24: gt?.h24 ?? null,
    gtMcap: gt?.mcap ?? null,
    onCurve: !!row.onCurve,
    paper: !!row.paper,
  };
}

/** Checked quotes for these coins of other chains: { "chain:address as sent": quote } */
export async function chainQuotes(items, { waitMs = 2500 } = {}) {
  const list = (items || []).filter((it) => it?.chain && it.chain !== "solana" && it.addr).slice(0, 40);
  if (!list.length) return {};
  noteChainView(list);
  S.stats.asked += list.length;
  const wait = new Promise((r) => setTimeout(r, waitMs));
  // main pools over 15 s old are read again (one DexScreener call per chain); GeckoTerminal when its turn is due
  await Promise.race([Promise.all([refreshNow(list, 15000).catch(() => {}), readGt(), readLlama()]), wait]);
  const out = {};
  for (const it of list) {
    const c = S.coins.get(keyOf(it.chain, it.addr));
    const q = c && quoteOf(c);
    if (!q) continue;
    S.stats[q.status] = (S.stats[q.status] || 0) + 1;
    out[`${it.chain}:${it.addr}`] = q;
  }
  return out;
}

export function startChainCheck() {
  if (S.started) return;
  S.started = true;
  registerRobot({ id: "chaincheck", name: "Price robot (other chains)", job: "Checks prices of other chains' coins on screen against a second source", everyMs: 5000 });
  const t = setInterval(() => {
    readGt().catch(() => {});
    readLlama().catch(() => {});
    const now = Date.now();
    for (const [k, c] of S.coins) if (now - c.seen > 10 * 60000) S.coins.delete(k);
    beat("chaincheck");
  }, 5000);
  if (t.unref) t.unref();
}

export function chainCheckStatus() {
  const now = Date.now();
  const watched = [...S.coins.values()].filter((c) => now - c.seen < SEEN_MS);
  return {
    running: S.started,
    watchedNow: watched.length,
    withSecondSource: watched.filter((c) => (c.gt?.price > 0 && now - c.gt.at <= GT_FRESH) || (c.ll?.price > 0 && now - c.ll.ts <= 15 * 60000)).length,
    geckoTerminalCalls: S.stats.gtCalls,
    geckoTerminalBusy: S.stats.gtBusy,
    defiLlamaCalls: S.stats.llCalls || 0,
    defiLlamaBusy: S.stats.llBusy || 0,
    answers: { verified: S.stats.verified, conflict: S.stats.conflict, single: S.stats.single, none: S.stats.none || 0 },
    recentConflicts: S.conflicts.slice(0, 12),
    sample: watched.slice(-6).map((c) => ({
      chain: c.chain,
      addr: c.addr,
      pool: num(chainRow(c.chain, c.addr)?.priceUsd),
      poolAgeS: chainReadAt(c.chain, c.addr) ? Math.round((now - chainReadAt(c.chain, c.addr)) / 1000) : null,
      llama: c.ll?.price ?? null,
      llamaAgeMin: c.ll?.ts ? Math.round((now - c.ll.ts) / 60000) : null,
      gt: c.gt?.price ?? null,
    })),
  };
}
