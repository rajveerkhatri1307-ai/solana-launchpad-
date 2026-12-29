// World callout robot (started in instrumentation.js, a turn every 10 s): hears coins being called all over the world,
// checks each one, and follows what really happened after every call.
//   Hearing: the all-chains robot's trending lists, community takeovers and boosts, and new exchange pairs (worldInbox.js);
//   CoinGecko's most searched coins, Jupiter's trending lists and pump.fun's live streams (read here); people's own
//   wallet calls and the site's signals; and its own scan of every coin the site lists for coins crossing 2x, 5x, 10x…
//   since launch or in 24 hours, volume surges, exchange movers and new all-time highs.
//   Checking: a coin becomes a callout only when it passed the site's scam check (coinSafety.js / chainSafety.js), its
//   market is genuine (coinQuality.js), and it can be priced right now. One call per source and coin a day; a coin that
//   crosses a higher multiple is called again.
//   Following: every called coin's real price is read again and again (the site's own lists, Jupiter, DexScreener, the
//   exchanges). A call's highest price counts only when two readings in a row reached it, so one odd trade never makes a
//   "10x". A coin that lost its market or failed the scam check later counts as a total loss in its caller's record: the
//   record would be too kind otherwise.
// Nothing is invented: no made-up callers, prices or results. Calls are kept 7 days (20,000 at most), in a temp file too.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { inbox, heard } from "./worldInbox";
import { chainRows, chainRow, chainReadAt, refreshNow } from "./chainCoins";
import { chainVerdict } from "./chainSafety";
import { checkCoins } from "./coinSafety";
import { cexAll, cexRow } from "./cexCoins";
import { quotesFor, recentQuote, checkedRefsOf, notePriceView } from "./priceBot";
import { readCalls, countedCalls } from "./callsStore";
import { signalEntries } from "./signalLog";
import { isGenuine, isDollarCoin } from "../coinQuality";
import { badWords } from "./socialWords";
import { noteLogos } from "./logoBot";
import { SOURCE_IDS, PEOPLE } from "../worldSources";
import { namesFor } from "./walletNames";

const FILE = path.join(os.tmpdir(), "createcrypto-world-calls-v1.json");
const DAY = 864e5;
const KEEP = 7 * DAY;
// what the page shows: callouts of the last 48 hours only (older ones are kept a while for the robot's own memory)
const SHOWN = 2 * DAY;
// the 500%+ club: coins at 6 times (or more) their launch price or their price 24 hours ago
const CLUB_X = 6;
const MAX_CALLS = 20000;
const JUDGE_AFTER = 3600000; // a call goes on its source's record after an hour
const TIERS = [2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
const EX_TIERS = [25, 50, 100, 200, 500, 1000];
const JUP = "https://lite-api.jup.ag";
const DS = "https://api.dexscreener.com";
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const W = (globalThis.__prWorld ||= {
  calls: new Map(), // id -> { id, s, k, t, p0, m0, pk, kt, f }
  coins: new Map(), // "chain:addr" -> the coin and its newest price, with the ids of its calls
  last: new Map(), // "source|chain:addr" -> { t, tier }: that source's last call of the coin
  idx: new Map(), // "chain:addr" -> { row, at }: every coin the site lists right now
  idxAt: 0,
  heardAt: {}, // when each list was last read here
  sorted: [], // calls, newest first
  sortedAt: 0,
  sums: null, // the counts, records, winners and most-called coins (rebuilt every 30 s)
  n: 0,
  busy: false,
  loaded: false,
  dirty: false,
  savedAt: 0,
  stats: { turns: 0, taken: 0, noMarket: 0, unsafe: 0, thin: 0, followed: 0, jup: 0, dex: 0, errors: 0 },
});

const isEvm = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);
const norm = (a) => (isEvm(a) ? a.toLowerCase() : a);
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const ms = (t) => {
  const n = typeof t === "number" ? t : Date.parse(t || "");
  return Number.isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : 0;
};
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
async function getJson(url, init = {}) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(9000), headers: { Accept: "application/json" }, ...init });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/* ---------- every coin the site lists right now ---------- */
function buildIndex() {
  const now = Date.now();
  const m = new Map();
  const lists = globalThis.__prFirst?.lists;
  const sol = (name) => {
    const l = lists?.get(name);
    if (!l || now - l.at > 5 * 60000) return;
    for (const c of l.coins) {
      const a = c?.baseToken?.address || "";
      const k = `solana:${a}`;
      if (SOL.test(a) && !m.has(k)) m.set(k, { row: c, at: l.at });
    }
  };
  sol("exact");
  sol("live");
  for (const r of chainRows()) {
    const k = `${r.chainId}:${norm(r.baseToken.address)}`;
    if (!m.has(k)) m.set(k, { row: r, at: chainReadAt(r.chainId, r.baseToken.address) || now });
  }
  sol("jup");
  for (const r of cexAll()) m.set(`:${r.cgId}`, { row: r, at: now });
  W.idx = m;
  W.idxAt = now;
}

// a Solana coin's price as the price robot has it (a few seconds old), else the list's
function nowOf(k, hit) {
  if (k.startsWith("solana:")) {
    const q = recentQuote(k.slice(7), 60000);
    if (q?.price > 0 && q.status !== "conflict" && q.status !== "unverified") return { price: q.price, mcap: num(q.mcap), liq: num(q.liq), at: q.at };
  }
  const r = hit?.row;
  const p = Number(r?.priceUsd);
  return p > 0 ? { price: p, mcap: num(r.marketCap), liq: num(r.liquidity?.usd), at: hit.at } : null;
}

/* ---------- hearing: coins called in posts the site already reads (X, Bluesky, news and forums) ---------- */
// A post calls a coin when it writes its contract address, or the cashtag ($TICKER) of a coin the site lists (the coin
// that owns the ticker: an exchange coin, else the one with the most money in its pools; dollar coins and the giants,
// which every market post names, are left out). Only posts of the last 2 hours; the usual checks follow in take().
const CASHTAG = /\$([A-Za-z][A-Za-z0-9]{1,11})\b/g;
const SOL_IN = /(?:^|[^1-9A-HJ-NP-Za-km-z])([1-9A-HJ-NP-Za-km-z]{32,44})(?![1-9A-HJ-NP-Za-km-z])/g;
const EVM_IN = /\b(0x[0-9a-fA-F]{40})\b/g;
const quoteOf = (t) => {
  const s = String(t || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  return s.length > 140 ? `${s.slice(0, 137).trimEnd()}…` : s;
};
function tickerIndex() {
  if (W.tick && Date.now() - W.tick.at < 5 * 60000) return W.tick.map;
  const map = new Map();
  const addr = new Map(); // lowercase EVM address -> "chain:addr"
  const score = (r) => (r.cgId ? 1e15 : 0) + (Number(r.liquidity?.usd) || 0);
  for (const [k, { row: r }] of W.idx) {
    if (!(Number(r?.priceUsd) > 0) || isDollarCoin(r) || Number(r.marketCap) > 2e10) continue;
    const i = k.indexOf(":");
    if (i > 0 && isEvm(k.slice(i + 1))) addr.set(k.slice(i + 1), k);
    const s = String(r.baseToken?.symbol || "").toUpperCase();
    if (!s || s.length > 12 || (!r.cgId && !(Number(r.liquidity?.usd) >= 10000))) continue;
    const cur = map.get(s);
    if (!cur || score(r) > score(cur.r)) map.set(s, { k, r });
  }
  W.tick = { at: Date.now(), map, addr };
  return map;
}
function coinsIn(text) {
  const map = tickerIndex();
  const out = new Map();
  const t = String(text || "");
  for (const m of t.matchAll(SOL_IN)) if (/\d/.test(m[1]) && /[a-z]/.test(m[1]) && /[A-Z]/.test(m[1])) out.set(`solana:${m[1]}`, ["solana", m[1]]);
  for (const m of t.matchAll(EVM_IN)) {
    const k = W.tick.addr.get(m[1].toLowerCase());
    if (k) out.set(k, [k.slice(0, k.indexOf(":")), m[1].toLowerCase()]);
  }
  for (const m of t.matchAll(CASHTAG)) {
    const hit = map.get(m[1].toUpperCase());
    if (!hit) continue;
    const i = hit.k.indexOf(":");
    out.set(hit.k, [hit.k.slice(0, i), hit.k.slice(i + 1)]);
  }
  return [...out.values()].slice(0, 4);
}
// Public channels checked in Dec 2026 that post coin calls every hour with the coin's own address: @trending (the "SOL Trending" list's
// alerts; its places are bought by the coins' teams, so its callouts say "paid") and @OnchainLens (an on-chain analyst: whale buys
// and sells, written with cashtags). TG_CALL_CHANNELS on Hostinger replaces this list ("name1,name2").
const TG_DEFAULT = "trending,OnchainLens";
const TG_PAID = new Set(["trending", "soltrending"]);
const TG_CHANNELS = String(process.env.TG_CALL_CHANNELS || TG_DEFAULT)
  .split(/[\s,]+/)
  .map((s) => s.replace(/^@|^https?:\/\/t\.me\/(s\/)?/i, "").replace(/\/.*$/, ""))
  .filter((s) => /^[A-Za-z0-9_]{5,32}$/.test(s))
  .slice(0, 60);
const unHtml = (s) =>
  String(s || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d{1,6});/g, (m, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : " "))
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
async function readTelegram(ch) {
  const r = await fetch(`https://t.me/s/${ch}`, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(9000), headers: { "User-Agent": "Mozilla/5.0 (CreateCrypto callout reader)" } });
  if (!r.ok) return;
  const html = (await r.text()).slice(0, 600000);
  const title = unHtml((/<meta property="og:title" content="([^"]*)"/.exec(html) || [])[1] || ch).slice(0, 40);
  const now = Date.now();
  W.seenPosts ||= new Map();
  for (const part of html.split("tgme_widget_message_wrap").slice(1)) {
    const at = Date.parse((/<time datetime="([^"]+)"/.exec(part) || [])[1] || "");
    const id = (/data-post="([^"]+)"/.exec(part) || [])[1];
    const text = unHtml((/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/.exec(part) || [])[1]);
    // the coin's own address is often only in the post's links (Solscan, pump.fun, GMGN, Birdeye, Etherscan token pages)
    const linked = [...part.matchAll(/href="https?:\/\/(?:www\.)?(?:solscan\.io\/token|pump\.fun(?:\/coin)?|gmgn\.ai\/sol\/token|birdeye\.so\/token|(?:etherscan\.io|bscscan\.com|basescan\.org)\/token)\/([1-9A-HJ-NP-Za-km-z]{32,44}|0x[0-9a-fA-F]{40})/g)].map((m) => m[1]);
    if (!id || !text || !(at > 0) || now - at > 2 * 3600000 || W.seenPosts.has(`tg:${id}`) || badWords(text)) continue;
    W.seenPosts.set(`tg:${id}`, now);
    const words = /[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(text.replace(SOL_IN, " ").replace(EVM_IN, " ").replace(/https?:\/\/\S+/g, " "));
    const paid = TG_PAID.has(ch.toLowerCase());
    for (const [chain, addr] of coinsIn(`${text} ${[...new Set(linked)].join(" ")}`))
      heard("tg", chain, addr, { w: title, q: words ? quoteOf(text) : "", ...(paid ? { paid: 1 } : {}), ...(now - at > 10 * 60000 ? { age: now - at } : {}) });
  }
}
function mentions() {
  const now = Date.now();
  const fresh = (at) => at > 0 && now - at < 2 * 3600000;
  const posts = [];
  for (const p of globalThis.__prSocial?.posts?.values() || [])
    if (p.k === "x" && p.st === 1 && !p.bad && !p.hid && p.tx && fresh(p.at)) posts.push(["x", p.key, p.tx, p.nm || (p.by ? `@${p.by}` : ""), p.at]);
  for (const p of globalThis.__prBsky?.posts?.values() || []) if (!p.hid && !p.bad && p.tx && fresh(p.at)) posts.push(["bsky", p.key, p.tx, p.nm || (p.by ? `@${p.by}` : ""), p.at]);
  for (const p of globalThis.__prNews?.items?.values() || []) if (!p.hid && fresh(p.at)) posts.push(["news", p.key, `${p.tt || ""} ${p.tx || ""}`, p.site || "", p.at]);
  W.seenPosts ||= new Map();
  let n = 0;
  for (const [src, key, text, who, at] of posts.sort((a, b) => b[4] - a[4])) {
    if (W.seenPosts.has(key) || n >= 80) continue;
    W.seenPosts.set(key, now);
    // a post that is only an address says so instead of quoting the address
    const q = /[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(String(text).replace(SOL_IN, " ").replace(EVM_IN, " ").replace(/https?:\/\/\S+/g, " ")) ? quoteOf(text) : "";
    for (const [chain, addr] of coinsIn(text)) {
      heard(src, chain, addr, { w: String(who).slice(0, 40), q, ...(now - at > 10 * 60000 ? { age: now - at } : {}) });
      n++;
    }
  }
  for (const [k, t] of W.seenPosts) if (now - t > 3 * 3600000) W.seenPosts.delete(k);
  W.stats.mentions = (W.stats.mentions || 0) + n;
}

/* ---------- hearing: lists read here ---------- */
const due = (what, every) => {
  if (Date.now() - (W.heardAt[what] || 0) < every) return false;
  W.heardAt[what] = Date.now();
  return true;
};
async function listen() {
  const jobs = [];
  if (due("cg", 10 * 60000))
    jobs.push(
      getJson("https://api.coingecko.com/api/v3/search/trending", { headers: { Accept: "application/json", "x-pr-prio": "back" } }).then((j) =>
        (j?.coins || []).forEach((c, i) => cexRow(c?.item?.id) && heard("cg", "", String(c.item.id), { r: i + 1 }))
      )
    );
  if (due("jup", 2 * 60000)) {
    const organic = (W.jupTurn = !W.jupTurn);
    jobs.push(
      getJson(`${JUP}/tokens/v2/${organic ? "toporganicscore" : "toptrending"}/1h?limit=${organic ? 25 : 50}`).then((j) => {
        (Array.isArray(j) ? j : []).forEach((t, i) => SOL.test(t?.id || "") && heard("jup", "solana", t.id, { r: i + 1, ...(organic ? { o: 1 } : {}) }));
      })
    );
  }
  if (due("live", 2 * 60000))
    jobs.push(
      getJson("https://frontend-api-v3.pump.fun/coins/currently-live?offset=0&limit=50&sort=currently_live&order=DESC&includeNsfw=false", { headers: { Accept: "application/json", Origin: "https://pump.fun" } }).then((j) => {
        // who is streaming each live coin (its creator), also for callouts recorded before creators were kept
        if (!W.liveBy) W.liveBy = new Map();
        for (const c of Array.isArray(j) ? j : []) if (SOL.test(c?.mint || "") && SOL.test(c?.creator || "")) W.liveBy.set(c.mint, c.creator);
        if (W.liveBy.size > 5000) W.liveBy = new Map([...W.liveBy].slice(-2500));
        for (const c of Array.isArray(j) ? j : []) if (SOL.test(c?.mint || "") && Number(c.num_participants) >= 5 && !c.nsfw && !c.is_banned) heard("live", "solana", c.mint, { v: Number(c.num_participants), ...(SOL.test(c?.creator || "") ? { u: c.creator } : {}) });
      })
    );
  // the themes traders are moving into, over every chain (DexScreener's own totals)
  if (due("themes", 5 * 60000))
    jobs.push(
      getJson(`${DS}/metas/trending/v1`).then((j) => {
        const list = (Array.isArray(j) ? j : [])
          .filter((t) => t?.name && Number(t.marketCap) > 0)
          .slice(0, 16)
          .map((t) => ({ n: String(t.name).slice(0, 24), e: t.icon?.type === "emoji" ? String(t.icon.value).slice(0, 8) : "", m: Math.round(Number(t.marketCap)), v: Math.round(Number(t.volume) || 0), h1: num(t.marketCapChange?.h1), h24: num(t.marketCapChange?.h24) }));
        if (list.length) W.themes = list;
      })
    );
  if (due("wallets", 60000))
    jobs.push(
      readCalls().then(() => {
        for (const c of countedCalls()) if (Date.now() - c.at < KEEP && c.priceAt > 0 && !W.calls.has(c.sig)) heard("wallet", "solana", c.mint, { given: { id: c.sig, t: c.at, p: c.priceAt }, note: c.note || "", w: c.wallet });
      })
    );
  if (due("mentions", 60000)) mentions();
  // the coins people look up most on RugCheck right now (its public list, no key)
  if (due("rug", 5 * 60000))
    jobs.push(
      getJson("https://api.rugcheck.xyz/v1/stats/recent").then((j) => {
        (Array.isArray(j) ? j : []).slice(0, 20).forEach((t, i) => SOL.test(t?.mint || "") && heard("rug", "solana", t.mint, { r: i + 1 }));
      })
    );
  // public Telegram call channels the owner names (TG_CALL_CHANNELS="name1,name2"), one channel a minute, from Telegram's own
  // public web preview (t.me/s/<channel>, the page anyone can open without the app)
  if (TG_CHANNELS.length && due("tg", 60000)) jobs.push(readTelegram(TG_CHANNELS[(W.tgTurn = ((W.tgTurn || 0) + 1) % TG_CHANNELS.length)]));
  if (due("signals", 30000)) for (const [mint, x] of signalEntries()) if (Date.now() - x.at < DAY && !W.calls.has(`sig-${mint}-${x.at}`)) heard("sig", "solana", mint, { given: { id: `sig-${mint}-${x.at}`, t: x.at, p: x.price }, k: x.kind });
  const done = await Promise.allSettled(jobs);
  W.stats.errors += done.filter((d) => d.status === "rejected").length;
}

/* ---------- hearing: the robot's own scan of every listed coin ---------- */
const tierOf = (v, tiers) => {
  let t = 0;
  while (t < tiers.length && v >= tiers[t]) t++;
  return t; // 0 = under the first one
};
const verdictOk = (k, row) => {
  if (k.startsWith(":")) return true;
  if (k.startsWith("solana:")) return globalThis.__ccSafety?.map?.get(k.slice(7))?.ok === true;
  return Boolean(row?.chainSafe);
};
// How many times its launch price (a coin under a day old) or its price 24 hours ago a coin is at, from checked
// figures only: a Solana coin's reference is the price robot's; other coins' the main pool's or the exchange's own.
function multipleOf(k, hit, now) {
  const r = hit.row;
  const born = ms(r.createdAt);
  const age = born ? now - born : null;
  const span = age != null && age < DAY && !k.startsWith(":") ? age : null;
  if (k.startsWith("solana:")) {
    const ref = checkedRefsOf(k.slice(7))?.[0];
    const p = nowOf(k, hit)?.price;
    if (ref > 0 && p > 0) return { x: p / ref, age: span, checked: true };
    const g = num(r.priceChange?.h24);
    return g == null ? null : { x: 1 + g / 100, age: span, checked: false };
  }
  const g = num(r.priceChange?.h24);
  return g == null ? null : { x: 1 + g / 100, age: span, checked: true };
}
function scan() {
  const now = Date.now();
  const winners = [];
  const ask = [];
  for (const [k, hit] of W.idx) {
    const r = hit.row;
    const cex = k.startsWith(":");
    const g = num(r.priceChange?.h24);
    // coins that at least doubled
    if (g >= 100 && now - hit.at < 10 * 60000 && verdictOk(k, r) && (cex || isGenuine(r))) {
      const m = multipleOf(k, hit, now);
      if (m && !m.checked) ask.push([g, k.slice(7)]);
      if (m?.checked && m.x >= 2) winners.push({ k, x: m.x, age: m.age });
    }
    if (cex) {
      const vol = Number(r.volume?.h24 || 0);
      if (g >= 25 && vol >= 500000 && r.cex?.on?.length) heard("ex", "", r.cgId, { g: Number(g.toFixed(1)), on: r.cex.on.slice(0, 5) }, tierOf(g, EX_TIERS));
      const ath = num(r.cex?.ath);
      if (ath > 0 && Number(r.priceUsd) > ath * 1.001 && Number(r.marketCap) >= 2e7 && vol >= 1e6) heard("ath", "", r.cgId, { a: ath });
      continue;
    }
    // an hour of trading many times the coin's own normal hour, buyers ahead and the price up
    const v1 = num(r.volume?.h1);
    const v24 = num(r.volume?.h24);
    const born = ms(r.createdAt);
    const t = r.txns?.h1;
    const n = Number(t?.buys || 0) + Number(t?.sells || 0);
    if (v1 >= 20000 && v24 > v1 && born && now - born > DAY && n >= 60 && Number(r.priceChange?.h1) > 3) {
      const k1 = v1 / ((v24 - v1) / 23 || 1);
      const b = Math.round((Number(t.buys || 0) / n) * 100);
      if (k1 >= 6 && b >= 52 && verdictOk(k, r) && isGenuine(r)) heard("surge", r.chainId || "solana", r.baseToken.address, { k: Math.min(999, Math.round(k1)), v: Math.round(v1), b });
    }
  }
  // big Solana gains nobody has checked yet: the price robot reads them now, the next turn uses its answer
  if (ask.length) notePriceView(ask.sort((a, b) => b[0] - a[0]).slice(0, 60).map((x) => x[1]));
  winners.sort((a, b) => b.x - a.x);
  W.winners = winners.slice(0, 400);
  for (const w of W.winners) {
    const i = w.k.indexOf(":");
    heard("run", w.k.slice(0, i), w.k.slice(i + 1), { x: Number(w.x.toFixed(w.x < 10 ? 2 : 1)), ...(w.age ? { age: w.age } : {}) }, tierOf(w.x, TIERS));
  }
}

/* ---------- checking: from the inbox to a callout ---------- */
const coinOf = (k, row, price) => {
  let c = W.coins.get(k);
  if (!c) {
    const i = k.indexOf(":");
    c = { k, chain: k.slice(0, i), addr: k.slice(i + 1), ids: [], p: price, at: Date.now() };
    W.coins.set(k, c);
  }
  const b = row?.baseToken || {};
  if (b.symbol) c.sym = String(b.symbol).replace(/^\$+/, "").slice(0, 16);
  if (b.name) c.name = String(b.name).slice(0, 40);
  if (row?.info?.imageUrl) c.icon = row.info.imageUrl;
  if (row?.pairAddress && c.chain) c.pool = row.pairAddress;
  if (ms(row?.createdAt)) c.born = ms(row.createdAt);
  return c;
};
function insert(it, k, row, now) {
  const given = it.f.given;
  const f = { ...it.f };
  delete f.given;
  const c = coinOf(k, row, now.price);
  const id = given?.id || `${it.src}-${(++W.n).toString(36)}-${Date.now().toString(36)}`;
  const t = given?.t || Date.now();
  const p0 = given?.p || now.price;
  const perCoin = now.mcap > 0 && now.price > 0 ? now.mcap / now.price : 0;
  W.calls.set(id, { id, s: it.src, k, t, p0, m0: perCoin ? p0 * perCoin : null, pk: Math.max(p0, given ? 0 : now.price), kt: t, f });
  if (!c.ids.includes(id)) c.ids.push(id);
  W.last.set(`${it.src}|${k}`, { t, tier: it.tier || 0 });
  reading(c, now);
  delete c.dead;
  W.dirty = true;
  W.sortedAt = 0;
  W.stats.taken++;
}
// Solana coins the site's lists don't hold (a caller's own find): Jupiter's figures
async function solanaRows(mints) {
  const j = await getJson(`${JUP}/tokens/v2/search?query=${mints.join(",")}`);
  const now = Date.now();
  for (const t of Array.isArray(j) ? j : []) {
    const price = num(t.usdPrice);
    if (!mints.includes(t.id) || !(price > 0)) continue;
    const s = t.stats24h;
    const curve = Boolean(t.launchpad) && !t.graduatedPool;
    W.idx.set(`solana:${t.id}`, {
      at: now,
      row: {
        baseToken: { address: t.id, name: t.name || "", symbol: t.symbol || "" },
        info: { imageUrl: t.icon || "" },
        priceUsd: price,
        marketCap: num(t.mcap) ?? num(t.fdv) ?? 0,
        liquidity: { usd: num(t.liquidity) },
        volume: { h24: s ? Number(s.buyVolume || 0) + Number(s.sellVolume || 0) : null },
        createdAt: t.firstPool?.createdAt || t.createdAt || null,
        priceChange: {},
        onCurve: curve || undefined,
      },
    });
  }
}
async function take() {
  const now = Date.now();
  const ready = [];
  const lookup = [];
  const verdicts = [];
  for (const [ik, it] of [...inbox].sort((a, b) => a[1].at - b[1].at)) {
    if (ready.length >= 60) break;
    const k = `${it.chain}:${norm(it.addr)}`;
    const last = W.last.get(`${it.src}|${k}`);
    if ((it.f.given && W.calls.has(it.f.given.id)) || (!it.f.given && last && now - last.t < DAY && !((it.tier || 0) > last.tier))) {
      inbox.delete(ik);
      continue;
    }
    if (now - it.at > 12 * 60000) {
      inbox.delete(ik); // never got a market or a clean check in time
      W.stats.noMarket++;
      continue;
    }
    if (it.chain && it.chain !== "solana") {
      const v = chainVerdict(it.chain, it.addr);
      if (v && !v.ok && !v.wait && !v.unchecked) {
        inbox.delete(ik);
        W.stats.unsafe++;
        continue;
      }
    }
    let hit = W.idx.get(k);
    if (!hit && !it.chain) {
      const r = cexRow(it.addr);
      if (r) hit = { row: r, at: now };
    }
    if (!hit) {
      if (it.chain === "solana" && lookup.length < 60) lookup.push(it.addr);
      continue; // other chains: the all-chains robot is still reading its pools or its safety
    }
    if (it.chain === "solana") {
      const v = globalThis.__ccSafety?.map?.get(it.addr);
      if (v && !v.ok) {
        inbox.delete(ik);
        W.stats.unsafe++;
        continue;
      }
      if (!v) {
        if (verdicts.length < 40) verdicts.push({ mint: it.addr, price: Number(hit.row.priceUsd) || 0 });
        continue;
      }
    }
    if (it.chain && !isGenuine(hit.row)) {
      if (now - it.at < 3 * 60000) continue; // a list can still be missing its figures
      inbox.delete(ik);
      W.stats.thin++;
      continue;
    }
    ready.push([ik, it, k, hit]);
  }
  // the price at the call: read now, not a list's minutes-old one
  const sol = [...new Set(ready.filter((x) => x[1].chain === "solana").map((x) => x[1].addr))].slice(0, 40);
  const far = ready.filter((x) => x[1].chain && x[1].chain !== "solana").map((x) => ({ chain: x[1].chain, addr: x[1].addr }));
  const calmSells = (globalThis.__ccSafety?.sellQ?.size || 0) < 60; // visitors' own coins are checked first
  const [quotes] = await Promise.all([
    sol.length ? quotesFor(sol, { waitMs: 4000 }).catch(() => ({})) : {},
    far.length ? refreshNow(far, 60000).catch(() => {}) : null,
    lookup.length ? solanaRows([...new Set(lookup)]).catch(() => {}) : null,
    verdicts.length && calmSells ? checkCoins(verdicts).catch(() => {}) : null,
  ]);
  const added = [];
  for (const [ik, it, k, hit] of ready) {
    let p = null;
    if (it.chain === "solana") {
      const q = quotes[it.addr];
      if (q?.price > 0 && q.status !== "conflict" && q.status !== "unverified") p = { price: q.price, mcap: num(q.mcap) ?? num(hit.row.marketCap), liq: num(q.liq) ?? num(hit.row.liquidity?.usd), at: Date.now() };
    } else if (it.chain) {
      const r = chainRow(it.chain, it.addr);
      const at = chainReadAt(it.chain, it.addr);
      if (r && Date.now() - at < 90000) p = { price: Number(r.priceUsd), mcap: num(r.marketCap), liq: num(r.liquidity?.usd), at };
    } else p = { price: Number(hit.row.priceUsd), mcap: num(hit.row.marketCap), liq: null, at: hit.at };
    if (!(p?.price > 0)) continue; // tried again next turn, up to 12 minutes
    // almost no money in its pool or curve: nobody could sell more than a few dollars, so it isn't called
    // (people's own calls and the site's signals were made already: they stay on the record)
    if (it.chain && !it.f.given && p.liq != null && p.liq < 1000) {
      if (now - it.at < 3 * 60000) continue;
      inbox.delete(ik);
      W.stats.thin++;
      continue;
    }
    // a misread price never starts a callout (SKYNET, Dec 2026: one source said $0.00000026 for a coin trading at $0.0038 for days,
    // a "+1,500,000%" call): a pool can't hold more than twice the coin's market cap, and the price must agree with the coin's own list
    // row within 3x. Tried again next turn (another read), then dropped.
    const rowPrice = Number(hit.row?.priceUsd);
    if (!it.f.given && ((p.mcap > 0 && p.liq > 2.5 * p.mcap) || (rowPrice > 0 && (p.price / rowPrice > 3 || rowPrice / p.price > 3)))) {
      if (now - it.at < 3 * 60000) continue;
      inbox.delete(ik);
      W.stats.badPrice = (W.stats.badPrice || 0) + 1;
      continue;
    }
    // a "10x" is said with the price it is called at
    if (it.src === "run" && it.chain === "solana") {
      const ref = checkedRefsOf(it.addr)?.[0];
      if (!(ref > 0) || p.price / ref < 2) {
        inbox.delete(ik);
        continue;
      }
      it.f.x = Number((p.price / ref).toFixed(p.price / ref < 10 ? 2 : 1));
      it.tier = tierOf(p.price / ref, TIERS);
      const last = W.last.get(`run|${k}`);
      if (last && now - last.t < DAY && it.tier <= last.tier) {
        inbox.delete(ik);
        continue;
      }
    }
    inbox.delete(ik);
    insert(it, k, hit.row, p);
    added.push(hit.row);
  }
  if (added.length) noteLogos(added, 60);
}

/* ---------- following every called coin ---------- */
// A new reading of a coin's price. A call's high counts only when this reading and the one before it both reached it.
function reading(c, now) {
  if (!(now?.price > 0) || (c.seen && now.at <= c.seen)) return;
  const sure = c.seen ? Math.min(c.p, now.price) : 0;
  c.p = now.price;
  c.seen = now.at;
  if (now.mcap > 0) c.m = now.mcap;
  if (now.liq != null) c.l = now.liq;
  c.miss = 0;
  if (sure > 0)
    for (const id of c.ids) {
      const x = W.calls.get(id);
      if (x && sure > x.pk) {
        x.pk = sure;
        x.kt = now.at;
      }
    }
  W.dirty = true;
}
function follow() {
  for (const [k, c] of W.coins) {
    const hit = W.idx.get(k);
    const n = hit ? nowOf(k, hit) : k.startsWith("solana:") ? nowOf(k, null) : null;
    if (n) {
      if (c.dead && (n.liq == null || n.liq >= 1000)) delete c.dead;
      reading(c, n);
      if (hit?.row?.info?.imageUrl && !c.icon) c.icon = hit.row.info.imageUrl;
      W.stats.followed++;
    }
  }
}
// Coins no list holds any more: asked for on their own, the ones called most recently first
async function followRest() {
  const now = Date.now();
  const late = [];
  for (const c of W.coins.values()) {
    if (!c.chain || !c.ids.length) continue;
    const newest = W.calls.get(c.ids[c.ids.length - 1])?.t || 0;
    const age = now - newest;
    const every = c.dead ? 3 * 3600000 : age < 6 * 3600000 ? 4 * 60000 : age < DAY ? 10 * 60000 : age < 3 * DAY ? 30 * 60000 : 60 * 60000;
    if (now - Math.max(c.seen || 0, c.asked || 0) > every) late.push([age, c]);
  }
  if (!late.length) return;
  late.sort((a, b) => a[0] - b[0]);
  const gone = (c) => {
    // two misses half an hour apart: nothing trades it any more
    c.miss = (c.miss || 0) + 1;
    c.missAt ||= now;
    if (c.miss >= 2 && now - c.missAt > 30 * 60000 && !c.dead) {
      c.dead = now;
      W.dirty = true;
    }
  };
  const sol = late.filter((x) => x[1].chain === "solana").slice(0, 50).map((x) => x[1]);
  const jobs = [];
  if (sol.length)
    jobs.push(
      getJson(`${JUP}/price/v3?ids=${sol.map((c) => c.addr).join(",")}`).then((j) => {
        W.stats.jup++;
        for (const c of sol) {
          c.asked = now;
          const p = num(j?.[c.addr]?.usdPrice);
          const liq = num(j?.[c.addr]?.liquidity);
          if (p > 0 && !(liq != null && liq < 100)) {
            const perCoin = c.m > 0 && c.p > 0 ? c.m / c.p : 0;
            c.missAt = 0;
            delete c.dead;
            reading(c, { price: p, mcap: perCoin ? p * perCoin : null, liq, at: now });
          } else gone(c);
        }
      })
    );
  const other = late.find((x) => x[1].chain !== "solana" && x[1].pool);
  if (other) {
    const chain = other[1].chain;
    const list = late.filter((x) => x[1].chain === chain && x[1].pool).slice(0, 30).map((x) => x[1]);
    jobs.push(
      getJson(`${DS}/latest/dex/pairs/${encodeURIComponent(chain)}/${list.map((c) => encodeURIComponent(c.pool)).join(",")}`).then((j) => {
        W.stats.dex++;
        const by = new Map((j?.pairs || []).map((p) => [norm(p.pairAddress || ""), p]));
        for (const c of list) {
          c.asked = now;
          const p = by.get(norm(c.pool));
          const liq = num(p?.liquidity?.usd);
          if (Number(p?.priceUsd) > 0 && norm(p.baseToken?.address || "") === c.addr && !(liq != null && liq < 300 && !/fun|curve|dbc|launch/i.test(p.dexId || ""))) {
            c.missAt = 0;
            delete c.dead;
            reading(c, { price: Number(p.priceUsd), mcap: num(p.marketCap) || num(p.fdv), liq, at: now });
          } else gone(c);
        }
      })
    );
  }
  const done = await Promise.allSettled(jobs);
  W.stats.errors += done.filter((d) => d.status === "rejected").length;
}

/* ---------- what the page shows ---------- */
// hidden: the coin failed the scam check after it was called (it still counts in its caller's record, as a loss)
const isHidden = (c) => {
  if (c.chain === "solana") return globalThis.__ccSafety?.map?.get(c.addr)?.ok === false;
  if (!c.chain) return false;
  const v = chainVerdict(c.chain, c.addr);
  return Boolean(v && !v.ok && !v.wait && !v.unchecked);
};
const coinView = (c) => ({ c: c.chain, a: c.addr, y: c.sym || "", n: c.name || "", i: c.icon || "", p: c.p, m: c.m ? Math.round(c.m) : null, l: c.l != null ? Math.round(c.l) : null, b: c.born || null, at: c.seen || null, d: c.dead ? 1 : undefined });
function callView(x, c, now) {
  const others = [];
  const seen = new Set([x.s]);
  for (const id of c.ids) {
    const o = W.calls.get(id);
    if (!o || seen.has(o.s) || Math.abs(o.t - x.t) > DAY) continue;
    seen.add(o.s);
    others.push(o.s);
  }
  return { id: x.id, s: x.s, t: x.t, p0: x.p0, m0: x.m0 ? Math.round(x.m0) : null, pk: x.pk, kt: x.kt, f: x.f, o: others.length ? others : undefined, ...coinView(c) };
}
function sortedCalls() {
  if (!W.sortedAt || Date.now() - W.sortedAt > 60000) {
    W.sorted = [...W.calls.values()].sort((a, b) => b.t - a.t);
    W.sortedAt = Date.now();
  }
  return W.sorted;
}
const nowX = (x, c) => (c.dead ? 0 : c.p / x.p0);

/** A page of the feed. sort: new | now (best since the call) | peak (highest reached) | run (biggest multiples) */
export function worldFeed({ src = "", chain = "", min = 0, sort = "new", from = 0, n = 40, coin = "", within = 0, people = false } = {}) {
  start();
  const now = Date.now();
  const want = src ? new Set(src.split(",")) : null;
  const rows = [];
  let hid = 0;
  const lim = within ? Math.min(within, SHOWN) : SHOWN;
  for (const x of sortedCalls()) {
    if (now - x.t > lim) break;
    if (want && !want.has(x.s)) continue;
    if (people && !PEOPLE.has(x.s)) continue;
    const c = W.coins.get(x.k);
    if (!c || (chain && (chain === "exchanges" ? c.chain : c.chain !== chain))) continue;
    if (coin && c.addr !== coin) continue;
    // how far it got: since the call, or (big winners) since its launch when it was called
    if (min && Math.max(x.pk / x.p0, nowX(x, c), x.s === "run" ? x.f.x || 0 : 0) < min) continue;
    if (isHidden(c)) {
      hid++;
      continue;
    }
    rows.push([x, c]);
    if (sort === "new" && rows.length >= from + n + 1) break;
  }
  if (sort === "now") rows.sort((a, b) => nowX(b[0], b[1]) - nowX(a[0], a[1]));
  else if (sort === "peak") rows.sort((a, b) => b[0].pk / b[0].p0 - a[0].pk / a[0].p0);
  const page = rows.slice(from, from + n);
  // a streaming creator's or a calling wallet's public name (pump.fun profile, .sol), never invented
  const walletOf = (x, c) => (x.s === "live" ? x.f?.u || W.liveBy?.get(c.addr) || "" : x.s === "wallet" ? x.f?.w || "" : "");
  const wallets = page.map(([x, c]) => walletOf(x, c)).filter(Boolean);
  const names = wallets.length ? namesFor(wallets) : {};
  return {
    calls: page.map(([x, c]) => {
      let v = callView(x, c, now);
      const w = walletOf(x, c);
      if (x.s === "live" && w && !x.f?.u) v = { ...v, f: { ...v.f, u: w } };
      return w && names[w] ? { ...v, who: names[w] } : v;
    }),
    more: rows.length > from + n,
    ts: now,
  };
}

function buildSums() {
  const now = Date.now();
  const bySrc = {};
  const byChain = {};
  const day = { calls: 0, judged: 0, up: 0, x2: 0 };
  const best = { day: [], week: [] };
  const buzz = new Map();
  const hours = Array(24).fill(0); // calls in each of the last 24 hours, oldest first
  const recent = []; // the last hour, for the radar
  const rec = (s) => (bySrc[s] ||= { day: 0, week: 0, moves: [], peaks: [], lost: 0, best: null, last: 0 });
  for (const x of sortedCalls()) {
    const age = now - x.t;
    if (age > SHOWN) break; // everything the page shows is from the last 48 hours
    const c = W.coins.get(x.k);
    if (!c) continue;
    const hidden = isHidden(c);
    const lost = hidden || c.dead;
    const cur = lost ? 0 : c.p / x.p0;
    const peak = x.pk / x.p0;
    const r = rec(x.s);
    r.week++;
    if (x.t > r.last) r.last = x.t;
    if (age < DAY) {
      r.day++;
      day.calls++;
      hours[23 - Math.floor(age / 3600000)]++;
      if (peak >= 2) day.x2++;
      if (!hidden) {
        byChain[c.chain] = (byChain[c.chain] || 0) + 1;
        if (age < 3600000 && recent.length < 70) recent.push({ id: x.id, s: x.s, t: x.t, p0: x.p0, pk: x.pk, f: x.f, ...coinView(c) });
      }
    }
    if (age >= JUDGE_AFTER) {
      r.moves.push((cur - 1) * 100);
      r.peaks.push(peak);
      if (lost) r.lost++;
      if (!hidden && (!r.best || peak > r.best.x)) r.best = { x: peak, y: c.sym, c: c.chain, a: c.addr, i: c.icon || "" };
      if (age < DAY) {
        day.judged++;
        if (cur > 1) day.up++;
      }
    }
    if (!hidden && !c.dead && peak >= 1.2) {
      if (age < DAY) best.day.push([peak, x, c]);
      best.week.push([peak, x, c]);
    }
    if (!hidden && !c.dead && age < DAY) {
      const b = buzz.get(x.k) || { c, by: new Map(), first: x };
      const had = b.by.get(x.s);
      if (!had || x.t > had.t) b.by.set(x.s, x);
      if (x.t < b.first.t) b.first = x;
      buzz.set(x.k, b);
    }
  }
  // the same coin called by five sources is one winner, by its earliest call
  const top = (list, n) => {
    const seen = new Set();
    return list
      .sort((a, b) => b[0] - a[0])
      .filter(([, x]) => !seen.has(x.k) && seen.add(x.k))
      .slice(0, n)
      .map(([, x, c]) => callView(x, c, now));
  };
  const sources = SOURCE_IDS.filter((s) => bySrc[s]).map((s) => {
    const r = bySrc[s];
    const n = r.moves.length;
    return {
      s,
      day: r.day,
      week: r.week,
      judged: n,
      up: n ? Math.round((r.moves.filter((m) => m > 0).length / n) * 100) : null,
      x2: n ? Math.round((r.peaks.filter((p) => p >= 2).length / n) * 1000) / 10 : null,
      mid: n ? Number(median(r.moves).toFixed(1)) : null,
      midPeak: n ? Number(((median(r.peaks) - 1) * 100).toFixed(1)) : null,
      lost: n ? Math.round((r.lost / n) * 1000) / 10 : null,
      best: r.best ? { ...r.best, x: Number(r.best.x.toFixed(2)) } : null,
      last: r.last,
    };
  });
  const club = (W.winners || [])
    .filter((w) => w.x >= CLUB_X)
    .sort((a, b) => b.x - a.x)
    .map((w) => {
      const hit = W.idx.get(w.k);
      const n = hit && nowOf(w.k, hit);
      if (!n) return null;
      const r = hit.row;
      const c = W.coins.get(w.k);
      if (c && isHidden(c)) return null;
      const i = w.k.indexOf(":");
      return { c: w.k.slice(0, i), a: w.k.slice(i + 1), y: r.baseToken.symbol, n: r.baseToken.name, i: r.info?.imageUrl || r.image || "", x: Number(w.x.toFixed(w.x < 10 ? 2 : 1)), age: w.age || undefined, p: n.price, m: n.mcap ? Math.round(n.mcap) : null, l: n.liq != null ? Math.round(n.liq) : null, v: Math.round(Number(r.volume?.h24 || 0)), s: c ? [...new Set(c.ids.map((id) => W.calls.get(id)?.s).filter(Boolean))] : [] };
    })
    .filter(Boolean)
    .slice(0, 200);
  const hot = [...buzz.values()]
    .filter((b) => b.by.size >= 2)
    .sort((a, b) => b.by.size - a.by.size || Math.max(...[...b.by.values()].map((x) => x.t)) - Math.max(...[...a.by.values()].map((x) => x.t)))
    .slice(0, 40)
    .map((b) => ({ ...coinView(b.c), x: Number((b.c.p / b.first.p0).toFixed(3)), first: b.first.t, by: [...b.by.values()].sort((x, y) => x.t - y.t).map((x) => ({ s: x.s, t: x.t, f: x.f, p0: x.p0 })) }));
  W.sums = {
    at: now,
    day: { calls: day.calls, judged: day.judged, up: day.judged ? Math.round((day.up / day.judged) * 100) : null, x2: day.x2 },
    chains: Object.entries(byChain).sort((a, b) => b[1] - a[1]).map(([c, n]) => [c || "exchanges", n]),
    sources,
    club,
    hot,
    hours,
    recent,
    themes: W.themes || [],
    best: { day: top(best.day, 24), week: top(best.week, 40) },
  };
}
export function worldSums() {
  start();
  if (!W.sums) buildSums();
  return W.sums;
}

/* ---------- keeping ---------- */
function load() {
  if (W.loaded) return;
  W.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const from = Date.now() - KEEP;
    for (const c of j.coins || []) W.coins.set(c.k, { ...c, sym: String(c.sym || "").replace(/^\$+/, ""), ids: [] });
    for (const x of j.calls || []) {
      const c = W.coins.get(x.k);
      if (!c || x.t < from || !(x.p0 > 0)) continue;
      W.calls.set(x.id, x);
      c.ids.push(x.id);
      const lk = `${x.s}|${x.k}`;
      const tier = x.s === "run" ? tierOf(x.f?.x || 0, TIERS) : x.s === "ex" ? tierOf(x.f?.g || 0, EX_TIERS) : 0;
      const l = W.last.get(lk);
      if (!l || x.t >= l.t) W.last.set(lk, { t: x.t, tier: Math.max(tier, l && x.t - l.t < DAY ? l.tier : 0) });
    }
    for (const [k, c] of W.coins) if (!c.ids.length) W.coins.delete(k);
    W.n = Number(j.n) || W.calls.size;
  } catch {}
}
function prune(keep = KEEP, max = MAX_CALLS) {
  const from = Date.now() - keep;
  const drop = [];
  // too old, or a robot's call recorded at a misread price: a market cap under $500 at the call can't be true for a coin that
  // passed the $1,000 pool check (a pool holds at most twice the market cap)
  for (const x of W.calls.values()) if (x.t < from || (x.s !== "wallet" && x.s !== "sig" && x.m0 != null && x.m0 < 500)) drop.push(x.id);
  if (W.calls.size - drop.length > max) {
    const left = [...W.calls.values()].filter((x) => x.t >= from).sort((a, b) => a.t - b.t);
    for (const x of left.slice(0, left.length - max)) drop.push(x.id);
  }
  if (!drop.length) return;
  const gone = new Set(drop);
  for (const id of drop) {
    const c = W.coins.get(W.calls.get(id)?.k);
    W.calls.delete(id);
    if (c) {
      c.ids = c.ids.filter((i) => !gone.has(i));
      if (!c.ids.length) W.coins.delete(c.k);
    }
  }
  for (const [k, l] of W.last) if (l.t < Date.now() - DAY) W.last.delete(k);
  W.sortedAt = 0;
  W.dirty = true;
}
function save() {
  if (!W.dirty || Date.now() - W.savedAt < 3 * 60000) return;
  W.savedAt = Date.now();
  W.dirty = false;
  const coins = [...W.coins.values()].map(({ ids, ...c }) => c);
  fs.promises.writeFile(FILE, JSON.stringify({ ts: Date.now(), n: W.n, coins, calls: [...W.calls.values()] })).catch(() => {});
}

/* ---------- the robot ---------- */
async function turn() {
  if (W.busy) return;
  W.busy = true;
  try {
    load();
    const ease = easeLevel();
    if (!ease) await listen();
    if (Date.now() - W.idxAt > 25000) {
      buildIndex();
      follow();
      if (ease < 2) scan();
    }
    if (ease < 2) {
      await take();
      await followRest();
    }
    if (!W.sums || Date.now() - W.sums.at > 30000) buildSums();
    if (W.stats.turns++ % 30 === 0) prune();
    save();
    beat("world");
  } catch (e) {
    beat("world", e);
  } finally {
    W.busy = false;
  }
}
function start(again) {
  if (W.on && !again) return;
  W.on = true;
  clearInterval(W.timer);
  W.busy = false;
  onMemoryShort("world", () => prune(2 * DAY, 6000));
  W.timer = setInterval(turn, 10000);
  W.timer.unref?.();
}
export function startWorldCalls() {
  registerRobot({ id: "world", name: "World callout robot", job: "Hears coins called all over the world, checks each one and follows its real result", everyMs: 15000, restart: () => start(true) });
  start(false);
  setTimeout(turn, 20000).unref?.();
}
export function worldStatus() {
  const now = Date.now();
  return {
    running: Boolean(W.on),
    calls: W.calls.size,
    coinsFollowed: W.coins.size,
    dead: [...W.coins.values()].filter((c) => c.dead).length,
    inbox: inbox.size,
    index: W.idx.size,
    indexSecondsAgo: W.idxAt ? Math.round((now - W.idxAt) / 1000) : null,
    heardMinutesAgo: Object.fromEntries(Object.entries(W.heardAt).map(([k, t]) => [k, Math.round((now - t) / 6000) / 10])),
    ...W.stats,
  };
}
