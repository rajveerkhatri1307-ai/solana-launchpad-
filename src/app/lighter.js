// Futures on Lighter (zk-rollup exchange on Ethereum) from the visitor's own EVM wallet. The site never holds funds and adds
// no fee: accounts are Lighter's free Standard tier (0% maker / 0% taker), and the integrator fields of every order are 0.
//
// - Market data: Lighter's REST API (orderBookDetails, candles, recentTrades) + its WebSocket (market_stats/all, order_book,
//   trade, candle, account_all). Standard accounts get only 60 REST requests a minute per IP, so live data comes over the stream.
// - Signing: Lighter's official signer (lighter-go v1.0.16 compiled to WebAssembly, /lighter/*), loaded only when needed.
// - Trading key: an ECDSA API key made in this browser (GenerateAPIKey), registered once with the wallet's personal_sign
//   (ChangeECDSAPubKey). It can trade and withdraw only to the wallet's own address; it can't send funds elsewhere.
//   Stored encrypted (AES-GCM, non-extractable WebCrypto key in IndexedDB), never sent to our server.
// - Deposits: USDC on Arbitrum or Base to the wallet's Lighter deposit address (Circle CCTP, min 5 USDC, ~15-20 min).

export const LT_API = "https://mainnet.zklighter.elliot.ai";
export const LT_WS = "wss://mainnet.zklighter.elliot.ai/stream?readonly=true";
export const LT_CHAIN_ID = 304; // Lighter mainnet
export const LT_KEY_INDEX = 141; // our app's API key slot (4-254 are free for apps)
export const LT_USDC = 3; // asset index of USDC (assetDetails)
export const MIN_DEPOSIT = 5;
export const MIN_WITHDRAW = 1;
export const MARKET_SLIPPAGE = 0.02; // market orders: worst price 2% past the best bid/ask (the rest is cancelled)
export const CLOSE_SLIPPAGE = 0.03;
export const TPSL_SLIPPAGE = 0.05; // TP/SL triggers: worst fill 5% past the trigger
export const ORDER_DAYS = 28;

export const DEPOSIT_CHAINS = [
  { id: 8453, name: "Base", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }, // first: Phantom supports Base, not Arbitrum
  { id: 42161, name: "Arbitrum", usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
];

// Lighter's own market groups (strategy_index)
export const LT_GROUPS = [
  { id: "crypto", label: "Crypto", s: 2 },
  { id: "commodities", label: "Gold & commodities", s: 3 },
  { id: "forex", label: "Forex", s: 4 },
  { id: "stocks", label: "US stocks & indices", s: 5 },
  { id: "asia", label: "Asian stocks", s: 6 },
  { id: "other", label: "Pre-IPO & more", s: 7 },
];
const GROUP_OF = Object.fromEntries(LT_GROUPS.map((g) => [g.s, g.id]));
const NAMES = {
  XAU: "Gold · XAU/USD", XAG: "Silver · XAG/USD", XPT: "Platinum · XPT/USD", XPD: "Palladium · XPD/USD", XCU: "Copper",
  WTI: "WTI crude oil", BRENTOIL: "Brent crude oil", NATGAS: "Natural gas", H100: "Nvidia H100 GPU rent", PAXG: "PAX Gold (gold token)",
  US100: "Nasdaq-100", US500: "S&P 500", SPY: "S&P 500 ETF", QQQ: "Nasdaq-100 ETF", IWM: "Russell 2000 ETF", US10Y: "US 10-year yield",
  EURUSD: "Euro / US dollar", GBPUSD: "Pound / US dollar", AUDUSD: "Australian dollar / US dollar", NZDUSD: "NZ dollar / US dollar",
  USDJPY: "US dollar / yen", USDCHF: "US dollar / Swiss franc", USDCAD: "US dollar / Canadian dollar", USDKRW: "US dollar / won",
  BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", HYPE: "Hyperliquid", XRP: "XRP", BNB: "BNB", DOGE: "Dogecoin",
  NVDA: "Nvidia", AAPL: "Apple", TSLA: "Tesla", MSFT: "Microsoft", GOOGL: "Alphabet", AMZN: "Amazon", META: "Meta", AMD: "AMD",
  OPENAI: "OpenAI (pre-IPO)", ANT: "Anthropic (pre-IPO)", SPCX: "SpaceX (pre-IPO)",
};
export const isCommodity = (m) => m?.group === "commodities";

// ---- numbers ----
const pow10 = (d) => 10 ** d;
// to Lighter's integer units; rounding goes the safe way for the order (up = never sell/buy at a worse price than asked)
export function toInt(x, dec, mode = "round") {
  const v = Number(x) * pow10(dec);
  const r = mode === "floor" ? Math.floor(v + 1e-9) : mode === "ceil" ? Math.ceil(v - 1e-9) : Math.round(v);
  if (!Number.isSafeInteger(r) || r < 0) throw new Error("That number is out of range.");
  return r;
}
export const fromInt = (n, dec) => Number(n) / pow10(dec);
export const roundSize = (m, size) => Math.floor(Number(size) * pow10(m.szDec) + 1e-9) / pow10(m.szDec);
export const roundPx = (m, p, mode = "round") => fromInt(toInt(p, m.pxDec, mode), m.pxDec);

async function getJson(path, opts) {
  const r = await fetch(LT_API + path, { cache: "no-store", ...opts });
  const t = await r.text();
  let j = null;
  try {
    j = JSON.parse(t);
  } catch {}
  if (!r.ok && !j) throw new Error(r.status === 429 ? "Lighter is busy (too many requests). Wait a few seconds." : `Lighter answered ${r.status}.`);
  return j || {};
}

// ---- markets ----
export function normMarket(m) {
  const imf = Number(m.min_initial_margin_fraction) || 0;
  return {
    id: m.market_id,
    sym: m.symbol,
    name: NAMES[m.symbol] || "",
    group: GROUP_OF[m.strategy_index] || "other",
    szDec: Number(m.size_decimals ?? m.supported_size_decimals) || 0,
    pxDec: Number(m.price_decimals ?? m.supported_price_decimals) || 0,
    minBase: Number(m.min_base_amount) || 0,
    minQuote: Number(m.min_quote_amount) || 10,
    maxLev: imf > 0 ? Math.floor(10000 / imf) : 1,
    defLev: Number(m.default_initial_margin_fraction) > 0 ? Math.floor(10000 / Number(m.default_initial_margin_fraction)) : 3,
    mmf: (Number(m.maintenance_margin_fraction) || 0) / 10000,
    takerFee: Number(m.taker_fee) || 0, // percent, Standard accounts
    makerFee: Number(m.maker_fee) || 0,
    mark: Number(m.mark_price) || 0,
    index: Number(m.index_price) || 0,
    last: Number(m.last_trade_price) || 0,
    vol: Number(m.daily_quote_token_volume) || 0,
    change: Number.isFinite(Number(m.daily_price_change)) ? Number(m.daily_price_change) : null,
    high: Number(m.daily_price_high) || 0,
    low: Number(m.daily_price_low) || 0,
    oi: Number(m.open_interest_usd) || 0,
    funding: null, // % per hour, from the stream
    status: m.status,
  };
}
export async function ltMarkets() {
  const j = await getJson("/api/v1/orderBookDetails");
  // Lighter's docs: a market with a multiplier shows display prices/sizes that differ from the wire values (the most common
  // pricing bug). All markets use 1 today; one that changes is left out rather than shown or traded at the wrong price.
  const one = (v) => v == null || Number(v) === 1;
  const list = (j.order_book_details || []).filter((m) => m.status === "active" && m.market_type === "perp" && !m.market_config?.hidden && !m.is_frozen && one(m.multiplier) && one(m.quote_multiplier));
  return list.map(normMarket).sort((a, b) => b.vol - a.vol);
}
// a market_stats message (full or partial) applied to a market
export function applyStats(m, s) {
  if (!m || !s) return m;
  const n = (k) => (s[k] != null && Number.isFinite(Number(s[k])) ? Number(s[k]) : null);
  const out = { ...m };
  const set = (key, v) => v != null && (out[key] = v);
  set("mark", n("mark_price"));
  set("index", n("index_price"));
  set("last", n("last_trade_price"));
  set("vol", n("daily_quote_token_volume"));
  set("change", n("daily_price_change"));
  set("high", n("daily_price_high"));
  set("low", n("daily_price_low"));
  set("oi", n("open_interest_usd"));
  set("funding", n("current_funding_rate") ?? n("funding_rate"));
  set("bid", n("best_bid_price"));
  set("ask", n("best_ask_price"));
  set("mid", n("mid_price"));
  if (s.funding_timestamp) out.fundingAt = Number(s.funding_timestamp);
  return out;
}

// ---- candles / trades / book ----
export const LT_INTERVALS = ["1m", "5m", "15m", "30m", "1h", "4h", "12h", "1d"];
const RES_MS = { "1m": 60e3, "5m": 300e3, "15m": 900e3, "30m": 1800e3, "1h": 3600e3, "4h": 14400e3, "12h": 43200e3, "1d": 86400e3 };
export function normCandle(k) {
  const c = Number(k.c) || 0;
  return { time: Math.floor(Number(k.t) / 1000), open: Number(k.o) || c, high: Number(k.h) || c, low: Number(k.l) || c, close: c, volume: Number(k.V) || 0 };
}
// Lighter returns at most 500 candles a call; pass endMs to read the page before a time (older history)
export async function ltCandles(marketId, res, count = 500, endMs = 0) {
  const end = endMs > 0 ? endMs : Date.now();
  const start = end - RES_MS[res] * count;
  const j = await getJson(`/api/v1/candles?market_id=${marketId}&resolution=${res}&start_timestamp=${start}&end_timestamp=${end}&count_back=${count}`);
  return (j.c || []).map(normCandle).filter((c) => c.close > 0).sort((a, b) => a.time - b.time);
}
export function normTrade(t) {
  // the taker side: if the maker was the ask, the taker bought
  return { id: t.trade_id_str || String(t.trade_id), px: Number(t.price), sz: Number(t.size), usd: Number(t.usd_amount), buy: t.is_maker_ask === true, time: Number(t.timestamp), liq: t.type === "liquidation" };
}
export async function ltRecentTrades(marketId, limit = 40) {
  const j = await getJson(`/api/v1/recentTrades?market_id=${marketId}&limit=${limit}`);
  return (j.trades || []).map(normTrade).sort((a, b) => b.time - a.time);
}
// order book: a map price → size, kept from the stream's snapshot + updates (size 0 removes a level)
export function bookApply(book, msg, reset) {
  const next = reset ? { asks: new Map(), bids: new Map() } : { asks: new Map(book?.asks || []), bids: new Map(book?.bids || []) };
  for (const side of ["asks", "bids"]) {
    for (const l of msg?.[side] || []) {
      const sz = Number(l.size);
      if (sz > 0) next[side].set(l.price, sz);
      else next[side].delete(l.price);
    }
  }
  return next;
}
export function bookLevels(book, n = 14, step = 0) {
  if (!book) return { asks: [], bids: [] };
  const group = (entries, isAsk) => {
    const out = new Map();
    for (const [p, s] of entries) {
      const px = Number(p);
      const k = step > 0 ? (isAsk ? Math.ceil(px / step - 1e-9) * step : Math.floor(px / step + 1e-9) * step) : px;
      out.set(k, (out.get(k) || 0) + s);
    }
    return [...out.entries()].map(([px, sz]) => ({ px, sz }));
  };
  const asks = group(book.asks, true).sort((a, b) => a.px - b.px).slice(0, n);
  const bids = group(book.bids, false).sort((a, b) => b.px - a.px).slice(0, n);
  return { asks, bids };
}

// ---- one shared WebSocket for every public channel ----
let sock = null;
const subs = new Map(); // channel → Set(handler)
let sockRetry = null;
function sockSend(o) {
  try {
    if (sock && sock.readyState === 1) sock.send(JSON.stringify(o));
  } catch {}
}
function sockOpen() {
  if (typeof window === "undefined" || sock) return;
  try {
    sock = new WebSocket(LT_WS);
  } catch {
    sock = null;
    return;
  }
  let ping = null;
  const me = sock;
  sockLast = Date.now();
  sock.onopen = () => {
    sockLast = Date.now();
    for (const ch of subs.keys()) sockSend(subMsg(ch));
    ping = setInterval(() => {
      sockSend({ type: "ping" });
      // a socket can stay "open" but silent (laptop sleep, Wi-Fi change, background tab): market_stats alone
      // sends several messages a second, so 25 s of silence means it's dead: drop it and reconnect
      if (sock === me && Date.now() - sockLast > 25000) sockKick();
    }, 10000);
    if (sockOpenedBefore) for (const hs of subs.values()) for (const h of hs) h({ type: "reopened" });
    sockOpenedBefore = true;
  };
  sock.onmessage = (e) => {
    sockLast = Date.now();
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    const ch = String(m.channel || "").replace(/:/g, "/");
    const hs = subs.get(ch);
    if (hs) for (const h of hs) h(m);
  };
  sock.onclose = () => {
    clearInterval(ping);
    if (sock !== me) return;
    sock = null;
    for (const hs of subs.values()) for (const h of hs) h({ type: "closed" });
    clearTimeout(sockRetry);
    if (subs.size) sockRetry = setTimeout(sockOpen, 3000);
  };
}
let sockLast = 0;
let sockOpenedBefore = false;
// close a dead/stale socket; onclose reconnects (and handlers refill what they missed on "reopened")
function sockKick() {
  const s = sock;
  if (!s) return;
  try {
    s.close();
  } catch {}
  if (s.onclose) s.onclose();
  s.onclose = null;
}
if (typeof window !== "undefined") {
  const wake = () => {
    if (!subs.size) return;
    if (!sock) return sockOpen();
    if (Date.now() - sockLast > 8000) sockKick();
  };
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wake());
}
function subMsg(ch) {
  const o = { type: "subscribe", channel: ch };
  if (ch === "market_stats/all") o.partial = true;
  return o;
}
// subscribe(channel, handler) → unsubscribe(). The handler gets { type: "closed" } when the stream drops (it reconnects by itself).
export function ltSubscribe(channel, handler) {
  if (!subs.has(channel)) {
    subs.set(channel, new Set());
    sockSend(subMsg(channel));
  }
  subs.get(channel).add(handler);
  sockOpen();
  return () => {
    const hs = subs.get(channel);
    if (!hs) return;
    hs.delete(handler);
    if (!hs.size) {
      subs.delete(channel);
      sockSend({ type: "unsubscribe", channel });
    }
    if (!subs.size) {
      clearTimeout(sockRetry);
      try {
        sock && (sock.onclose = null, sock.close());
      } catch {}
      sock = null;
    }
  };
}
export const ltStreamUp = () => Boolean(sock && sock.readyState === 1);

// ---- account ----
export async function ltAccountIndex(l1) {
  const j = await getJson(`/api/v1/accountsByL1Address?l1_address=${encodeURIComponent(l1)}`);
  if (j.code === 21100) return null; // no Lighter account yet: the first deposit makes one
  if (j.code !== 200) throw new Error(j.message || "Lighter couldn't look up this wallet.");
  const master = (j.sub_accounts || []).find((a) => a.account_type === 0);
  return master ? master.index : null;
}
export function normPosition(p, m) {
  const size = Number(p.position) * (Number(p.sign) < 0 ? -1 : 1);
  return {
    marketId: p.market_id,
    sym: p.symbol,
    size,
    isLong: size > 0,
    entry: Number(p.avg_entry_price) || 0,
    value: Number(p.position_value) || 0,
    upnl: Number(p.unrealized_pnl) || 0,
    rpnl: Number(p.realized_pnl) || 0,
    liq: Number(p.liquidation_price) || 0,
    lev: Number(p.initial_margin_fraction) > 0 ? Math.round(100 / Number(p.initial_margin_fraction)) : m?.defLev || 0,
    isolated: Number(p.margin_mode) === 1,
    margin: Number(p.allocated_margin) || 0,
    funding: Number(p.total_funding_paid_out) || 0,
    openOrders: Number(p.open_order_count) || 0,
  };
}
export async function ltAccount(index) {
  const j = await getJson(`/api/v1/account?by=index&value=${index}`);
  const a = (j.accounts || [])[0];
  if (!a) throw new Error("Lighter couldn't read this account.");
  const positions = (a.positions || []).filter((p) => Number(p.position) !== 0).map((p) => normPosition(p));
  const settings = Object.fromEntries((a.positions || []).map((p) => [p.market_id, { lev: Number(p.initial_margin_fraction) > 0 ? Math.round(100 / Number(p.initial_margin_fraction)) : 0, isolated: Number(p.margin_mode) === 1 }]));
  return {
    index: a.index,
    collateral: Number(a.collateral) || 0,
    available: Number(a.available_balance) || 0,
    value: Number(a.total_asset_value) || 0,
    crossValue: Number(a.cross_asset_value) || 0,
    imr: Number(a.cross_initial_margin_requirement) || 0,
    mmr: Number(a.cross_maintenance_margin_requirement) || 0,
    tier: Number(a.account_trading_mode), // Lighter's account tier code
    openOrders: Number(a.total_order_count) || 0,
    positions,
    settings,
  };
}
export async function ltPositionFunding(index, limit = 100) {
  const j = await getJson(`/api/v1/positionFunding?account_index=${index}&limit=${limit}`);
  return j.position_fundings || [];
}
export async function ltWithdrawDelay() {
  const j = await getJson("/api/v1/withdrawalDelay");
  return Number(j.seconds) || 0;
}

// ---- deposit: the wallet's own Lighter deposit address on Arbitrum/Base (Circle CCTP) ----
const intentCache = {};
export async function ltDepositAddress(chainId, l1) {
  const k = `${chainId}:${l1.toLowerCase()}`;
  if (intentCache[k]) return intentCache[k];
  try {
    const s = localStorage.getItem("pr_lt_dep_v1:" + k);
    if (s) return (intentCache[k] = s);
  } catch {}
  const body = new URLSearchParams({ chain_id: String(chainId), from_addr: l1, amount: "0", is_external_deposit: "true" });
  const j = await getJson("/api/v1/createIntentAddress", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const a = j.intent_address;
  if (j.code !== 200 || !/^0x[0-9a-fA-F]{40}$/.test(a || "")) throw new Error(j.message || "Lighter didn't give a deposit address. Try again.");
  try {
    localStorage.setItem("pr_lt_dep_v1:" + k, a);
  } catch {}
  return (intentCache[k] = a);
}
export function usdcTransferTx(from, usdc, to, amount) {
  const units = BigInt(Math.floor(Number(amount) * 1e6 + 1e-6));
  const data = "0xa9059cbb" + to.toLowerCase().replace(/^0x/, "").padStart(64, "0") + units.toString(16).padStart(64, "0");
  return { from, to: usdc, data, value: "0x0" };
}

// ---- the official signer (WebAssembly), loaded on first use ----
let signerP = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function loadSigner() {
  if (signerP) return signerP;
  signerP = (async () => {
    if (typeof window === "undefined") throw new Error("The signer runs in the browser.");
    if (!window.Go) {
      await new Promise((res, rej) => {
        const s = document.createElement("script");
        s.src = "/lighter/wasm_exec.js";
        s.onload = res;
        s.onerror = () => rej(new Error("Couldn't load Lighter's signer. Check your connection."));
        document.head.appendChild(s);
      });
    }
    const r = await fetch("/lighter/lighter-signer.wasm.gz");
    if (!r.ok) throw new Error("Couldn't load Lighter's signer.");
    let bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      // gzip file (served as-is): unpack in the browser
      const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      bytes = new Uint8Array(await new Response(ds).arrayBuffer());
    }
    if (!(bytes[0] === 0 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d)) throw new Error("Lighter's signer file is damaged.");
    const go = new window.Go();
    const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
    go.run(instance); // keeps running; the signer's functions are set on window
    for (let i = 0; i < 100 && typeof window.SignCreateOrder !== "function"; i++) await sleep(20);
    if (typeof window.SignCreateOrder !== "function") throw new Error("Lighter's signer didn't start.");
    return window;
  })();
  signerP.catch(() => (signerP = null));
  return signerP;
}
function check(r) {
  if (!r || typeof r !== "object") throw new Error("Lighter's signer gave no answer.");
  if (r.error) throw new Error(String(r.error));
  return r;
}

// ---- the trading key, encrypted at rest in this browser ----
const KEY_PREFIX = "pr_lt_key_v1:";
function idb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open("pr_lt_v1", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("k");
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function wrapKey() {
  const db = await idb();
  const get = () => new Promise((res, rej) => {
    const t = db.transaction("k", "readonly").objectStore("k").get("aes");
    t.onsuccess = () => res(t.result || null);
    t.onerror = () => rej(t.error);
  });
  let k = await get();
  if (!k) {
    k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await new Promise((res, rej) => {
      const t = db.transaction("k", "readwrite").objectStore("k").put(k, "aes");
      t.onsuccess = res;
      t.onerror = () => rej(t.error);
    });
  }
  return k;
}
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function saveKey(l1, rec) {
  const k = await wrapKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(rec.pk)));
  localStorage.setItem(KEY_PREFIX + l1.toLowerCase(), JSON.stringify({ iv: b64(iv), ct: b64(ct), pub: rec.pub, ki: rec.ki, ai: rec.ai, at: Date.now() }));
}
export function savedKeyInfo(l1) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY_PREFIX + String(l1).toLowerCase()) || "null");
    return s && s.ct ? s : null;
  } catch {
    return null;
  }
}
export function forgetKey(l1) {
  try {
    localStorage.removeItem(KEY_PREFIX + String(l1).toLowerCase());
  } catch {}
}
const clients = new Set();
// a signer client for this wallet's saved key (or null)
export async function ltClient(l1) {
  const s = savedKeyInfo(l1);
  if (!s) return null;
  const tag = `${s.ki}:${s.ai}`;
  const w = await loadSigner();
  if (!clients.has(tag)) {
    let pk;
    try {
      const k = await wrapKey();
      pk = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv) }, k, unb64(s.ct)));
    } catch {
      forgetKey(l1);
      return null;
    }
    check(w.CreateClient("", pk, LT_CHAIN_ID, s.ki, s.ai));
    clients.add(tag);
  }
  return { ki: s.ki, ai: s.ai, pub: s.pub, w };
}

async function apiKeyEntry(ai, ki) {
  const j = await getJson(`/api/v1/apikeys?account_index=${ai}&api_key_index=${ki}`);
  return (j.api_keys || []).find((k) => Number(k.api_key_index) === ki) || null;
}
async function nextNonce(ai, ki) {
  const j = await getJson(`/api/v1/nextNonce?account_index=${ai}&api_key_index=${ki}`);
  if (j.code !== 200 || !Number.isFinite(Number(j.nonce))) throw new Error(j.message || "Lighter didn't give a nonce.");
  return Number(j.nonce);
}
const nonces = {};
async function takeNonce(c) {
  const k = `${c.ai}:${c.ki}`;
  if (nonces[k] == null) nonces[k] = await nextNonce(c.ai, c.ki);
  return nonces[k]++;
}
const dropNonce = (c) => delete nonces[`${c.ai}:${c.ki}`];

export function plainLt(msg) {
  const m = String(msg || "");
  if (/user rejected|denied|4001/i.test(m)) return "You cancelled in your wallet.";
  if (/21733|fat.?finger/i.test(m)) return "That price is too far from the market (Lighter allows limit prices within 5%).";
  if (/52001|restrict/i.test(m)) return "Lighter doesn't allow this wallet or region to trade.";
  if (/52002/i.test(m)) return "Lighter's free-account trading limit was reached for now. Try again later.";
  if (/not enough|insufficient|margin/i.test(m)) return "Not enough free margin on Lighter for this order.";
  if (/429|too many/i.test(m)) return "Lighter is busy (too many requests). Wait a few seconds and try again.";
  return m.slice(0, 220) || "Something went wrong.";
}

async function sendTx(tx) {
  const body = new URLSearchParams({ tx_type: String(tx.txType), tx_info: tx.txInfo });
  const j = await getJson("/api/v1/sendTx", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (j.code !== 200) {
    const e = new Error(j.message || `Lighter refused it (${j.code}).`);
    e.code = j.code;
    throw e;
  }
  return { hash: j.tx_hash || tx.txHash };
}
// sign (with a fresh nonce) and send; a nonce clash is retried once with Lighter's current nonce
async function signSend(c, signFn) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const nonce = await takeNonce(c);
    const tx = check(signFn(nonce));
    try {
      return await sendTx(tx);
    } catch (e) {
      dropNonce(c);
      if (attempt === 0 && /nonce/i.test(String(e.message))) continue;
      throw e;
    }
  }
}

// One-time setup for a wallet that has a Lighter account: make a key here and register it with one wallet signature.
// keep = false switches trading off: a fresh key replaces ours on Lighter and is thrown away at once, so a copy of the old
// key (another device, a leak) stops working immediately (Lighter's Nov 2026 incident was a leaked trader API key).
export async function enableTrading(provider, l1, ai, keep = true) {
  const w = await loadSigner();
  const before = await apiKeyEntry(ai, LT_KEY_INDEX).catch(() => null);
  const { privateKey, publicKey } = check(w.GenerateAPIKey());
  check(w.CreateClient("", privateKey, LT_CHAIN_ID, LT_KEY_INDEX, ai));
  const nonce = await nextNonce(ai, LT_KEY_INDEX);
  const tx = check(w.SignChangeECDSAPubKey(publicKey, 0, nonce, LT_KEY_INDEX, ai));
  if (!tx.messageToSign) throw new Error("Lighter's signer gave no message to sign.");
  const hexMsg = "0x" + [...new TextEncoder().encode(tx.messageToSign)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const sig = await provider.request({ method: "personal_sign", params: [hexMsg, l1] });
  const info = JSON.parse(tx.txInfo);
  info.L1Sig = sig;
  await sendTx({ txType: tx.txType, txInfo: JSON.stringify(info) });
  // wait until Lighter has registered the new key (its entry at our index changes)
  const t0 = Date.now();
  for (;;) {
    await sleep(1500);
    const now = await apiKeyEntry(ai, LT_KEY_INDEX).catch(() => null);
    if (now && now.public_key && (!before || now.public_key !== before.public_key || Number(now.nonce) !== Number(before.nonce))) break;
    if (Date.now() - t0 > 45000) throw new Error("Lighter hasn't confirmed the trading key yet. Try again in a minute.");
  }
  dropNonce({ ai, ki: LT_KEY_INDEX });
  if (!keep) {
    forgetKey(l1);
    clients.delete(`${LT_KEY_INDEX}:${ai}`);
    return true;
  }
  await saveKey(l1, { pk: privateKey, pub: publicKey, ki: LT_KEY_INDEX, ai });
  clients.add(`${LT_KEY_INDEX}:${ai}`);
  return true;
}
export const disableTrading = (provider, l1, ai) => enableTrading(provider, l1, ai, false);
// is the saved key still the one Lighter has at our index?
export async function keyStillActive(l1) {
  const s = savedKeyInfo(l1);
  if (!s) return false;
  try {
    const c = await ltClient(l1);
    if (!c) return false;
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const { authToken } = check(c.w.CreateAuthToken(deadline, c.ki, c.ai));
    const j = await getJson(`/api/v1/accountLimits?account_index=${c.ai}`, { headers: { Authorization: authToken } });
    return j.code === 200;
  } catch {
    return false;
  }
}
export async function authToken(l1, seconds = 3600) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  return check(c.w.CreateAuthToken(Math.floor(Date.now() / 1000) + seconds, c.ki, c.ai)).authToken;
}
export async function ltActiveOrders(l1, ai) {
  const tok = await authToken(l1);
  const j = await getJson(`/api/v1/accountActiveOrders?account_index=${ai}`, { headers: { Authorization: tok } });
  return j.orders || [];
}
export async function ltOrderHistory(l1, ai, limit = 100) {
  const tok = await authToken(l1);
  const j = await getJson(`/api/v1/accountInactiveOrders?account_index=${ai}&limit=${limit}`, { headers: { Authorization: tok } });
  return j.orders || [];
}

// Deposits and withdrawals of the account, newest first: { kind, id, amount, time (ms), status, type }
export async function ltTransfers(l1, ai) {
  const tok = await authToken(l1);
  const h = { headers: { Authorization: tok } };
  const [d, w] = await Promise.all([
    getJson(`/api/v1/deposit/history?account_index=${ai}&l1_address=${l1}&filter=all`, h).catch(() => null),
    getJson(`/api/v1/withdraw/history?account_index=${ai}&filter=all`, h).catch(() => null),
  ]);
  if (!d && !w) throw new Error("Lighter isn't answering right now.");
  const ms = (t) => {
    const n = Number(t) || 0;
    return n < 1e12 ? n * 1000 : n;
  };
  return [
    ...((d && d.deposits) || []).map((x) => ({ kind: "deposit", id: "d" + x.id, amount: Number(x.amount), time: ms(x.timestamp), status: x.status })),
    ...((w && w.withdraws) || []).map((x) => ({ kind: "withdraw", id: "w" + x.id, amount: Number(x.amount), time: ms(x.timestamp), status: x.status, type: x.type })),
  ].sort((a, b) => b.time - a.time);
}

// ---- orders (integrator account/fees always 0: no site fee) ----
const ORDER = { LIMIT: 0, MARKET: 1, SL: 2, SL_LIMIT: 3, TP: 4, TP_LIMIT: 5 };
const TIF = { IOC: 0, GTT: 1, POST: 2 };
const expiryMs = () => Date.now() + ORDER_DAYS * 86400e3;
let lastCoi = 0;
const clientOrderIndex = () => {
  // unique per account across markets (uint48): milliseconds, never repeated
  lastCoi = Math.max(lastCoi + 1, Date.now());
  return lastCoi % 2 ** 48;
};
function orderArgs(o) {
  return [o.market, o.coi, o.base, o.price, o.isAsk ? 1 : 0, o.type, o.tif, o.reduce ? 1 : 0, o.trigger || 0, o.expiry, 0, 0, 0, 0, 0];
}
// A TP or SL trigger child: market order after the trigger, worst fill TPSL_SLIPPAGE past it
function tpslChild(m, { closeIsAsk, trigger, tp, base = 0, expiry }) {
  const worst = closeIsAsk ? trigger * (1 - TPSL_SLIPPAGE) : trigger * (1 + TPSL_SLIPPAGE);
  return { MarketIndex: m.id, ClientOrderIndex: 0, BaseAmount: base, Price: toInt(worst, m.pxDec, closeIsAsk ? "floor" : "ceil"), IsAsk: closeIsAsk ? 1 : 0, Type: tp ? ORDER.TP : ORDER.SL, TimeInForce: TIF.IOC, ReduceOnly: 1, TriggerPrice: toInt(trigger, m.pxDec), OrderExpiry: expiry };
}
// size checks: Lighter's minimums (base amount and $10 value)
export function sizeProblem(m, size, price) {
  if (!(size > 0)) return "Enter a size.";
  if (size < m.minBase) return `The smallest order on ${m.sym} is ${m.minBase} ${m.sym}.`;
  if (size * price < m.minQuote) return `The smallest order on Lighter is $${m.minQuote} (position value).`;
  return "";
}

// Place an order. kind: market | limit | stopMarket | stopLimit. Optional tp/sl prices attach to the entry (one grouped tx).
export async function placeOrder(l1, m, { isLong, size, kind, price, trigger, postOnly, reduceOnly, tp, sl, ref }) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  const isAsk = !isLong;
  const base = toInt(roundSize(m, size), m.szDec, "floor");
  if (!(base > 0)) throw new Error("The size is too small.");
  const coi = clientOrderIndex();
  let parent;
  if (kind === "market") {
    const worst = isLong ? price * (1 + MARKET_SLIPPAGE) : price * (1 - MARKET_SLIPPAGE);
    parent = { market: m.id, coi, base, price: toInt(worst, m.pxDec, isLong ? "ceil" : "floor"), isAsk, type: ORDER.MARKET, tif: TIF.IOC, reduce: reduceOnly, expiry: 0 };
  } else if (kind === "limit") {
    parent = { market: m.id, coi, base, price: toInt(price, m.pxDec), isAsk, type: ORDER.LIMIT, tif: postOnly ? TIF.POST : TIF.GTT, reduce: reduceOnly, expiry: expiryMs() };
  } else {
    // stop orders: a buy above the mark / sell below it is a stop-loss type; otherwise take-profit type (Lighter's trigger rules)
    const above = trigger > ref;
    const slType = isLong ? above : !above;
    const limitKind = kind === "stopLimit";
    const worst = limitKind ? price : isLong ? trigger * (1 + TPSL_SLIPPAGE) : trigger * (1 - TPSL_SLIPPAGE);
    parent = {
      market: m.id, coi, base, price: toInt(worst, m.pxDec, limitKind ? "round" : isLong ? "ceil" : "floor"), isAsk,
      type: limitKind ? (slType ? ORDER.SL_LIMIT : ORDER.TP_LIMIT) : slType ? ORDER.SL : ORDER.TP,
      tif: limitKind ? TIF.GTT : TIF.IOC, reduce: reduceOnly, trigger: toInt(trigger, m.pxDec), expiry: expiryMs(),
    };
  }
  const kids = [];
  if ((tp || sl) && (kind === "market" || kind === "limit") && !reduceOnly) {
    const expiry = parent.expiry || expiryMs();
    if (sl) kids.push(tpslChild(m, { closeIsAsk: !isAsk, trigger: sl, tp: false, expiry }));
    if (tp) kids.push(tpslChild(m, { closeIsAsk: !isAsk, trigger: tp, tp: true, expiry }));
  }
  if (!kids.length) return { ...(await signSend(c, (nonce) => c.w.SignCreateOrder(...orderArgs(parent), 0, nonce, c.ki, c.ai))), coi };
  const parentObj = { MarketIndex: parent.market, ClientOrderIndex: parent.coi, BaseAmount: parent.base, Price: parent.price, IsAsk: parent.isAsk ? 1 : 0, Type: parent.type, TimeInForce: parent.tif, ReduceOnly: parent.reduce ? 1 : 0, TriggerPrice: 0, OrderExpiry: parent.expiry };
  const grouping = kids.length === 2 ? 3 : 1; // OTOCO with both, OTO with one
  return { ...(await signSend(c, (nonce) => c.w.SignCreateGroupedOrders(grouping, [parentObj, ...kids], 0, 0, 0, 0, 0, 0, nonce, c.ki, c.ai))), coi };
}
// What happened to an order we sent (Lighter accepts first, then executes): its record among the latest finished orders
export async function orderOutcome(l1, ai, coi) {
  const list = await ltOrderHistory(l1, ai, 20);
  return list.find((o) => String(o.client_order_index) === String(coi) || String(o.client_order_id) === String(coi)) || null;
}
const STATUS = {
  filled: "Filled.",
  "canceled-margin-not-allowed": "Not enough free margin, so Lighter cancelled it.",
  "canceled-too-much-slippage": "The price moved too far, so nothing was traded.",
  "canceled-not-enough-liquidity": "Not enough orders in the book at that price, so the rest was cancelled.",
  "canceled-post-only": "It would have traded at once, so Lighter cancelled the post-only order.",
  "canceled-reduce-only": "There was no position for it to reduce.",
  "canceled-position-not-allowed": "Lighter didn't allow this position (size or open-interest limit).",
  "canceled-self-trade": "It would have traded with your own order, so it was cancelled.",
  "canceled-expired": "It expired.",
  "canceled-invalid-balance": "Not enough balance.",
  "canceled-liquidation": "Cancelled by a liquidation.",
  canceled: "Cancelled.",
};
export const statusText = (st) => STATUS[st] || (String(st || "").startsWith("canceled") ? "Cancelled by Lighter." : "");
// TP/SL on an open position (reduce-only, its full size). Both → one OCO group; one → a single trigger order.
export async function setPositionTpsl(l1, m, pos, { tp, sl }) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  const base = toInt(Math.abs(pos.size), m.szDec, "floor");
  const closeIsAsk = pos.isLong;
  const expiry = expiryMs();
  const kids = [];
  if (sl) kids.push(tpslChild(m, { closeIsAsk, trigger: sl, tp: false, base, expiry }));
  if (tp) kids.push(tpslChild(m, { closeIsAsk, trigger: tp, tp: true, base, expiry }));
  if (!kids.length) return null;
  if (kids.length === 2) return signSend(c, (nonce) => c.w.SignCreateGroupedOrders(2, kids, 0, 0, 0, 0, 0, 0, nonce, c.ki, c.ai));
  const k = kids[0];
  return signSend(c, (nonce) => c.w.SignCreateOrder(k.MarketIndex, clientOrderIndex(), k.BaseAmount, k.Price, k.IsAsk, k.Type, k.TimeInForce, 1, k.TriggerPrice, k.OrderExpiry, 0, 0, 0, 0, 0, 0, nonce, c.ki, c.ai));
}
// Close a position at market (reduce-only, worst price CLOSE_SLIPPAGE past the best price)
export async function closePosition(l1, m, pos, ref) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  const isAsk = pos.isLong;
  const base = toInt(Math.abs(pos.size), m.szDec, "floor");
  const worst = isAsk ? ref * (1 - CLOSE_SLIPPAGE) : ref * (1 + CLOSE_SLIPPAGE);
  const o = { market: m.id, coi: clientOrderIndex(), base, price: toInt(worst, m.pxDec, isAsk ? "floor" : "ceil"), isAsk, type: ORDER.MARKET, tif: TIF.IOC, reduce: true, expiry: 0 };
  return signSend(c, (nonce) => c.w.SignCreateOrder(...orderArgs(o), 0, nonce, c.ki, c.ai));
}
// an order's id for cancelling: Lighter's order index, or our client index when the order index is too big for JavaScript
export function orderRef(o) {
  for (const v of [o?.order_id, o?.order_index, o?.client_order_id, o?.client_order_index]) {
    const n = Number(v);
    if (v != null && String(v) !== "" && Number.isSafeInteger(n) && n > 0 && String(n) === String(v)) return n;
  }
  return 0;
}
export async function cancelOrder(l1, order) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  const ref = orderRef(order);
  if (!ref) throw new Error("This order can't be cancelled here. Use Cancel all.");
  return signSend(c, (nonce) => c.w.SignCancelOrder(Number(order.market_index ?? order.market_id), ref, 0, nonce, c.ki, c.ai));
}
export async function cancelAll(l1) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  return signSend(c, (nonce) => c.w.SignCancelAllOrders(0, 0, 255, 0, nonce, c.ki, c.ai));
}
export async function setLeverage(l1, m, lev, isolated) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  const L = Math.max(1, Math.min(m.maxLev, Math.round(lev)));
  return signSend(c, (nonce) => c.w.SignUpdateLeverage(m.id, Math.floor(10000 / L), isolated ? 1 : 0, 0, nonce, c.ki, c.ai)); // as the SDK: int(10000 / leverage)
}
export async function updateMargin(l1, m, usdcAmount, add) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  return signSend(c, (nonce) => c.w.SignUpdateMargin(m.id, toInt(usdcAmount, 6, "floor"), add ? 1 : 0, 0, nonce, c.ki, c.ai));
}
// Withdraw USDC to the wallet's own address on Ethereum (Lighter's secure withdrawal; it settles through Ethereum)
export async function withdraw(l1, amount) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  return signSend(c, (nonce) => c.w.SignWithdraw(LT_USDC, 0, toInt(amount, 6, "floor"), 0, nonce, c.ki, c.ai));
}

// Fast withdrawal (Lighter's liquidity pool; USDC only, min 4): a transfer to the pool account with the destination address in the memo,
// signed by the trading key AND the wallet (personal_sign, free). Pays out on Ethereum in minutes instead of ~27. As withdraw_fast.py in lighter-python.
export const MIN_FAST_WITHDRAW = 4;
export async function fastWithdrawInfo(l1) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  const h = { headers: { Authorization: await authToken(l1) } };
  const info = await getJson(`/api/v1/fastwithdraw/info?account_index=${c.ai}`, h);
  if (info.code !== 200 || info.to_account_index == null) throw new Error(info.message || "Lighter's fast withdrawal isn't available right now.");
  const f = await getJson(`/api/v1/transferFeeInfo?account_index=${c.ai}&to_account_index=${info.to_account_index}`, h);
  if (f.code != null && f.code !== 200) throw new Error(f.message || "Couldn't read Lighter's fee.");
  const fee = Number(f.transfer_fee_usdc);
  if (!Number.isInteger(fee) || fee < 0) throw new Error("Couldn't read Lighter's fee.");
  return { pool: Number(info.to_account_index), fee, feeUsdc: fee / 1e6, limit: info.withdraw_limit };
}
export async function fastWithdraw(provider, l1, amount, info, toAddr = l1) {
  const c = await ltClient(l1);
  if (!c) throw new Error("Enable trading first.");
  if (!/^0x[0-9a-fA-F]{40}$/.test(l1)) throw new Error("Bad wallet address.");
  if (!/^0x[0-9a-fA-F]{40}$/.test(toAddr || "") || /^0x0{40}$/i.test(toAddr)) throw new Error("That isn't a valid Ethereum address.");
  const to = toAddr.toLowerCase(); // the wallet's own address, or the user's exchange deposit address (the wallet signs it)
  const memo = "0x" + to.slice(2) + "00".repeat(12); // 20-byte address + 12 zero bytes
  const nonce = await takeNonce(c);
  try {
    const tx = check(c.w.SignTransfer(info.pool, LT_USDC, 0, 0, toInt(amount, 6, "floor"), info.fee, memo, 0, nonce, c.ki, c.ai));
    if (!tx.messageToSign) throw new Error("Lighter's signer gave no message to sign.");
    const hexMsg = "0x" + [...new TextEncoder().encode(tx.messageToSign)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const sig = await provider.request({ method: "personal_sign", params: [hexMsg, l1] });
    const txInfo = JSON.parse(tx.txInfo);
    txInfo.L1Sig = sig;
    const body = new URLSearchParams({ tx_info: JSON.stringify(txInfo), to_address: to });
    const j = await getJson("/api/v1/fastwithdraw", { method: "POST", headers: { Authorization: await authToken(l1), "Content-Type": "application/x-www-form-urlencoded" }, body });
    if (j.code !== 200) throw new Error(j.message || `Lighter refused the fast withdrawal (${j.code}).`);
    return { hash: j.tx_hash || tx.txHash };
  } catch (e) {
    dropNonce(c);
    throw e;
  }
}

// Liquidation estimate for a new position (cross, no other positions): price where equity hits maintenance margin
export function estLiq(m, isLong, entry, lev) {
  if (!(entry > 0) || !(lev > 0)) return 0;
  const side = isLong ? 1 : -1;
  const liq = entry * (1 - side / lev) / (1 - side * m.mmf);
  return liq > 0 ? liq : 0;
}
