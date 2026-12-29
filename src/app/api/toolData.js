// Data the Tools page can't (or shouldn't) read from a visitor's browser, answered by the server and shared by
// everyone who asks (short caches):
//  - topTraders: who bought and sold a coin, from its newest real trades (pump.fun's feed for its coins, up to the
//    500 it serves; GeckoTerminal's newest 300 of the main pool for others)
//  - gasNow: what sending and swapping cost right now on the big networks, from each network's own node
//  - coinMeta: a Solana coin's name, picture and links as stored by its creator
// Nothing is estimated: a network or coin that can't be read is left out.
import { PublicKey } from "@solana/web3.js";
import { withRpc } from "./solanaRpc";
import { publicFetch, bytesOf } from "./publicFetch";
import { getSolUsd } from "./solUsd";
import { dexMain } from "./priceBot";
import { gtTradePrice } from "../sparkMath";
import { readMetadata } from "../tools/solanaTools";
import { newPoolRows, newCoinRows, NEW_COINS } from "../tools/moreEngine";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PF = "https://frontend-api-v3.pump.fun/trades/solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/";
const PF_HEAD = { Accept: "application/json", Origin: "https://pump.fun", Referer: "https://pump.fun/", "User-Agent": "Mozilla/5.0", "x-pr-prio": "chart" };
const PAGES = 5; // pump.fun serves the newest 5 pages of 100 without a login

const S = (globalThis.__prToolData ||= { memo: new Map() });

// One answer per question for `ms`, one read at a time; a failed read serves the last answer for up to 10 minutes
export async function memo(key, ms, read) {
  const now = Date.now();
  const hit = S.memo.get(key);
  if (hit?.data !== undefined && now - hit.at < ms) return hit.data;
  if (hit?.job) return hit.job;
  const job = read()
    .then((data) => {
      S.memo.set(key, { at: Date.now(), data });
      return data;
    })
    .catch((e) => {
      const old = hit?.data !== undefined && now - hit.at < 600000 ? hit.data : undefined;
      if (old !== undefined) S.memo.set(key, { at: hit.at, data: old });
      else S.memo.delete(key);
      if (old !== undefined) return old;
      throw e;
    });
  S.memo.set(key, { ...(hit || {}), job });
  if (S.memo.size > 500) for (const [k, v] of S.memo) if (!v.job && now - v.at > 600000) S.memo.delete(k);
  return job;
}

const json = async (url, opts = {}, ms = 8000) => {
  const r = await fetch(url, { cache: "no-store", ...opts, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

/* ---------- the newest pools on Solana ---------- */

const bornMs = (c) => Number(c.createdAt) || Date.parse(c.createdAt || "") || 0;
const keptNewest = () =>
  (globalThis.__prFirst?.lists?.get("jup")?.coins || [])
    .filter((c) => Date.now() - bornMs(c) < 3600000)
    .sort((x, y) => bornMs(y) - bornMs(x))
    .slice(0, 25)
    .map((c) => ({
      pool: c.pairAddress || c.baseToken.address,
      name: c.baseToken.symbol,
      dex: c.dexId || "",
      createdAt: new Date(bornMs(c)).toISOString(),
      price: Number(c.priceUsd) || 0,
      curve: Boolean(c.onCurve),
      liquidity: c.liquidity?.usd ?? null,
      volume24: c.volume?.h24 || 0,
      tx24: (c.txns?.h24?.buys || 0) + (c.txns?.h24?.sells || 0),
    }));
export const newestPools = () =>
  memo("new", 45000, async () => {
    let rows = await json("https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1", { headers: { Accept: "application/json", "x-pr-prio": "normal" } }, 7000).then(newPoolRows, () => []);
    // GeckoTerminal is busy: Jupiter's newest coins, read now or a minute ago for the coin lists
    if (!rows.length) rows = await json(NEW_COINS, {}, 6000).then(newCoinRows, () => []);
    if (!rows.length) rows = keptNewest();
    if (!rows.length) throw new Error("empty");
    return { rows };
  });

/* ---------- who trades a coin ---------- */

async function pumpTrades(mint) {
  const out = [];
  let cursor = "";
  for (let i = 0; i < PAGES; i++) {
    const j = await json(`${PF}${mint}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: PF_HEAD }, 7000).catch((e) => {
      if (!i) throw e;
      return null;
    });
    const rows = Array.isArray(j?.trades) ? j.trades : [];
    for (const t of rows) {
      const usd = Number(t.valueUsd);
      const tokens = Number(t.baseAmount?.raw || 0) / 10 ** Number(t.baseAmount?.decimals ?? 6);
      const wallet = String(t.trader?.address || "");
      if (!wallet || !(usd >= 0) || !(tokens > 0)) continue;
      out.push({ wallet, name: String(t.trader?.username || "").slice(0, 24), buy: t.side === "buy", usd, tokens, price: Number(t.priceUsd) || usd / tokens, t: Number(t.blockTimeMs) || 0 });
    }
    cursor = String(j?.cursor || "");
    if (!cursor || rows.length < 100) return { rows: out, whole: Boolean(j), source: "pump.fun" };
  }
  return { rows: out, whole: false, source: "pump.fun" };
}

async function poolTrades(mint) {
  const pool = (await dexMain(mint))?.pool;
  if (!pool) throw new Error("no pool");
  const j = await json(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/trades`, { headers: { Accept: "application/json", "x-pr-prio": "normal" } }, 9000);
  const rows = (j?.data || [])
    .map((d) => d.attributes || {})
    .filter((a) => !a.is_anomalous && a.tx_from_address)
    .map((a) => {
      const buy = a.to_token_address === mint;
      const usd = Number(a.volume_in_usd) || 0;
      const price = gtTradePrice(a, mint) || 0;
      return { wallet: String(a.tx_from_address), name: "", buy, usd, tokens: price > 0 ? usd / price : 0, price, t: Date.parse(a.block_timestamp) || 0 };
    })
    .filter((t) => t.tokens > 0);
  return { rows, whole: false, source: "GeckoTerminal", pool };
}

// What each wallet did in these trades. Profit is only given for coins a wallet both bought and sold here:
// what it got for the coins it sold, less their average buy price. Coins it sold but bought before the first
// trade we can see have no known cost, so they are left out of the profit and said so (`before`).
export function traderBook(rows, priceNow) {
  const W = new Map();
  for (const t of [...rows].sort((a, b) => a.t - b.t)) {
    const w = W.get(t.wallet) || { wallet: t.wallet, name: t.name, buys: 0, sells: 0, inUsd: 0, outUsd: 0, inTok: 0, outTok: 0, held: 0, cost: 0, won: 0, before: false, first: t.t, last: t.t };
    w.name ||= t.name;
    w.last = t.t;
    if (t.buy) {
      w.buys++;
      w.inUsd += t.usd;
      w.inTok += t.tokens;
      w.held += t.tokens;
      w.cost += t.usd;
    } else {
      w.sells++;
      w.outUsd += t.usd;
      w.outTok += t.tokens;
      const known = Math.min(w.held, t.tokens);
      if (known < t.tokens * 0.999) w.before = true;
      if (known > 0) {
        const avg = w.cost / w.held;
        w.won += t.usd * (known / t.tokens) - avg * known;
        w.cost -= avg * known;
        w.held -= known;
      }
    }
    W.set(t.wallet, w);
  }
  return [...W.values()].map((w) => ({
    ...w,
    held: w.held > 0 ? w.held : 0,
    heldUsd: priceNow > 0 ? w.held * priceNow : null,
    // coins still held from these trades, against what they cost
    open: priceNow > 0 && w.held > 0 ? w.held * priceNow - w.cost : 0,
  }));
}

export async function topTraders(mintStr) {
  const mint = String(mintStr || "").trim();
  if (!MINT_RE.test(mint)) throw new Error("That isn't a Solana coin address.");
  return memo(`traders:${mint}`, 45000, async () => {
    let got = null;
    if (mint.endsWith("pump")) got = await pumpTrades(mint).catch(() => null);
    if (!got?.rows.length) got = (await poolTrades(mint).catch(() => null)) || got;
    if (!got) throw new Error("The trade feeds are busy right now. Try again in a minute.");
    const rows = got.rows;
    if (!rows.length) return { mint, trades: 0, traders: [], source: got.source };
    const newest = rows.reduce((a, b) => (b.t > a.t ? b : a));
    const book = traderBook(rows, newest.price);
    const r = (w) => ({
      wallet: w.wallet, name: w.name, buys: w.buys, sells: w.sells, inUsd: Math.round(w.inUsd * 100) / 100, outUsd: Math.round(w.outUsd * 100) / 100,
      won: Math.round(w.won * 100) / 100, open: Math.round(w.open * 100) / 100, heldUsd: w.heldUsd == null ? null : Math.round(w.heldUsd * 100) / 100, before: w.before, last: w.last,
    });
    const by = (f) => [...book].sort((a, b) => f(b) - f(a));
    const buys = rows.filter((t) => t.buy);
    const sum = (l) => l.reduce((s, t) => s + t.usd, 0);
    const top = (l, n) => l.slice(0, n).map(r);
    const big = [...rows].sort((a, b) => b.usd - a.usd).slice(0, 10).map((t) => ({ wallet: t.wallet, name: t.name, buy: t.buy, usd: Math.round(t.usd * 100) / 100, t: t.t }));
    return {
      mint,
      source: got.source,
      whole: got.whole, // every trade the feed keeps of this coin (a young coin: its whole life)
      trades: rows.length,
      from: Math.min(...rows.map((t) => t.t)),
      to: newest.t,
      wallets: book.length,
      buyUsd: Math.round(sum(buys)),
      sellUsd: Math.round(sum(rows) - sum(buys)),
      priceNow: newest.price,
      winners: top(by((w) => w.won + w.open).filter((w) => w.won + w.open > 0), 15),
      losers: top(by((w) => -(w.won + w.open)).filter((w) => w.won + w.open < 0), 8),
      buyers: top(by((w) => w.inUsd).filter((w) => w.inUsd > 0), 10),
      sellers: top(by((w) => w.outUsd).filter((w) => w.outUsd > 0), 10),
      big,
    };
  });
}

/* ---------- network fees ---------- */

// Gas units are the usual size of each action: 21,000 for a plain send (fixed by the network), 65,000 for a token
// send and 180,000 for a swap on one pool (typical; a real one varies)
const EVM = [
  { id: "ethereum", name: "Ethereum", coin: "ETH", pair: "ETHUSDT", rpc: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"] },
  { id: "base", name: "Base", coin: "ETH", pair: "ETHUSDT", rpc: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"], l2: true },
  { id: "arbitrum", name: "Arbitrum", coin: "ETH", pair: "ETHUSDT", rpc: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"], l2: true },
  { id: "bsc", name: "BNB Chain", coin: "BNB", pair: "BNBUSDT", rpc: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"] },
  { id: "polygon", name: "Polygon", coin: "POL", pair: "POLUSDT", rpc: ["https://polygon-bor-rpc.publicnode.com", "https://polygon-rpc.com"] },
];
const rpcBody = (method, params = []) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });

async function price(pair) {
  for (const host of ["https://data-api.binance.vision", "https://api.binance.com"]) {
    const p = Number((await json(`${host}/api/v3/ticker/price?symbol=${pair}`, {}, 5000).catch(() => null))?.price);
    if (p > 0) return p;
  }
  return 0;
}

async function evmFee(n, usd) {
  for (const url of n.rpc) {
    const wei = parseInt((await json(url, rpcBody("eth_gasPrice"), 6000).catch(() => null))?.result, 16);
    if (!(wei > 0)) continue;
    const cost = (units) => (usd > 0 ? (wei * units * usd) / 1e18 : null);
    return { id: n.id, name: n.name, coin: n.coin, gwei: wei / 1e9, send: cost(21000), token: cost(65000), swap: cost(180000), l2: n.l2 || undefined };
  }
  return null;
}

async function solanaFee() {
  const sol = await getSolUsd().catch(() => 0);
  if (!(sol > 0)) return null;
  const micro = await withRpc((c) =>
    c.getRecentPrioritizationFees({ lockedWritableAccounts: [new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"), new PublicKey("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA")] })
  )
    .then((l) => {
      const v = l.map((x) => x.prioritizationFee).filter((x) => x > 0).sort((a, b) => a - b);
      return v.length ? v[Math.floor(v.length / 2)] : 0;
    })
    .catch(() => 0);
  const base = (5000 / 1e9) * sol; // one signature
  return { id: "solana", name: "Solana", coin: "SOL", send: base, token: base, swap: base + ((micro * 200000) / 1e6 / 1e9) * sol, priority: micro };
}

async function bitcoinFee(btc) {
  const f = await json("https://mempool.space/api/v1/fees/recommended", {}, 6000).catch(() => null);
  const rate = Number(f?.halfHourFee);
  if (!(rate > 0) || !(btc > 0)) return null;
  // 141 virtual bytes: the usual one-input, two-output payment from a modern (SegWit) wallet
  return { id: "bitcoin", name: "Bitcoin", coin: "BTC", satVb: rate, send: (rate * 141 * btc) / 1e8, token: null, swap: null };
}

export const gasNow = () =>
  memo("gas", 30000, async () => {
    const [eth, bnb, pol, btc] = await Promise.all(["ETHUSDT", "BNBUSDT", "POLUSDT", "BTCUSDT"].map(price));
    const usd = { ETH: eth, BNB: bnb, POL: pol };
    const list = await Promise.all([solanaFee().catch(() => null), ...EVM.map((n) => evmFee(n, usd[n.coin])), bitcoinFee(btc)]);
    const rows = list.filter(Boolean);
    if (!rows.length) throw new Error("no network answered");
    return { rows, at: Date.now() };
  });

/* ---------- the rupee, day by day ---------- */

// Official daily USD -> INR rates since 2017 (European Central Bank, through Frankfurter): [[day as yyyymmdd, rate], …]
export const rupeeDays = () =>
  memo("inr", 6 * 3600000, async () => {
    const to = new Date().toISOString().slice(0, 10);
    const j = await json(`https://api.frankfurter.dev/v1/2017-01-01..${to}?base=USD&symbols=INR`, { headers: { Accept: "application/json" } }, 15000);
    const days = Object.entries(j?.rates || {})
      .map(([d, r]) => [Number(d.replace(/-/g, "")), Number(r?.INR)])
      .filter(([d, r]) => d > 20160000 && r > 0)
      .sort((a, b) => a[0] - b[0]);
    if (days.length < 500) throw new Error("no rates");
    return { days, source: "European Central Bank" };
  });

/* ---------- a coin's own page of details ---------- */

export async function coinMeta(mintStr) {
  const mint = String(mintStr || "").trim();
  if (!MINT_RE.test(mint)) throw new Error("That isn't a Solana coin address.");
  return memo(`meta:${mint}`, 600000, async () => {
    const m = await withRpc((c) => readMetadata(c, new PublicKey(mint)));
    if (!m?.uri) return { mint, json: null };
    const r = await publicFetch(m.uri.replace(/^ipfs:\/\//, "https://gateway.pinata.cloud/ipfs/"), { signal: AbortSignal.timeout(9000), headers: { Accept: "application/json" } });
    if (!r.ok) return { mint, json: null };
    return { mint, json: JSON.parse((await bytesOf(r, 200000)).toString("utf8")) };
  });
}
