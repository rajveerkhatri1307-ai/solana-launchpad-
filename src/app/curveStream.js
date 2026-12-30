"use client";

// Live pump.fun bonding curves in the visitor's own browser.
//
// One WebSocket to a public Solana RPC follows the curve account of every coin on screen that is still
// on its SOL bonding curve (accountSubscribe, commitment "confirmed": only states the network confirmed,
// never a trade that could still be dropped). Every trade changes the curve's reserves, so every
// notification is a real new state of the market: price = virtual SOL / virtual coins x SOL/USD, market
// cap = price x supply, liquidity = real SOL x 2. These are the same figures the server's price robot reads
// (api/priceBot.js), with the same SOL/USD, the moment the chain has them.
// Each state carries its slot: the per-second feed never lets an older state (a server answer read a
// moment earlier) replace a newer one, so the price and the small chart only ever move forward in time.
// Ticks reach the tables in batches (every 500 ms, 1 s on phones), the latest state of each coin.
import { browserEase } from "./speedWatch";
import { web3Now, loadWeb3 } from "./web3Later";
import { onFirstUse } from "./firstUse";
import { dropSafety } from "./coinSafety";

const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
// publicnode first (free, open to browsers); the site can name its own with NEXT_PUBLIC_SOLANA_WS_URL
const URLS = [process.env.NEXT_PUBLIC_SOLANA_WS_URL, "wss://solana-rpc.publicnode.com", "wss://api.mainnet-beta.solana.com"].filter(Boolean);
const MAX_FOLLOW = 40;
const KEEP_MS = 15000; // a coin that left the screen is still followed this long (scrolling back is instant)
const PING_MS = 30000;
// A server can keep the socket open (and answer the ping) while it stops answering account subscriptions:
// a socket on which none was confirmed within 10 s (or that refused 3) is left for the next server for 3 minutes; a single
// request left unanswered for 20 s is dropped and tried again a minute later
const CONFIRM_MS = 10000;
const NO_REPLY_MS = 20000;
const BAD_URL_MS = 180000;

// a new pump.fun curve's reserves (the same figures as api/curveState.js)
const INIT_REAL_TOK = 793100000;
const INIT_V_TOK = 1073000000;

const S = {
  noSell: new Set(), // curves this browser saw unable to pay sellers (hidden once)
  ws: null,
  open: false,
  urlIdx: 0,
  retry: 0,
  timer: null,
  ping: null,
  idle: null,
  lastMsg: 0,
  owners: new Map(), // owner -> [mints]
  wantAt: new Map(), // mint -> last time an owner wanted it
  pda: new Map(), // mint -> curve account
  subs: new Map(), // mint -> subscription id
  subMint: new Map(), // subscription id -> mint
  asking: new Set(), // mints with a subscribe request in flight
  reqs: new Map(), // request id -> mint
  reqAt: new Map(), // request id -> when it was sent
  confirmed: 0, // subscriptions this socket confirmed
  refused: 0, // subscriptions this socket refused
  badUrl: new Map(), // url -> until (it stopped answering account subscriptions)
  watch: null,
  failed: new Map(), // mint -> until (subscription refused, or the curve finished)
  nextId: 1,
  sol: 0,
  slot: new Map(), // mint -> newest slot shown
  state: new Map(), // mint -> newest live figures
  pending: new Map(),
  flushT: null,
  listeners: new Set(),
  stats: { opened: 0, notes: 0, ticks: 0, url: "" },
};

const phone = () => typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches;
const visible = () => typeof document === "undefined" || document.visibilityState === "visible";

let PUMP_PK = null;
let webWait = null;
const SEED = typeof TextEncoder !== "undefined" ? new TextEncoder().encode("bonding-curve") : null;
function pdaOf(mint) {
  const hit = S.pda.get(mint);
  if (hit) return hit;
  const W = web3Now();
  if (!W) {
    // The server's answers carry each curve's address (followCurves), usually within a second, so web3.js (heavy to
    // start) is only loaded for the rest at the visitor's first touch or scroll, or after 15 s
    if (!webWait) webWait = onFirstUse(() => loadWeb3().then((m) => m && sync()), 15000);
    return null;
  }
  try {
    PUMP_PK ||= new W.PublicKey(PUMP);
    const p = W.PublicKey.findProgramAddressSync([SEED, new W.PublicKey(mint).toBytes()], PUMP_PK)[0].toBase58();
    S.pda.set(mint, p);
    return p;
  } catch {
    return null;
  }
}

function send(obj) {
  try {
    if (S.ws && S.open) S.ws.send(JSON.stringify(obj));
  } catch {}
}

const wantedNow = () => {
  const now = Date.now();
  return [...S.wantAt]
    .filter(([m, t]) => now - t < KEEP_MS && (S.failed.get(m) || 0) < now)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_FOLLOW)
    .map(([m]) => m);
};

function sync() {
  const now = Date.now();
  for (const [m, t] of S.wantAt) if (now - t > KEEP_MS * 4) S.wantAt.delete(m);
  const want = wantedNow();
  const wantSet = new Set(want);
  if (!want.length) {
    // nothing on screen to follow: the connection closes after a quiet half minute
    if (S.ws && !S.idle) S.idle = setTimeout(() => {
      S.idle = null;
      if (!wantedNow().length) close();
    }, 30000);
    return;
  }
  if (S.idle) {
    clearTimeout(S.idle);
    S.idle = null;
  }
  if (!S.ws) return connect();
  if (!S.open) return;
  for (const m of want) {
    if (S.subs.has(m) || S.asking.has(m)) continue;
    const pda = pdaOf(m);
    if (!pda) continue;
    const id = S.nextId++;
    S.reqs.set(id, m);
    S.reqAt.set(id, now);
    S.asking.add(m);
    send({ jsonrpc: "2.0", id, method: "accountSubscribe", params: [pda, { encoding: "base64", commitment: "confirmed" }] });
  }
  if (S.reqs.size && !S.watch) S.watch = setTimeout(watchReplies, CONFIRM_MS);
  for (const [m, sub] of S.subs) {
    if (wantSet.has(m)) continue;
    S.subs.delete(m);
    S.subMint.delete(sub);
    send({ jsonrpc: "2.0", id: S.nextId++, method: "accountUnsubscribe", params: [sub] });
  }
}

// Subscriptions waiting for an answer: none ever confirmed on this socket -> the next server; a single one
// left unanswered -> dropped (tried again in a minute)
function watchReplies() {
  S.watch = null;
  if (!S.ws || !S.open) return;
  const now = Date.now();
  const oldest = Math.min(...S.reqAt.values());
  if (!S.confirmed && (S.refused >= 3 || now - oldest >= CONFIRM_MS)) {
    S.badUrl.set(S.stats.url, now + BAD_URL_MS);
    S.stats.badUrls = (S.stats.badUrls || 0) + 1;
    close();
    S.retry = 0;
    S.urlIdx += 1;
    return schedule();
  }
  for (const [id, at] of S.reqAt) {
    if (now - at < NO_REPLY_MS) continue;
    const m = S.reqs.get(id);
    S.reqAt.delete(id);
    S.reqs.delete(id);
    if (m) {
      S.asking.delete(m);
      S.failed.set(m, now + 60000);
    }
  }
  if (S.reqs.size) S.watch = setTimeout(watchReplies, 5000);
}

function close() {
  const ws = S.ws;
  S.ws = null;
  S.open = false;
  S.confirmed = 0;
  S.refused = 0;
  if (S.watch) clearTimeout(S.watch);
  S.watch = null;
  S.subs.clear();
  S.subMint.clear();
  S.asking.clear();
  S.reqs.clear();
  S.reqAt.clear();
  if (S.ping) clearInterval(S.ping);
  S.ping = null;
  try {
    ws?.close();
  } catch {}
}

function schedule() {
  if (S.timer) return;
  const wait = Math.min(30000, 1000 * 2 ** Math.min(S.retry, 5));
  S.retry += 1;
  S.timer = setTimeout(() => {
    S.timer = null;
    if (visible() && wantedNow().length) connect();
  }, wait);
}

function connect() {
  if (S.ws || typeof WebSocket === "undefined" || !visible()) return;
  // the first server from here on that hasn't stopped answering account subscriptions lately
  const now = Date.now();
  let k = 0;
  while (k < URLS.length && (S.badUrl.get(URLS[(S.urlIdx + k) % URLS.length]) || 0) > now) k++;
  if (k === URLS.length) {
    // every server is resting: curve prices still come every second from the server's on-chain reads
    if (!S.timer) S.timer = setTimeout(() => { S.timer = null; if (visible() && wantedNow().length) connect(); }, 60000);
    return;
  }
  S.urlIdx += k;
  const url = URLS[S.urlIdx % URLS.length];
  let ws;
  try {
    ws = new WebSocket(url);
  } catch {
    S.urlIdx += 1;
    return schedule();
  }
  S.ws = ws;
  S.open = false;
  let opened = false;
  ws.onopen = () => {
    if (S.ws !== ws) return;
    opened = true;
    S.open = true;
    S.retry = 0;
    S.lastMsg = Date.now();
    S.stats.opened += 1;
    S.stats.url = url;
    // A socket can stay "open" but dead: a cheap request every 30 s gets an answer from a live one
    S.ping = setInterval(() => {
      if (S.ws !== ws) return;
      if (Date.now() - S.lastMsg > PING_MS * 1.6) {
        close();
        return schedule();
      }
      send({ jsonrpc: "2.0", id: 0, method: "accountUnsubscribe", params: [0] });
    }, PING_MS);
    sync();
  };
  ws.onmessage = (e) => {
    if (S.ws !== ws) return;
    S.lastMsg = Date.now();
    onMessage(e.data);
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    if (S.ws !== ws) return;
    close();
    if (!opened) S.urlIdx += 1; // this server refused us: the next one is tried
    if (wantedNow().length) schedule();
  };
}

function onMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (msg.id != null && S.reqs.has(msg.id)) {
    const m = S.reqs.get(msg.id);
    S.reqs.delete(msg.id);
    S.reqAt.delete(msg.id);
    S.asking.delete(m);
    if (typeof msg.result === "number") {
      S.confirmed += 1;
      if (wantedNow().includes(m)) {
        S.subs.set(m, msg.result);
        S.subMint.set(msg.result, m);
      } else send({ jsonrpc: "2.0", id: S.nextId++, method: "accountUnsubscribe", params: [msg.result] });
    } else {
      S.refused += 1;
      S.failed.set(m, Date.now() + 60000); // refused (too many on this server?): tried again in a minute
    }
    return;
  }
  if (msg.method !== "accountNotification") return;
  const m = S.subMint.get(msg.params?.subscription);
  if (!m) return;
  S.stats.notes += 1;
  onState(m, Number(msg.params?.result?.context?.slot) || 0, msg.params?.result?.value?.data?.[0]);
}

function bytesOf(b64) {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function onState(mint, slot, b64) {
  if (slot && slot <= (S.slot.get(mint) || 0)) return; // not newer than what is shown
  const d = b64 ? bytesOf(b64) : null;
  if (!d || d.length < 49) return;
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const u64 = (o) => Number(view.getBigUint64(o, true));
  if (d[48] === 1) {
    // the curve finished (graduated): the coin now trades in a pool, which the per-second feed prices
    S.slot.set(mint, slot);
    S.failed.set(mint, Date.now() + 3600000);
    queue(mint, { done: true, slot });
    sync();
    return;
  }
  // a curve priced in another token is left to the server (it knows that token's price)
  if (d.length >= 115 && d.subarray(83, 115).some((x) => x !== 0)) return;
  const vTok = u64(8) / 1e6;
  const vSol = u64(16) / 1e9;
  const realSol = u64(32) / 1e9;
  const supply = u64(40) / 1e6 || 1e9;
  if (!(S.sol > 0) || !(vTok > 0) || !(vSol > 0)) return;
  // The same rule as the server's safety check (curveUnsellable): coins were bought out of the curve (or it is a
  // Mayhem curve, byte 81) but its real SOL can't pay a $2 sell. Hidden in this browser the moment the state arrives.
  const realTok = u64(24) / 1e6;
  const bought = (d.length > 81 && d[81] === 1) || (realTok > 0 && realTok < INIT_REAL_TOK - 0.5) || vTok < INIT_V_TOK - 0.5;
  if (bought && realSol * S.sol < 2 && !S.noSell.has(mint)) {
    S.noSell.add(mint);
    dropSafety({ [mint]: "its bonding curve holds almost no SOL to pay sellers, so it can be bought but not sold" }, 3 * 60e3);
  } else if (!(bought && realSol * S.sol < 2)) S.noSell.delete(mint);
  S.slot.set(mint, slot);
  const priceUsd = (vSol / vTok) * S.sol;
  const u = { priceUsd, mcap: Math.round(priceUsd * supply), liq: realSol > 0 ? Math.round(realSol * S.sol * 2) : 0, slot, at: Date.now() };
  S.state.set(mint, u);
  if (S.state.size > 2000) S.state.delete(S.state.keys().next().value);
  queue(mint, u);
}

function queue(mint, u) {
  S.pending.set(mint, u);
  if (S.flushT) return;
  S.flushT = setTimeout(flush, Math.max(phone() ? 1000 : 500, browserEase() * 1000));
}

function flush() {
  S.flushT = null;
  if (!S.pending.size) return;
  const batch = Object.fromEntries(S.pending);
  S.pending.clear();
  S.stats.ticks += Object.keys(batch).length;
  S.listeners.forEach((fn) => {
    try {
      fn(batch);
    } catch {}
  });
}

if (typeof document !== "undefined") {
  // a tab in the background closes the connection after a minute; coming back reopens it at once
  let hideT = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      clearTimeout(hideT);
      hideT = null;
      sync();
    } else if (!hideT) {
      hideT = setTimeout(() => {
        hideT = null;
        if (document.visibilityState !== "visible") close();
      }, 60000);
    }
  });
}

// The coins `owner` (one table) wants followed now: [[mint, curveAccount or null], ...]
export function followCurves(owner, entries) {
  const now = Date.now();
  const mints = [];
  for (const [m, pda] of entries || []) {
    if (!m) continue;
    if (pda) S.pda.set(m, pda);
    S.wantAt.set(m, now);
    mints.push(m);
  }
  S.owners.set(owner, mints);
  sync();
}

export function onCurveTicks(fn) {
  S.listeners.add(fn);
  return () => S.listeners.delete(fn);
}

// SOL/USD the server priced the curves with (/api/pumpfun-onchain): live ticks use the same, so a live tick
// and a server answer for the same curve state show the very same price
export function setStreamSolUsd(v) {
  if (Number(v) > 0) S.sol = Number(v);
}

// The newest slot shown for a coin (live tick or server answer); a server answer read at an older slot is stale
export const streamSlot = (mint) => S.slot.get(mint) || 0;
export function noteSlot(mint, slot) {
  if (Number(slot) > (S.slot.get(mint) || 0)) S.slot.set(mint, Number(slot));
}
// The chain stream follows this coin's curve right now (each trade arrives live)
export const streaming = (mint) => S.open && S.subs.has(mint);
// The newest live figures of a coin's curve (or null)
export const streamState = (mint) => S.state.get(mint) || null;
export const streamStatus = () => ({ ...S.stats, open: S.open, following: S.subs.size, sol: S.sol });
