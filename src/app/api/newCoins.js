import crypto from "crypto";
import { gzipSync } from "zlib";
import { Connection, PublicKey } from "@solana/web3.js";
import { getSolUsd } from "./solUsd";
import { seedCurve, curvePda } from "./curveState";
import { checkCoins, noteJupAudit, jupVerdictOf } from "./coinSafety";
import { toCoin, noteRecent } from "./jupCoins";
import { noteLogos, logoNow, logoGone } from "./logoBot";
import { publicFetch } from "./publicFetch";
import { peekCurve } from "./curveState";
import { heardLinks } from "./socialInbox";
import { harmful } from "./socialWords";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";

// New-coin robot: every coin launched on Solana is on the site within seconds, like pump.fun's own "New" list.
//  - pump.fun: its launches are heard from the chain itself, over a WebSocket to a public Solana server that sends
//    the logs of every transaction pump.fun's mint authority signs (a launch, and nothing pump.fun's trades need):
//    the launch record (CreateEvent: name, ticker, metadata address, curve, creator, starting reserves) and the
//    launch's own first buys (TradeEvent), read only from lines pump.fun's program itself wrote. 1-2 s after launch.
//  - every other launchpad (Raydium LaunchLab / bonk.fun, Meteora's curves, Moonshot…): Jupiter's newest list,
//    read every few seconds; it also brings real volume, trades, holders and logos for the pump.fun coins.
//  - a coin is served only after the usual scam check passed (api/coinSafety.js: its mint read on-chain, its
//    curve's real SOL able to pay a $2 sell; Jupiter's audit as soon as Jupiter has one, failing the coin then).
// Every figure is real: a pump.fun coin's price and market cap come from its curve (virtual SOL / virtual coins x
// SOL/USD, x its supply), its liquidity is the curve's real SOL x 2, its volume and trades the launch's own trades
// until Jupiter counts them. Browsers ask /api/new-coins?since= every couple of seconds and get only what changed.

const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const MINT_AUTH = "TSLvdd1pWpHVjahSpsvCXUbgwsL3JAcvokwaKt1eokM";
const SOCKETS = [
  [process.env.SOLANA_WS_URL, process.env.SOLANA_RPC_URL],
  ["wss://solana-rpc.publicnode.com", "https://solana-rpc.publicnode.com"],
  ["wss://api.mainnet-beta.solana.com", "https://api.mainnet-beta.solana.com"],
].filter(([w, h]) => /^wss?:\/\//.test(w || "") && /^https?:\/\//.test(h || ""));
// mint reads go to public servers (dozens a minute: the site's paid server is kept for visitors)
const PUBLIC_HTTP = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
const JUP = "https://lite-api.jup.ag/tokens/v2";
const EVERY = 1500;
const RECENT_EVERY = 6000; // Jupiter's newest 30 coins: about 40 s of launches, so none is missed
const RECENT_IDLE = 30000; // nobody asked for new coins in 2 min
const REFRESH_EVERY = 20000; // volume and trades of coins 1-30 min old (Jupiter's search, 100 a call)
const SILENT = 45000; // no pump.fun launch heard for this long (one comes every 2 s): the next server is tried
const KEEP = 2 * 3600e3;
const MAX = 3000;
const disc = (n) => crypto.createHash("sha256").update("event:" + n).digest().subarray(0, 8);
const CREATE = disc("CreateEvent");
const TRADE = disc("TradeEvent");

const R = (globalThis.__prNewCoins ||= {
  coins: new Map(), // mint -> { row, born, at (last change), e (launch), jup (Jupiter figures), jupAt, ok }
  wait: new Map(), // mint -> launch heard, waiting for its scam check
  bad: new Map(), // mint -> { why, at, listed }
  sigs: new Map(),
  sock: { i: 0, conn: null, sub: null, url: "", heard: 0, opened: 0 },
  jup: { recentAt: 0, refreshAt: 0, pauseTo: 0 },
  askedAt: 0,
  timer: null,
  stats: { notes: 0, launches: 0, listed: 0, failed: 0, dropped: {}, fromJupiter: 0, truncated: 0, reconnects: 0, jupCalls: 0, jupRefused: 0, lastErr: null },
});

const timedFetch = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
const conn = (url, extra = {}) => new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true, fetch: timedFetch, ...extra });

const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, n);
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// "Program data:" lines written by pump.fun's program itself (another program in the same transaction could write
// lines that look the same): the call stack is followed through the log
function pumpData(logs) {
  const stack = [];
  const out = [];
  for (const line of logs || []) {
    let m = /^Program (\w{32,44}) invoke \[\d+\]$/.exec(line);
    if (m) {
      stack.push(m[1]);
      continue;
    }
    if (/^Program \w{32,44} (success|failed)/.test(line)) {
      stack.pop();
      continue;
    }
    if (line.startsWith("Program data: ") && stack[stack.length - 1] === PUMP) {
      try {
        out.push(Buffer.from(line.slice(14), "base64"));
      } catch {}
    }
  }
  return out;
}

function reader(b) {
  let o = 8;
  const need = (n) => {
    if (o + n > b.length) throw new Error("short");
  };
  return {
    left: () => b.length - o,
    str(max) {
      need(4);
      const n = b.readUInt32LE(o);
      o += 4;
      if (n > max) throw new Error("long");
      need(n);
      const v = b.subarray(o, o + n).toString("utf8");
      o += n;
      return v;
    },
    key() {
      need(32);
      const v = new PublicKey(b.subarray(o, o + 32)).toBase58();
      o += 32;
      return v;
    },
    u64() {
      need(8);
      const v = Number(b.readBigUInt64LE(o));
      o += 8;
      return v;
    },
    i64() {
      need(8);
      const v = Number(b.readBigInt64LE(o));
      o += 8;
      return v;
    },
    u8() {
      need(1);
      return b[o++];
    },
  };
}

function decodeCreate(b) {
  try {
    const r = reader(b);
    const e = { name: clean(r.str(200), 40), symbol: clean(r.str(60), 16), uri: r.str(400), mint: r.key(), curve: r.key(), user: r.key(), creator: r.key() };
    if (r.left() >= 8) e.ts = r.i64();
    if (r.left() >= 32) {
      e.vTok = r.u64() / 1e6;
      e.vSol = r.u64() / 1e9;
      e.realTok = r.u64() / 1e6;
      e.supply = r.u64() / 1e6;
    }
    if (r.left() >= 32) e.tokenProgram = r.key();
    if (r.left() >= 1) e.mayhem = r.u8() === 1;
    // a pump.fun launch's curve is the program's own account for the coin
    if (curvePda(e.mint)?.toBase58() !== e.curve) return null;
    return e;
  } catch {
    return null;
  }
}

function decodeTrade(b) {
  try {
    const r = reader(b);
    // amounts in raw units of the curve's quote coin (SOL, or the coin it is priced in)
    const t = { mint: r.key(), qRaw: r.u64(), tokRaw: r.u64(), buy: r.u8() === 1 };
    r.key(); // trader
    t.ts = r.i64();
    t.vQRaw = r.u64();
    t.vTokRaw = r.u64();
    return t;
  } catch {
    return null;
  }
}

function onLogs(l, ctx) {
  R.sock.heard = Date.now();
  R.stats.notes++;
  if (!l || l.err || !l.signature || R.sigs.has(l.signature)) return;
  R.sigs.set(l.signature, Date.now());
  if (R.sigs.size > 3000) for (const k of R.sigs.keys()) if (R.sigs.delete(k) && R.sigs.size <= 2000) break;
  if ((l.logs || []).some((x) => /Log truncated/i.test(x))) R.stats.truncated++;
  let e = null;
  const trades = [];
  for (const b of pumpData(l.logs)) {
    const h = b.subarray(0, 8);
    if (h.equals(CREATE)) e = e || decodeCreate(b);
    else if (h.equals(TRADE)) {
      const t = decodeTrade(b);
      if (t) trades.push(t);
    }
  }
  if (!e || !MINT.test(e.mint) || R.coins.has(e.mint) || R.wait.has(e.mint)) return;
  R.stats.launches++;
  const now = Date.now();
  const born = e.ts > 0 && Math.abs(e.ts * 1000 - now) < 600000 ? e.ts * 1000 : now;
  // the reserves are read from the curve account itself before the coin is listed (the launch record's own
  // reserve fields aren't laid out the same way in every launch)
  delete e.vSol;
  delete e.vTok;
  delete e.realTok;
  delete e.supply;
  const w = { ...e, trades: trades.filter((t) => t.mint === e.mint), slot: Number(ctx?.slot) || 0, born, heardAt: now, tries: 0 };
  R.wait.set(e.mint, w);
  launchImage(w);
}

// The coin's logo, from the metadata file its launch record names (several IPFS gateways at once, the first answer
// wins), so the row and the logo robot have it before the coin is listed
// ipfs.io answers "429, switching to a service worker gateway only" (Dec 2026): never asked
const GATES = ["https://pump.mypinata.cloud/ipfs/", "https://gateway.pinata.cloud/ipfs/", "https://dweb.link/ipfs/", "https://w3s.link/ipfs/", "https://ipfs.filebase.io/ipfs/"];
function gateways(uri) {
  const u = String(uri || "").trim();
  const cid = u.startsWith("ipfs://") ? u.slice(7).replace(/^ipfs\//, "") : u.includes("/ipfs/") ? u.split("/ipfs/")[1] : "";
  if (cid) return [...new Set([u.startsWith("http") && !/ipfs\.io\//.test(u) ? u : null, ...GATES.map((g) => g + cid)].filter(Boolean))];
  return /^https:\/\//.test(u) ? [u] : [];
}
let imgBusy = 0;
const IMG_WAIT = [];
// every launch gets its turn (8 at a time); a miss is tried once more 20 s later (IPFS gateways answer a new file late)
function launchImage(e, again = false) {
  if (!gateways(e.uri).length) {
    e.imgDone = true;
    return;
  }
  if (imgBusy >= 8) {
    if (IMG_WAIT.length < 300) IMG_WAIT.push([e, again]);
    return;
  }
  imgBusy++;
  readImage(e)
    .then((ok) => {
      if (ok) R.stats.logosFromLaunch = (R.stats.logosFromLaunch || 0) + 1;
      else if (!again) setTimeout(() => launchImage(e, true), 20000).unref?.();
      else {
        e.imgDone = true;
        R.stats.logoMisses = (R.stats.logoMisses || 0) + 1;
      }
    })
    .finally(() => {
      imgBusy--;
      const next = IMG_WAIT.shift();
      if (next) launchImage(...next);
    });
}
async function readImage(e) {
  const urls = gateways(e.uri);
  try {
    const ctl = new AbortController();
    const one = async (url) => {
      // the address comes from the coin's own launch record: public internet addresses only
      const r = await publicFetch(url, { signal: AbortSignal.any ? AbortSignal.any([ctl.signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000), headers: { Accept: "application/json,*/*" } });
      if (!r.ok) throw new Error(String(r.status));
      if ((r.headers.get("content-type") || "").startsWith("image/")) return url;
      const j = await r.json();
      const img = String(j?.image || j?.image_uri || "").trim();
      if (!img) throw new Error("no image");
      return img.startsWith("ipfs://") ? GATES[0] + img.slice(7) : img;
    };
    const img0 = await Promise.any(urls.slice(0, 4).map(one));
    // the picture itself is usually on ipfs.io too: the same file through the first gateway
    const img = img0.includes("/ipfs/") && /ipfs\.io\//.test(img0) ? GATES[0] + img0.split("/ipfs/")[1] : img0;
    ctl.abort();
    if (!/^https:\/\//.test(img) || img.length >= 600) return false;
    e.img = img;
    const x = R.coins.get(e.mint);
    if (x?.row && !x.row.info?.imageUrl) {
      x.row = { ...x.row, info: { ...(x.row.info || {}), imageUrl: img } };
      x.at = Date.now();
    }
    noteLogos([{ baseToken: { address: e.mint }, info: { imageUrl: img } }], 1);
    return true;
  } catch {
    return false;
  }
}

function closeSocket() {
  const { conn, sub } = R.sock;
  R.sock.conn = null;
  R.sock.sub = null;
  if (conn && sub != null) conn.removeOnLogsListener(sub).catch(() => {});
}
function openSocket() {
  closeSocket();
  if (!SOCKETS.length) return;
  const [ws, http] = SOCKETS[R.sock.i % SOCKETS.length];
  try {
    const c = conn(http, { wsEndpoint: ws });
    R.sock.conn = c;
    R.sock.url = ws;
    R.sock.opened = Date.now();
    R.sock.sub = c.onLogs(new PublicKey(MINT_AUTH), onLogs, "confirmed");
  } catch (err) {
    R.stats.lastErr = String(err?.message || err).slice(0, 120);
  }
}

// --- rows ---
const win = (born, v) => {
  const life = Date.now() - born;
  return { m5: life < 300e3 ? v : null, h1: life < 3600e3 ? v : null, h6: life < 6 * 3600e3 ? v : null, h24: life < 86400e3 ? v : null };
};
function curveRow(x, sol) {
  const e = x.e;
  const cs = e.cs;
  const u = unitOf(cs, sol);
  if (!u || !(cs.vQRaw > 0) || !(cs.vTokRaw > 0)) return null;
  // curve price in its quote coin x that coin's dollar price (SOL for most)
  const price = ((cs.vQRaw / 10 ** u.dec) / (cs.vTokRaw / 1e6)) * u.usd;
  const supply = cs.supply > 0 ? cs.supply : 1e9;
  const j = x.jup;
  // the launch's own trades are the coin's whole life so far, until Jupiter counts them
  const t = e.trades || [];
  const first = t[0];
  const sinceFirst = first && first.vTokRaw > 0 && first.vQRaw > 0 ? Number(((cs.vQRaw / cs.vTokRaw / (first.vQRaw / first.vTokRaw) - 1) * 100).toFixed(2)) : null;
  const vol = t.reduce((s, k) => s + (k.qRaw / 10 ** u.dec) * u.usd, 0);
  const tx = { buys: t.filter((k) => k.buy).length, sells: t.filter((k) => !k.buy).length };
  return {
    chainId: "solana",
    dexId: "pumpfun",
    onCurve: true,
    isPumpMarket: true,
    fillOnly: true, // any list that names the coin later has newer figures and wins
    newCoin: true,
    lifeStart: true,
    pairAddress: e.curve,
    createdAt: x.born,
    baseToken: { address: e.mint, name: e.name || e.symbol || "", symbol: e.symbol || "" },
    // the address read from the launch record works (Pinata); Jupiter's copy points at ipfs.io, which refuses
    info: { imageUrl: e.img || j?.icon || "" },
    priceUsd: price,
    marketCap: Math.round(price * supply),
    liquidity: { usd: cs.realQRaw > 0 ? Math.round((cs.realQRaw / 10 ** u.dec) * 2 * u.usd) : 0 },
    priceChange: j?.priceChange || win(x.born, sinceFirst),
    volume: j?.volume || (t.length ? { m5: Math.round(vol * 100) / 100, h1: Math.round(vol * 100) / 100, h6: Math.round(vol * 100) / 100, h24: Math.round(vol * 100) / 100 } : { h24: null }),
    txns: j?.txns || (t.length ? { m5: tx, h1: tx, h6: tx, h24: tx } : null),
    holders: j?.holders ?? null,
    curveSeenAt: x.stateAt,
  };
}

function addPoint(x, sec, price) {
  if (!(price > 0) || !(sec > 0)) return;
  const pts = (x.pts ||= []);
  const last = pts.at(-1);
  if (last && sec < last[0]) return;
  if (last && sec === last[0]) last[1] = price;
  else if (!last || last[1] !== price || sec - last[0] >= 60) pts.push([sec, price]);
  if (pts.length > 240) pts.splice(1, pts.length - 240);
}
function launchPoints(x) {
  const e = x.e;
  const u = e?.cs && unitOf(e.cs, R.sol);
  if (!u) return;
  for (const t of e.trades || []) {
    if (!(t.vQRaw > 0) || !(t.vTokRaw > 0) || !(t.ts > 0)) continue;
    addPoint(x, t.ts, ((t.vQRaw / 10 ** u.dec) / (t.vTokRaw / 1e6)) * u.usd);
  }
  const p = x.row?.priceUsd;
  if (p > 0) addPoint(x, Math.floor((x.stateAt || Date.now()) / 1000), p);
}
/** A coin heard at its launch: its real price line so far ([[unixSec, price], …]), or null. */
export function launchLine(mint) {
  const x = R.coins.get(mint);
  if (!x?.e || !x.ok) return null;
  // the price robot's newest read of a SOL curve (on visitors' screens: every 2.5 s)
  const st = x.e.cs?.solQuote ? peekCurve(mint) : null;
  if (st?.at && !st.complete && st.vSol > 0 && st.vTok > 0 && R.sol > 0) addPoint(x, Math.floor(st.at / 1000), (st.vSol / st.vTok) * R.sol);
  return x.pts?.length >= 2 ? x.pts.slice() : null;
}
R.line = launchLine;

function put(mint, x, sol) {
  const row = x.e ? curveRow(x, sol) : x.row;
  if (!row) return false;
  // slurs and sexual names never reach the table
  if (harmful(`${row.baseToken?.name || ""} ${row.baseToken?.symbol || ""}`)) {
    drop("name not shown (slur or sexual)");
    return false;
  }
  x.row = row;
  x.at = Date.now();
  x.okAt ||= x.at;
  x.ok = true;
  R.coins.set(mint, x);
  if (x.e) launchPoints(x);
  return true;
}

// Jupiter's figures for a coin heard from the chain: volume, trades, holders, logo, change since its first trade
function enrich(x, t, sol) {
  const c = toCoin(t);
  if (!c) return false;
  x.jup = { volume: c.volume, txns: c.txns, holders: c.holders, icon: c.info?.imageUrl || "", priceChange: c.priceChange };
  x.jupAt = Date.now();
  put(x.e.mint, x, sol);
  return true;
}

async function jupList(path) {
  R.stats.jupCalls++;
  const r = await fetch(`${JUP}/${path}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (r.status === 429) {
    R.jup.pauseTo = Date.now() + 30000;
    R.stats.jupRefused++;
    throw new Error("Jupiter refused (429)");
  }
  if (!r.ok) throw new Error("Jupiter " + r.status);
  const d = await r.json();
  return Array.isArray(d) ? d : [];
}

const drop = (why) => (R.stats.dropped[why] = (R.stats.dropped[why] || 0) + 1);

// why coins failed, counted for the status page
function noteWhy(why) {
  const w = String(why || "?").slice(0, 90);
  R.stats.why = R.stats.why || {};
  R.stats.why[w] = (R.stats.why[w] || 0) + 1;
}

function failListed(failed) {
  const now = Date.now();
  for (const [m, why] of Object.entries(failed || {})) {
    const x = R.coins.get(m);
    if (x) {
      x.ok = false;
      R.coins.delete(m);
    }
    R.bad.set(m, { why, at: now, listed: Boolean(x) });
    R.stats.failed++;
    noteWhy(why);
  }
}

async function readPublic(keys) {
  for (const url of PUBLIC_HTTP) {
    try {
      const r = await conn(url).getMultipleAccountsInfoAndContext(keys.map((m) => new PublicKey(m)));
      return { infos: r.value, slot: Number(r.context?.slot) || 0 };
    } catch {}
  }
  return null;
}
// a pump.fun curve account (as api/curveState.js reads it): quote coin at bytes 83..115, all zeros = SOL
function curveOf(info) {
  const d = info?.data ? Buffer.from(info.data) : null;
  if (!d || d.length < 49 || info.owner?.toBase58?.() !== PUMP) return null;
  const u = (o) => Number(d.readBigUInt64LE(o));
  const solQuote = d.length < 115 || d.subarray(83, 115).every((x) => x === 0);
  return {
    vTokRaw: u(8),
    vQRaw: u(16),
    realTokRaw: u(24),
    realQRaw: u(32),
    supply: u(40) / 1e6 || 1e9,
    complete: d[48] === 1,
    mayhem: d.length > 81 && d[81] === 1,
    solQuote,
    quote: solQuote ? null : new PublicKey(d.subarray(83, 115)).toBase58(),
    // in SOL, as curveState keeps it (SOL curves only)
    vTok: u(8) / 1e6,
    vSol: u(16) / 1e9,
    realTok: u(24) / 1e6,
    realSol: solQuote ? u(32) / 1e9 : null,
  };
}

// The coin a curve is priced in (USDC, another pump.fun coin…): its decimals from its mint account, its dollar
// price from its busiest pool on DexScreener (as the per-second feed prices such curves), else Jupiter's; 30 s
const QUOTES = (R.quotes ||= new Map());
async function quoteInfo(mints) {
  const now = Date.now();
  const need = [...new Set(mints)].filter((m) => !(QUOTES.get(m)?.at > now - 30000)).slice(0, 30);
  if (!need.length) return;
  const dec = new Map();
  const got = await readPublic(need);
  if (got) need.forEach((m, k) => {
    const d = got.infos[k]?.data;
    if (d && d.length >= 45) dec.set(m, d[44]); // SPL mint: decimals at byte 44 (both token programs)
  });
  const usd = new Map();
  try {
    const r = await timedFetch(`https://api.dexscreener.com/latest/dex/tokens/${need.join(",")}`, { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    const best = {};
    for (const p of j?.pairs || []) {
      const m = p?.baseToken?.address;
      if (p.chainId !== "solana" || !need.includes(m) || !(Number(p.priceUsd) > 0)) continue;
      if (!best[m] || Number(p.liquidity?.usd || 0) > Number(best[m].liquidity?.usd || 0)) best[m] = p;
    }
    for (const [m, p] of Object.entries(best)) usd.set(m, Number(p.priceUsd));
  } catch {}
  const miss = need.filter((m) => !usd.has(m));
  if (miss.length && now > R.jup.pauseTo) {
    try {
      const r = await timedFetch(`https://lite-api.jup.ag/price/v3?ids=${miss.join(",")}`, { cache: "no-store" });
      if (r.status === 429) R.jup.pauseTo = now + 30000;
      const j = r.ok ? await r.json() : null;
      for (const m of miss) if (Number(j?.[m]?.usdPrice) > 0) usd.set(m, Number(j[m].usdPrice));
    } catch {}
  }
  for (const m of need) if (usd.get(m) > 0 && Number.isInteger(dec.get(m))) QUOTES.set(m, { usd: usd.get(m), dec: dec.get(m), at: now });
  if (QUOTES.size > 500) QUOTES.clear();
}
// what one unit of the curve's quote coin is worth, and its decimals
const unitOf = (cs, sol) => (!cs?.quote ? (sol > 0 ? { usd: sol, dec: 9 } : null) : QUOTES.get(cs.quote) || null);

// launches heard: mint read on-chain, scam check, then listed
async function checkLaunches(sol) {
  if (!R.wait.size) return [];
  const batch = [...R.wait.values()].slice(0, 50);
  const got = await readPublic(batch.flatMap((e) => [e.mint, e.curve]));
  if (!got) {
    R.stats.readFails = (R.stats.readFails || 0) + 1;
    for (const e of batch)
      if (++e.tries > 8) {
        R.wait.delete(e.mint);
        drop("Solana servers didn't answer");
      }
    return [];
  }
  const pre = new Map();
  const born = new Map();
  const seen = [];
  batch.forEach((e, k) => {
    const info = got.infos[2 * k];
    const cs = curveOf(got.infos[2 * k + 1]);
    if (!info || !cs || cs.complete || !(cs.vQRaw > 0) || !(cs.vTokRaw > 0)) {
      // not on this server yet (a slot behind): next turn
      if (cs?.complete) drop("curve already finished");
      else if (e.tries >= 8) drop(!info ? "mint not found" : !cs ? "curve not found" : "curve empty");
      if (++e.tries > 8 || cs?.complete) R.wait.delete(e.mint);
      return;
    }
    e.cs = cs;
    e.stateAt = Date.now();
    pre.set(e.mint, info);
    born.set(e.mint, e.born);
    // a SOL curve just read: the checks and the price robot need no read of their own
    if (cs.solQuote) seedCurve(e.mint, { ...cs, pda: e.curve, slot: got.slot });
    seen.push(e);
  });
  // curves priced in another coin (USDC, another pump.fun coin…): that coin's price first
  const quotes = seen.filter((e) => e.cs.quote).map((e) => e.cs.quote);
  if (quotes.length) await quoteInfo(quotes);
  const ready = seen.filter((e) => {
    if (unitOf(e.cs, sol)) return true;
    if (++e.tries > 8) {
      R.wait.delete(e.mint);
      drop("its quote coin has no price");
    }
    return false;
  });
  if (!ready.length) return [];
  const priceOf = (e) => {
    const u = unitOf(e.cs, sol);
    return ((e.cs.vQRaw / 10 ** u.dec) / (e.cs.vTokRaw / 1e6)) * u.usd;
  };
  const res = await checkCoins(
    ready.map((e) => ({ mint: e.mint, price: priceOf(e) })),
    { infos: pre, noJup: true, fresh: true, born }
  );
  const listed = [];
  for (const e of ready) {
    const r = res[e.mint];
    if (!r) {
      if (++e.tries > 8) {
        R.wait.delete(e.mint);
        drop("no verdict");
      }
      continue;
    }
    R.wait.delete(e.mint);
    if (!r.ok) {
      R.bad.set(e.mint, { why: r.why, at: Date.now(), listed: false });
      R.stats.failed++;
      noteWhy(r.why);
      continue;
    }
    const x = { e, born: e.born, stateAt: e.stateAt };
    if (!put(e.mint, x, sol)) continue;
    if (e.viaJup) {
      enrich(x, e.viaJup, sol);
      delete e.viaJup;
    }
    R.stats.listed++;
    if (e.cs.quote) R.stats.otherQuote = (R.stats.otherQuote || 0) + 1;
    listed.push(x.row);
  }
  return listed;
}

// Jupiter's newest coins: figures for the pump.fun coins heard, and every other launchpad's new coins
async function readRecent(sol) {
  R.jup.recentAt = Date.now();
  const list = await jupList("recent");
  noteRecent(list);
  for (const t of list) heardLinks("solana", t?.id, { y: t?.symbol, n: t?.name, i: t?.icon, m: t?.mcap, b: Date.parse(t?.createdAt || t?.firstPool?.createdAt || "") || 0 }, [t?.twitter, t?.website, t?.telegram]);
  failListed(noteJupAudit(list));
  const fresh = [];
  const jv = new Map();
  for (const t of list) {
    const m = String(t?.id || "");
    if (!MINT.test(m) || R.bad.has(m) || R.wait.has(m)) continue;
    const x = R.coins.get(m);
    if (x?.e) {
      enrich(x, t, sol);
      continue;
    }
    if (x) continue;
    // a pump.fun coin the chain feed missed (launched before it connected, or its log was cut): read from its
    // curve like any launch heard, so its figures are the curve's own
    const pda = /pump/i.test(String(t?.launchpad || "")) && !t?.graduatedPool ? curvePda(m)?.toBase58() : null;
    if (pda) {
      const bornJ = Date.parse(t?.firstPool?.createdAt || t?.createdAt || "") || Date.now();
      R.wait.set(m, { name: clean(t?.name, 40), symbol: clean(t?.symbol, 16), mint: m, curve: pda, trades: [], slot: 0, born: bornJ, heardAt: Date.now(), tries: 0, viaJup: t });
      R.stats.curvesFromJupiter = (R.stats.curvesFromJupiter || 0) + 1;
      continue;
    }
    const c = toCoin(t);
    if (!c) continue;
    fresh.push([m, c]);
    jv.set(m, jupVerdictOf(t));
  }
  if (!fresh.length) return [];
  const res = await checkCoins(
    fresh.map(([m, c]) => ({ mint: m, price: c.priceUsd })),
    { jup: jv, publicRpc: true, fresh: true }
  );
  const listed = [];
  for (const [m, c] of fresh) {
    const r = res[m];
    if (!r) continue; // not checked yet: the next read of the list tries again
    if (!r.ok) {
      R.bad.set(m, { why: r.why, at: Date.now(), listed: false });
      noteWhy(r.why);
      continue;
    }
    // another launchpad's curve: Jupiter's "liquidity" for it counts the unsold coins (about the market cap), so no figure
    const row = { ...c, newCoin: true, ...(c.onCurve ? { liquidity: { usd: null } } : {}) };
    if (harmful(`${row.baseToken?.name || ""} ${row.baseToken?.symbol || ""}`)) {
      drop("name not shown (slur or sexual)");
      continue;
    }
    R.coins.set(m, { row, born: Number(c.createdAt) || Date.now(), at: Date.now(), ok: true, jupAt: Date.now() });
    R.stats.fromJupiter++;
    listed.push(row);
  }
  return listed;
}

// volume, trades and holders of the coins 1-30 min old, read again through Jupiter's search (oldest read first)
async function refreshFigures(sol) {
  R.jup.refreshAt = Date.now();
  const now = Date.now();
  const due = [...R.coins.entries()]
    .filter(([, x]) => x.e && now - x.born > 60000 && now - x.born < 1800e3 && now - (x.jupAt || 0) > 60000)
    .sort((a, b) => (a[1].jupAt || 0) - (b[1].jupAt || 0))
    .slice(0, 100);
  if (!due.length) return;
  const list = await jupList("search?query=" + due.map(([m]) => m).join(","));
  failListed(noteJupAudit(list));
  for (const t of list) {
    const x = R.coins.get(String(t?.id || ""));
    if (x?.e) enrich(x, t, sol);
  }
  // asked and not known to Jupiter: asked again in a minute, not every turn
  for (const [, x] of due) if (!x.jupAt || now - x.jupAt > 60000) x.jupAt = now - 30000;
}

function prune() {
  const now = Date.now();
  // a listed coin the scam check failed later (its sell test, a later Jupiter audit): off the list, and browsers hide it
  const SM = globalThis.__ccSafety?.map;
  if (SM) {
    const failed = {};
    for (const [m, x] of R.coins) {
      const v = SM.get(m);
      if (x.ok && v && v.ok === false) failed[m] = v.why || "failed the scam check";
    }
    if (Object.keys(failed).length) failListed(failed);
  }
  for (const [m, x] of R.coins) if (now - x.born > KEEP) R.coins.delete(m);
  if (R.coins.size > MAX) {
    const by = [...R.coins.entries()].sort((a, b) => a[1].born - b[1].born);
    for (const [m] of by.slice(0, R.coins.size - MAX)) R.coins.delete(m);
  }
  for (const [m, b] of R.bad) if (now - b.at > 1800e3) R.bad.delete(m);
  for (const [m, e] of R.wait)
    if (now - e.heardAt > 120000) {
      R.wait.delete(m);
      drop("waited 2 min");
    }
  if (R.bad.size > 20000) R.bad.clear();
}

async function turn() {
  const now = Date.now();
  if (!R.sock.conn) openSocket();
  else if (now - Math.max(R.sock.heard, R.sock.opened) > SILENT) {
    R.sock.i++;
    R.stats.reconnects++;
    openSocket();
  }
  const sol = await getSolUsd().catch(() => 0);
  if (!(sol > 0)) return; // no SOL price: no price to show
  R.sol = sol;
  const listed = await checkLaunches(sol);
  const watched = now - R.askedAt < 120000;
  if (now > R.jup.pauseTo && now - R.jup.recentAt > (watched ? RECENT_EVERY : RECENT_IDLE)) {
    try {
      listed.push(...(await readRecent(sol)));
    } catch (err) {
      R.stats.lastErr = String(err?.message || err).slice(0, 120);
    }
  } else if (watched && now > R.jup.pauseTo && now - R.jup.refreshAt > REFRESH_EVERY && easeLevel() < 2) {
    try {
      await refreshFigures(sol);
    } catch (err) {
      R.stats.lastErr = String(err?.message || err).slice(0, 120);
    }
  }
  // logos ready before the coin reaches a screen
  if (listed.length) noteLogos(listed, 100);
  prune();
}

export function startNewCoins() {
  registerRobot({
    id: "newcoins",
    name: "New-coin robot",
    job: "Lists every new Solana coin within seconds of its launch (pump.fun from the chain itself, every other launchpad from Jupiter's newest list), each one scam-checked first",
    everyMs: EVERY,
    restart: () => {
      clearTimeout(R.timer);
      R.timer = null;
      closeSocket();
      startNewCoins();
    },
  });
  if (R.timer) return;
  onMemoryShort("newcoins", () => {
    const by = [...R.coins.entries()].sort((a, b) => b[1].born - a[1].born);
    for (const [m] of by.slice(600)) R.coins.delete(m);
    R.sigs.clear();
  });
  const tick = async () => {
    const t0 = Date.now();
    try {
      await turn();
      R.stats.lastTurnMs = Date.now() - t0;
      R.stats.lastTurnAt = Date.now();
      beat("newcoins");
    } catch (err) {
      R.stats.lastErr = String(err?.message || err).slice(0, 120);
      beat("newcoins", err);
    }
    R.timer = setTimeout(tick, EVERY);
  };
  R.timer = setTimeout(tick, 1500);
}

// A new coin is shown with its logo, never with letters standing in while the picture loads (the owner's rule): it
// waits until the logo robot holds its picture, the picture turned out to be missing, or LOGO_HOLD has passed.
const LOGO_HOLD = 15000;
function logoOf(x, now) {
  const mint = x.row.baseToken.address;
  const d = logoNow(mint); // also starts the download
  if (d) return d;
  // the robot couldn't get it (IPFS gateways often refuse this server's address): the visitor's browser fetches it itself
  // and its table shows the row once the picture is in (useLogoGate in logoStore.js)
  if (logoGone(mint)) return "";
  if (x.e && x.e.imgDone && !x.e.img && !x.row.info?.imageUrl) return "";
  if (!x.e && !x.row.info?.imageUrl && now - (x.okAt || x.at) > 4000) return "";
  return now - (x.okAt || x.at) > LOGO_HOLD ? "" : null;
}

/** Coins listed or changed after `since` (ms, the `ts` of the last answer), newest first; the first ask gets the
 *  newest 400. `bad` = listed coins that failed the scam check since then (the browser hides them at once).
 *  `logos`: the small logo of each coin that became ready since then (the newest 80 on the first ask). */
export function newCoinsAnswer(since = 0) {
  const now = Date.now();
  R.askedAt = now;
  const list = [];
  const logos = {};
  let held = 0;
  for (const x of R.coins.values()) {
    if (!x.ok || !x.row) continue;
    if (x.readyAt == null) {
      const d = logoOf(x, now);
      if (d == null) {
        held++;
        continue;
      }
      x.readyAt = now;
      x.logo = d;
      R.stats.waitedForLogoMs = Math.round(((R.stats.waitedForLogoMs || 0) * 0.9 + (now - (x.okAt || now)) * 0.1));
    }
    if (x.at > since || x.readyAt > since) list.push(x);
  }
  R.stats.heldForLogo = held;
  list.sort((a, b) => b.born - a.born);
  const picked = list.slice(0, since ? 600 : 400);
  for (const x of picked) {
    if (!since && Object.keys(logos).length >= 80) break;
    if ((x.readyAt > since || !since) && x.logo) logos[x.row.baseToken.address] = x.logo;
  }
  const coins = picked.map((x) => x.row);
  const verdicts = {};
  const S = globalThis.__ccSafety?.map;
  for (const c of coins) {
    const v = S?.get(c.baseToken.address);
    if (v?.ok) verdicts[c.baseToken.address] = { ok: true, sell: v.sell || "pending" };
  }
  const bad = {};
  if (since) for (const [m, b] of R.bad) if (b.listed && b.at > since) bad[m] = b.why;
  // each new coin's real line so far, so its small chart draws with the row
  const sparks = {};
  for (const c of coins.slice(0, 200)) {
    const l = launchLine(c.baseToken.address);
    if (l) sparks[c.baseToken.address] = l.length > 60 ? l.slice(-60) : l;
  }
  return { ts: now - 1, coins, verdicts, bad, sparks, logos };
}

export function newCoinsGz(since) {
  const body = JSON.stringify(newCoinsAnswer(since));
  return body.length > 4000 ? { gz: gzipSync(body) } : { body };
}

export function newCoinsStatus() {
  const now = Date.now();
  let newest = 0;
  let chain = 0;
  for (const x of R.coins.values()) {
    if (x.born > newest) newest = x.born;
    if (x.e) chain++;
  }
  return {
    ...R.stats,
    running: Boolean(R.timer),
    socket: R.sock.url || null,
    lastLaunchHeardSecondsAgo: R.sock.heard ? Math.round((now - R.sock.heard) / 1000) : null,
    socketOpenFor: R.sock.opened ? Math.round((now - R.sock.opened) / 1000) : null,
    inMemory: R.coins.size,
    fromChain: chain,
    waitingForCheck: R.wait.size,
    failedRecently: R.bad.size,
    newestListedSecondsAgo: newest ? Math.round((now - newest) / 1000) : null,
    jupiterReadSecondsAgo: R.jup.recentAt ? Math.round((now - R.jup.recentAt) / 1000) : null,
    watched: now - R.askedAt < 120000,
  };
}
