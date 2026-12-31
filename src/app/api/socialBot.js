// Post and reel robot (started in instrumentation.js, a turn every 5 s): the real posts on X and Instagram that coins
// were made from, for the Community page's X and Instagram categories and the coin page.
//   Hearing: a coin's makers put the post it comes from in its profile. The site's robots leave those links in
//   socialInbox.js while they read coins: every new one (pumpFinder.js), Jupiter's lists, DexScreener's pairs, profiles
//   and boosts, pump.fun's search. Visitors can add a post too.
//   The crypto press: news sites quote posts inside their articles; pressPosts.js reads their public feeds (field w:
//   which sites quoted it). Only posts that speak about crypto, or come from a name of the crypto world, are kept.
//   Checking: each post is asked for at X's or Instagram's own embed service (oEmbed, free, no key). A post that was
//   deleted, made private or can't be embedded is dropped and looked at again a day later. Of an X post its text, writer
//   and language are kept, as X's service gives them for showing (they are what a visitor reads while the real post
//   loads); of an Instagram post nothing but the fact that it can be shown (Instagram allows no more).
//   Filtering (socialWords.js): slurs, sexual content, "free airdrop" posts; an advert for a coin is shown only while
//   that coin passes the site's scam check. Three visitors reporting a post hide it.
//   Following: the coins made from each post keep their real market cap, liquidity and volume (the site's own lists,
//   Jupiter, the all-chains robot). A coin is named on a post only when it passes the same checks as the coin table.
// The posts themselves are drawn by X and Instagram in the visitor's browser. Nothing is invented: no made-up posts,
// likes or writers. Kept in a temp file; socialSeed.json holds the links of the first days (numbers only, no texts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { socialInbox, heardLinks } from "./socialInbox";
import { igTurn, igStatus } from "./igDiscovery";
import { badWords, isAdvert, isCrypto, isMarket, topicsOf, indianVoice } from "./socialWords";
import { readPress, pressLoad, pressSaved, pressStatus, PRESS } from "./pressPosts";
import { parsePost, postLink, postTime, BIG_NAMES } from "../socialLinks";
import { chainRow, chainReadAt } from "./chainCoins";
import { checkCoins } from "./coinSafety";
import { cexAll } from "./cexCoins";
import { withCheckedChanges, checkedRefsOf } from "./priceBot";
import { isGenuine } from "../coinQuality";
import { noteLogos } from "./logoBot";
import SEED from "./socialSeed.json";
import SHAPES from "./instaShapes.json";

const FILE = path.join(os.tmpdir(), "createcrypto-social-v1.json");
const JUP = "https://lite-api.jup.ag/tokens/v2";
const DAY = 864e5;
// the X page shows posts of the last 48 hours only (older ones stay for the coin pages they belong to)
const FRESH = 2 * DAY;
// "Up 500%+": posts behind coins up this much in 24 hours (or since launch for a coin under a day old)
const WIN = 500;
const isFresh = (p, now = Date.now()) => p.k === "x" && p.at > 0 && now - p.at < FRESH;
// Community's Instagram page too shows only posts of the last 48 hours (the post's time is in its address); older ones
// stay for the coin pages they belong to
const freshI = (p, now = Date.now()) => p.k === "i" && p.at > 0 && now - p.at < FRESH;
// big names who also write about everything else: their posts count as crypto only when they say so
const WIDER = new Set("elonmusk sama openai xai grok gork x jack ye kanyewest snoopdogg mrbeast garyvee realdonaldtrump potus whitehouse nayibbukele unusual_whales polymarket kalshi davidsacks47 cynthialummis gensler secgov".split(" "));
const MAX = { x: 9000, i: 3000, press: 5000 };
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Instagram posts looked at by hand: how tall each one's picture is for its width, which ones play inside this site, which
// speak about crypto, and which stay out ("Watch on Instagram" only, politics, violence, children). A post not in here
// needs a coin that passes, a second coin, the press or a visitor behind it to be shown.
const LEAVE = new Set(SHAPES.leave);
const TALKS = new Set(SHAPES.crypto);
const seenBy = (id) => (SHAPES.plays[id] ? { r: SHAPES.plays[id], pl: 1 } : SHAPES.pictures[id] ? { r: SHAPES.pictures[id], pl: 0 } : null);

const S = (globalThis.__prSocial ||= {
  posts: new Map(), // "x:123" -> { key, k, id, by, nm, tx, lg, reel, med, at, f, n, c: [coin keys], st, ck, bad, q, v }
  coins: new Map(), // "chain:addr" -> { y, n, i, m, l, v1, v24, h1, h24, b, t, pk, cv, z, ps: [post keys] }
  gone: new Map(), // posts that can't be shown -> when they were asked for
  lists: null, // the posts in each order, rebuilt every 15 s
  builtAt: 0,
  loaded: false,
  busy: false,
  dirty: false,
  savedAt: 0,
  at: {},
  pausedX: 0,
  pausedI: 0,
  igCalls: [],
  asks: new Map(), // visitor -> times it added or reported something
  stats: { turns: 0, heard: 0, checked: 0, gone: 0, failed: 0, jup: 0, bad: 0, added: 0, reported: 0 },
});

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const due = (what, every) => {
  if (Date.now() - (S.at[what] || 0) < every) return false;
  S.at[what] = Date.now();
  return true;
};
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—" };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.slice(/x/i.test(e[1]) ? 2 : 1), /x/i.test(e[1]) ? 16 : 10) || 32)) : ENT[e.toLowerCase()] || m));

/* ---------- hearing ---------- */
function attach(p, ck, info) {
  const names = `${info?.y || ""} ${info?.n || ""}`;
  if (badWords(names)) return;
  let c = S.coins.get(ck);
  if (!c) S.coins.set(ck, (c = { ps: [], t: 0 }));
  if (info?.y) c.y = clean(info.y, 16).replace(/^\$+/, "");
  if (info?.n) c.n = clean(info.n, 40);
  if (info?.i) c.i = String(info.i).slice(0, 300);
  if (num(info?.m) && !c.m) c.m = num(info.m);
  if (num(info?.b) > 1.5e12 && !(c.b < info.b)) c.b = Math.round(num(info.b));
  if (num(info?.k) > (c.pk || 0)) c.pk = Math.round(num(info.k));
  if (!c.ps.includes(p.key)) c.ps.push(p.key);
  if (!p.c.includes(ck)) {
    p.n++;
    if (p.c.length < 40) p.c.push(ck);
    if (c.b) p.last = Math.max(p.last || 0, c.b); // when a coin was last made from it
  }
}
function put(link, coins, extra) {
  const g = S.gone.get(link.key);
  if (g && Date.now() - g < DAY) return null;
  let p = S.posts.get(link.key);
  const list = coins.filter(([, info]) => !badWords(`${info?.y || ""} ${info?.n || ""}`));
  if (!p) {
    if (!list.length && !extra?.v && !extra?.w && !extra?.ig) return null;
    p = { key: link.key, k: link.k, id: link.id, by: link.by || "", reel: link.reel || undefined, at: postTime(link.k, link.id), f: Date.now(), h: Date.now(), n: 0, c: [], st: 0, ck: 0, ...extra };
    S.posts.set(link.key, p);
    S.stats.heard++;
  }
  if (link.reel) p.reel = true;
  for (const [ck, info] of list) attach(p, ck, info);
  S.dirty = true;
  return p;
}
/** A post quoted by a crypto news site, with the article's time */
function pressPut(link, siteId, at) {
  // a quoted X post older than 48 hours can never be shown on the X page: don't ask X about it
  if (link.k === "x" && !S.posts.has(link.key) && !isFresh({ k: "x", at: postTime("x", link.id) })) return;
  const p = S.posts.get(link.key) || put(link, [], { w: [siteId], f: Math.min(at, Date.now()) });
  if (!p) return;
  if (!p.w?.includes(siteId)) p.w = [...(p.w || []), siteId].slice(-4);
  S.dirty = true;
}
/** A fresh post of a crypto account or hashtag on Instagram (igDiscovery.js, with the owner's Meta key) */
// an X post's topics from its words; India's voices the owner picked count as India whatever they write about
const xTopics = (p) => {
  const t = topicsOf(`${p.tx || ""} ${p.by || ""}`);
  return (indianVoice(p.by) && !t.includes("i") ? `${t}i` : t) || undefined;
};
// a post's topics: from its words (X), or from its caption when Instagram's reader met it (letters only)
const tpOf = (p) => `${p.tp || ""}${p.ti || ""}`;
function igPut(m) {
  const link = parsePost(m.url);
  if (!link || link.k !== "i") return;
  const p = S.posts.get(link.key) || put(link, [], { ig: 1, cr: 1, f: Math.min(m.at, Date.now()) });
  if (!p) return;
  p.ig = 1;
  p.cr = 1;
  if (m.reel) p.reel = true;
  if (m.mw) p.mw = m.mw; // the coins and markets its caption names (never the caption): Buy / Futures on the card
  if (m.ti) p.ti = m.ti; // its caption's topics (letters only), India for India's own accounts
  S.dirty = true;
}
function takeInbox() {
  for (const [key, e] of socialInbox) {
    socialInbox.delete(key);
    put(e.p, [...e.c]);
  }
}
async function getJson(url, ms = 9000) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(ms), headers: { Accept: "application/json" } });
  if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status });
  return r.json();
}
const hearJup = (t) => heardLinks("solana", t?.id, { y: t?.symbol, n: t?.name, i: t?.icon, m: t?.mcap, b: Date.parse(t?.createdAt || t?.firstPool?.createdAt || "") || 0 }, [t?.twitter, t?.website, t?.telegram]);

/* ---------- checking a post at X's and Instagram's own embed service ---------- */
async function checkX(p) {
  const r = await fetch(`https://publish.x.com/oembed?${new URLSearchParams({ url: postLink({ ...p, by: "i" }), omit_script: "1", dnt: "true" })}`, { cache: "no-store", signal: AbortSignal.timeout(9000) });
  if (r.status === 404 || r.status === 403 || r.status === 410) return lose(p);
  if (!r.ok) {
    if (r.status === 429 || r.status >= 500) S.pausedX = Date.now() + 60000;
    throw new Error(`X ${r.status}`);
  }
  const j = await r.json();
  const m = /<p([^>]*)>([\s\S]*?)<\/p>/.exec(j.html || "");
  const raw = decode((m?.[2] || "").replace(/<br\s*\/?>/gi, "\n").replace(/([\p{L}\p{N}.,!?:;%)])<a /gu, "$1 <a ").replace(/<[^>]+>/g, "")); // (X leaves out the space before some of its links)
  p.med = /pic\.(twitter|x)\.com\/\w+/.test(raw) || undefined;
  p.ln = /t\.co\/\w+/.test(raw) || undefined; // it carries a link, whose preview only X's own frame can draw
  p.tx = raw.replace(/(https?:\/\/)?(t\.co|pic\.(twitter|x)\.com)\/\w+/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 500);
  p.lg = /lang="([a-z-]{2,7})"/i.exec(m?.[1] || "")?.[1] || undefined;
  p.nm = clean(j.author_name, 50);
  p.by = /\.com\/([A-Za-z0-9_]{1,20})/.exec(j.author_url || "")?.[1] || p.by;
  // quoted in the press, but about something else
  if (p.w && !p.n && !p.v && !isCrypto(p.tx) && (!BIG_NAMES.has((p.by || "").toLowerCase()) || WIDER.has((p.by || "").toLowerCase()))) return lose(p);
  keepIt(p);
}
async function checkI(p) {
  S.igCalls = S.igCalls.filter((t) => Date.now() - t < 3600000);
  if (S.igCalls.length >= 850) return; // Instagram allows 1,000 an hour
  S.igCalls.push(Date.now());
  const r = await fetch(`https://graph.facebook.com/v25.0/instagram_oembed?${new URLSearchParams({ url: postLink(p), omitscript: "true" })}`, { cache: "no-store", signal: AbortSignal.timeout(9000) });
  await r.arrayBuffer().catch(() => {}); // only whether it can be shown matters
  if (r.status === 400 || r.status === 404 || r.status === 403) {
    // refused for this post, or for this server? Only a run of refusals means the server
    S.igNo = (S.igNo || 0) + 1;
    if (S.igNo < 12) return lose(p);
    S.pausedI = Date.now() + 15 * 60000;
    S.igNo = 0;
    throw new Error("Instagram refuses");
  }
  if (!r.ok) {
    S.pausedI = Date.now() + 5 * 60000;
    throw new Error(`Instagram ${r.status}`);
  }
  S.igNo = 0;
  keepIt(p);
}
function keepIt(p) {
  p.st = 1;
  p.ck = Date.now();
  delete p.re;
  p.bad = badWords(`${p.tx || ""} ${p.nm || ""} ${p.by || ""}`) || undefined;
  p.ad = isAdvert(p.tx, p.c.slice(0, 6).map((k) => S.coins.get(k)?.y)) || undefined;
  p.cr = isCrypto(p.tx) || undefined;
  p.mk = p.k === "x" ? (isMarket(p.tx) ? 1 : 0) : undefined;
  p.tp = xTopics(p);
  if (p.bad) S.stats.bad++;
  S.stats.checked++;
  S.dirty = true;
}
function lose(p) {
  S.posts.delete(p.key);
  S.gone.set(p.key, Date.now());
  if (S.gone.size > 6000) S.gone.delete(S.gone.keys().next().value);
  for (const ck of p.c) {
    const c = S.coins.get(ck);
    if (!c) continue;
    c.ps = c.ps.filter((k) => k !== p.key);
    if (!c.ps.length) S.coins.delete(ck);
  }
  S.stats.gone++;
  S.dirty = true;
}
async function checkPosts(nx, ni) {
  const now = Date.now();
  const x = [], i = [], old = [];
  for (const p of S.posts.values()) {
    if (now - (p.try || 0) < 120000) continue;
    // a press-only X post past 48 hours will never be shown
    if (p.k === "x" && !p.st && p.w && !p.n && !p.v && !isFresh(p, now)) {
      lose(p);
      continue;
    }
    if (!p.st || p.re) (p.k === "x" ? x : i).push(p);
    else if (now - p.ck > 3 * DAY) old.push(p); // a post its writer deleted must go here too
  }
  // the ones people would see first: worth the most now, then the newest
  const worth = (p) => Math.max(0, ...p.c.slice(0, 8).map((k) => S.coins.get(k)?.m || 0)) + p.n * 3000 + (p.re || p.v ? 1e12 : 0) + (isFresh(p, now) ? 5e12 : 0) + (p.w ? (now - (p.at || p.f) < 4 * DAY ? 1e7 : 15000) : 0);
  const order = (l) => l.map((p) => [worth(p), p]).sort((a, b) => b[0] - a[0] || b[1].f - a[1].f).map((e) => e[1]);
  const jobs = [...(now > S.pausedX ? order(x).slice(0, nx) : []), ...(now > S.pausedI ? order(i).slice(0, ni) : [])];
  if (jobs.length < nx) jobs.push(...old.sort((a, b) => a.ck - b.ck).slice(0, 2));
  let k = 0;
  const work = async () => {
    while (k < jobs.length) {
      const p = jobs[k++];
      p.try = Date.now();
      try {
        await (p.k === "x" ? checkX(p) : checkI(p));
      } catch {
        S.stats.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, jobs.length) }, work));
}

/* ---------- the coins made from them ---------- */
function readRow(c, r, at) {
  const m = num(r.marketCap);
  // the highest market cap it held for two readings in a row
  if (m > 0 && c.m > 0 && c.t) c.pk = Math.max(c.pk || 0, Math.min(m, c.m));
  c.m = m;
  c.l = num(r.liquidity?.usd);
  c.p = num(r.priceUsd);
  c.v1 = num(r.volume?.h1);
  c.v24 = num(r.volume?.h24);
  c.h1 = num(r.priceChange?.h1);
  c.h24 = num(r.priceChange?.h24);
  c.tx6 = r.txns?.h6 ? Number(r.txns.h6.buys || 0) + Number(r.txns.h6.sells || 0) : undefined;
  c.cv = r.onCurve || undefined;
  const born = typeof r.createdAt === "number" ? r.createdAt : Date.parse(r.createdAt || "");
  if (born > 0) c.b = born < 1e12 ? born * 1000 : born;
  const b = r.baseToken || {};
  if (b.symbol && !c.y) c.y = clean(b.symbol, 16).replace(/^\$+/, "");
  if (b.name && !c.n) c.n = clean(b.name, 40);
  if (r.info?.imageUrl && !c.i) c.i = String(r.info.imageUrl).slice(0, 300);
  c.t = at;
  c.z = m >= 4000 ? 0 : (c.z || 0) + 1;
}
const every = (c) => (!c.t ? 0 : c.m >= 50000 ? 3 * 60000 : c.m >= 4000 ? 9 * 60000 : c.z < 3 ? 40 * 60000 : DAY);
async function figures() {
  const now = Date.now();
  const idx = globalThis.__prWorld?.idx;
  const ask = [];
  for (const [ck, c] of S.coins) {
    if (now - c.t < every(c) || now - (c.a || 0) < 60000) continue;
    const i = ck.indexOf(":");
    const chain = ck.slice(0, i), addr = ck.slice(i + 1);
    // the site's own lists first: the same figures as everywhere else on the site
    const hit = idx?.get(ck);
    if (hit && now - hit.at < 5 * 60000 && hit.at > c.t) readRow(c, hit.row, hit.at);
    else if (chain !== "solana") {
      const r = chainRow(chain, addr);
      const at = chainReadAt(chain, addr);
      if (r && at > c.t) readRow(c, r, at);
      else if (!r) c.t = now;
    } else if (SOL.test(addr)) ask.push([c.t ? (c.m || 0) : 1e13, addr, c]);
  }
  if (!ask.length) return;
  const batch = ask.sort((a, b) => b[0] - a[0]).slice(0, 100);
  for (const [, , c] of batch) c.a = now;
  const j = await getJson(`${JUP}/search?query=${batch.map((b) => b[1]).join(",")}`, 12000);
  S.stats.jup++;
  const got = new Map((Array.isArray(j) ? j : []).map((t) => [t.id, t]));
  for (const [, addr, c] of batch) {
    const t = got.get(addr);
    if (!t) {
      c.t = now;
      c.m = null;
      c.z = (c.z || 0) + 1;
      continue;
    }
    hearJup(t); // its other link may be a post as well
    readRow(c, jupRow(t), now);
  }
}
function jupRow(t) {
  const vol = (s) => (s ? Number(s.buyVolume || 0) + Number(s.sellVolume || 0) : null);
  return {
    baseToken: { address: t.id, name: t.name || "", symbol: t.symbol || "" },
    info: { imageUrl: t.icon || "" },
    priceUsd: num(t.usdPrice),
    marketCap: num(t.mcap) ?? num(t.fdv),
    liquidity: { usd: num(t.liquidity) },
    volume: { h1: vol(t.stats1h), h24: vol(t.stats24h) },
    priceChange: { h1: num(t.stats1h?.priceChange), h24: num(t.stats24h?.priceChange) },
    txns: t.stats6h ? { h6: { buys: t.stats6h.numBuys, sells: t.stats6h.numSells } } : undefined,
    createdAt: t.firstPool?.createdAt || t.createdAt || null,
    onCurve: (Boolean(t.launchpad) && !t.graduatedPool) || undefined,
  };
}
const rowOf = (ck, c) => ({
  chainId: ck.slice(0, ck.indexOf(":")),
  baseToken: { address: ck.slice(ck.indexOf(":") + 1), name: c.n || c.y, symbol: c.y },
  info: { imageUrl: c.i || "" },
  priceUsd: c.p,
  marketCap: c.m,
  liquidity: { usd: c.l },
  volume: { h1: c.v1, h24: c.v24 },
  priceChange: { h1: c.h1, h24: c.h24 },
  txns: c.tx6 != null ? { h6: { buys: c.tx6, sells: 0 } } : undefined,
  createdAt: c.b || null,
  onCurve: c.cv,
});
const verdict = (ck) => {
  if (ck.startsWith("solana:")) {
    const v = globalThis.__ccSafety?.map?.get(ck.slice(7));
    return v ? v.ok === true && v.sell !== "no" : null;
  }
  const i = ck.indexOf(":");
  return Boolean(chainRow(ck.slice(0, i), ck.slice(i + 1))?.chainSafe);
};
/** May the coin be named on a post: figures read lately, a real market, and the site's scam check passed */
function passes(ck, c, now = Date.now()) {
  if (!(c.p > 0) || !(c.m >= 4000) || !c.y || now - c.t > 45 * 60000 || !(c.cv || c.l >= 1000)) return false;
  return verdict(ck) === true && isGenuine(rowOf(ck, c));
}
async function safety() {
  if ((globalThis.__ccSafety?.sellQ?.size || 0) > 40) return; // visitors' own coins are checked first
  const now = Date.now();
  const list = [];
  for (const [ck, c] of S.coins) if (ck.startsWith("solana:") && c.m >= 5000 && c.p > 0 && now - c.t < 20 * 60000 && (c.cv || c.l >= 1000) && verdict(ck) == null) list.push([c.m, ck.slice(7), c.p]);
  if (list.length) await checkCoins(list.sort((a, b) => b[0] - a[0]).slice(0, 15).map(([, mint, price]) => ({ mint, price })));
}

/* ---------- the pages ---------- */
// a coin's gain as its card shows it: the price robot's checked figure; a Solana coin under a day old only once checked
// (pools and lists each measure from another start)
const gainOf = (ck, c, r) => (c.b && Date.now() - c.b < DAY && ck.startsWith("solana:") && checkedRefsOf(ck.slice(7))?.[0] == null ? null : num(r?.priceChange?.h24));
// the same writer posting the same words twice is shown once
const dupKey = (p) => {
  const t = (p.tx || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 140);
  return t.length >= 24 ? `${(p.by || "").toLowerCase()}|${t}` : "";
};
function build() {
  const now = Date.now();
  const ok = new Map();
  for (const [ck, c] of S.coins) if (passes(ck, c, now)) ok.set(ck, c);
  const keys = [...ok.keys()];
  const rows = withCheckedChanges(keys.map((ck) => rowOf(ck, ok.get(ck))));
  const gains = new Map();
  keys.forEach((ck, i) => {
    const g = gainOf(ck, ok.get(ck), rows[i]);
    if (g != null) gains.set(ck, g);
  });
  // the X page: posts of the last 48 hours about crypto, futures, gold or commodities, each text once (the copy behind
  // the most coins, else the first one)
  const xShown = (p) => p.k === "x" && p.st === 1 && !p.bad && !p.hid && p.mk === 1 && isFresh(p, now);
  const twin = new Map();
  for (const p of S.posts.values()) {
    if (!xShown(p)) continue;
    const k = dupKey(p);
    const had = k && twin.get(k);
    if (k && (!had || p.n > had.n || (p.n === had.n && p.at < had.at))) twin.set(k, p);
  }
  const L = { x: [], i: [] };
  const makers = new Map();
  for (const p of S.posts.values()) {
    if (p.st !== 1 || p.bad || p.hid) continue;
    if (p.k === "x" && (!xShown(p) || (dupKey(p) && twin.get(dupKey(p)) !== p))) continue;
    const mine = p.c.filter((k) => ok.has(k)).sort((a, b) => ok.get(b).m - ok.get(a).m);
    if (mine.length) p.q = now;
    if (p.ad && !mine.length) continue; // an advert for a coin that doesn't pass
    if (p.k === "i" && !freshI(p, now)) continue; // the Instagram page: posts of the last 48 hours only
    if (p.k === "i" && (LEAVE.has(p.id) || (!mine.length && !p.q && p.n < 2 && !p.v && !p.w && !p.ig && !seenBy(p.id)))) continue; // Instagram gives no text to check
    const vol = Math.max(0, ...mine.map((k) => ok.get(k).v1 ?? (ok.get(k).v24 || 0) / 24));
    let one = p.f, last = p.last || p.f, top = 0; // its first and newest coin, and the most any of them was ever worth
    for (const k of p.c) {
      const c = S.coins.get(k);
      if (!c) continue;
      if (c.b && c.b < one) one = c.b;
      if (c.b > last) last = c.b;
      top = Math.max(top, c.pk || 0, c.m || 0);
    }
    const name = BIG_NAMES.has((p.by || "").toLowerCase());
    const old = (now - last) / DAY;
    // trading behind it now, being turned into coins now, then how far its coins ever got (fading with age)
    // a crypto account's post counts as much as a coin trading $2,500 an hour, less as it ages through its 48 hours
    const heat = vol + (p.k === "i" && (TALKS.has(p.id) || p.cr) ? 2500 / (1 + Math.max(0, now - (p.at || p.f)) / (12 * 3600e3)) : 0) + (tpOf(p).includes("i") ? 1500 / (1 + Math.max(0, now - (p.at || p.f)) / (12 * 3600e3)) : 0) + (old < 0.25 ? Math.min(p.n, 25) * 400 : 0) + (Math.min(400, Math.sqrt(top) / 4) + (name ? 150 : 0) + Math.min(p.n, 20) * 10) / (1 + Math.max(0, old) / 10);
    const gain = Math.max(-1e9, ...mine.map((k) => gains.get(k) ?? -1e9));
    const e = { p, ok: mine, one, last, heat, top, name, gain, big: mine.length ? ok.get(mine[0]).m : 0, peak: Math.max(0, ...mine.map((k) => ok.get(k).pk || 0)) };
    L[p.k].push(e);
    if (p.k === "x" && p.by) {
      const w = makers.get(p.by) || { by: p.by, nm: p.nm, posts: 0, coins: 0, best: null };
      w.posts++;
      w.coins += p.n;
      const top = mine[0];
      if (top && (!w.best || ok.get(top).m > w.best.m)) w.best = { y: ok.get(top).y, m: ok.get(top).m };
      makers.set(p.by, w);
    }
  }
  // what the crypto world talks about: the posts its news sites quote, newest first
  const talk = (e) => e.p.k === "x" && (e.p.w || (e.name && e.p.cr) || (e.p.v && !e.p.n));
  // for the front page, the ones of the last days, quoted by several sites or written by a big name first
  const loud = (e) => ((e.p.w?.length || 0) + (e.name ? 1.5 : 0) + (e.p.med ? 0.5 : 0)) / (1 + Math.max(0, now - (e.p.at || e.p.f)) / DAY);
  const by = (l, f) => [...l].sort((a, b) => f(b) - f(a) || b.last - a.last);
  const lists = {};
  for (const k of ["x", "i"]) {
    const l = L[k];
    lists[k] = {
      hot: by(l, (e) => e.heat),
      // Instagram: newest post first; X: the post that became a coin most recently
      new: by(l, (e) => (k === "i" ? e.p.at || e.p.f : e.p.v ? Math.max(e.last, e.p.f) : e.last)),
      copied: by(l.filter((e) => e.p.n > 1), (e) => e.p.n),
      big: by(l.filter((e) => e.big), (e) => e.big),
      legends: by(l.filter((e) => e.peak >= 100000), (e) => e.peak),
      winners: by(l.filter((e) => e.gain >= WIN), (e) => e.gain),
      names: by(l.filter((e) => e.name), (e) => e.p.at || e.p.f),
      crypto: by(l.filter(talk), (e) => e.p.at || e.p.f),
      day: l.filter((e) => now - e.last < DAY).length,
      press: l.filter((e) => e.p.w).length,
      topics: l.filter(talk).reduce((o, e) => ([...new Set(tpOf(e.p))].forEach((t) => (o[t] = (o[t] || 0) + 1)), o), {}),
    };
  }
  // the front page: after every two posts behind coins, one the crypto world talks about right now
  const loudest = lists.x.crypto.filter((e) => !e.ok.length && now - (e.p.at || e.p.f) < 6 * DAY).sort((a, b) => loud(b) - loud(a)).slice(0, 400);
  if (loudest.length) {
    const put = new Set(loudest);
    const rest = lists.x.hot.filter((e) => !put.has(e));
    const mix = [];
    for (let i = 0, j = 0; i < rest.length || j < loudest.length; ) {
      if (i < rest.length) mix.push(rest[i++]);
      if (i < rest.length) mix.push(rest[i++]);
      if (j < loudest.length) mix.push(loudest[j++]);
    }
    lists.x.hot = mix;
  }
  S.lists = lists;
  S.makers = [...makers.values()].filter((w) => w.coins > 1 || w.best).sort((a, b) => b.coins - a.coins || (b.best?.m || 0) - (a.best?.m || 0)).slice(0, 40);
  S.builtAt = now;
  noteLogos(lists.x.hot.slice(0, 40).concat(lists.i.hot.slice(0, 40)).flatMap((e) => e.ok.slice(0, 2).map((ck) => rowOf(ck, ok.get(ck)))), 60);
}
function coinView(ck) {
  const c = S.coins.get(ck);
  const r = withCheckedChanges([rowOf(ck, c)])[0];
  const i = ck.indexOf(":");
  const g = gainOf(ck, c, r);
  return { c: ck.slice(0, i), a: ck.slice(i + 1), y: c.y, n: c.n, i: c.i || "", p: c.p, m: Math.round(c.m), l: c.l ? Math.round(c.l) : null, v: c.v24 != null ? Math.round(c.v24) : null, g: g ?? null, b: c.b || null, k: c.pk > c.m * 1.05 ? Math.round(c.pk) : undefined };
}
const view = (e) => ({ key: e.p.key, k: e.p.k, id: e.p.id, by: e.p.by || undefined, nm: e.p.nm, tx: e.p.tx, lg: e.p.lg, med: e.p.med, reel: e.p.reel, at: e.p.at || undefined, f: e.one ?? e.p.f, l: e.last ?? e.p.f, n: e.p.n, r: e.p.r, ...(e.p.k === "i" ? seenBy(e.p.id) : null), v: e.p.v, w: e.p.w?.map((s) => PRESS[s]).filter(Boolean).slice(-2).join(", ") || undefined, ln: e.p.ln, mw: e.p.mw, cs: e.ok.slice(0, 3).map(coinView), more: Math.max(0, e.ok.length - 3) || undefined });

export function socialFeed({ k = "x", sort = "hot", cat = "", q = "", from = 0, n = 24 } = {}) {
  load();
  if (!S.lists || Date.now() - S.builtAt > 60000) build();
  let list = S.lists[k === "i" ? "i" : "x"][["hot", "new", "copied", "big", "legends", "names", "crypto", "winners"].includes(sort) ? sort : "hot"] || [];
  if (cat === "crypto") list = list.filter((e) => (e.p.k === "i" ? TALKS.has(e.p.id) || e.p.cr : e.p.cr));
  else if (cat === "memes") list = list.filter((e) => (e.p.k === "x" ? e.p.tp?.includes("m") : !e.p.cr));
  else if (cat === "gold") list = list.filter((e) => tpOf(e.p).includes("g"));
  else if (cat === "futures") list = list.filter((e) => tpOf(e.p).includes("f"));
  else if (cat === "media") list = list.filter((e) => e.p.med);
  else if (cat === "reels") list = list.filter((e) => seenBy(e.p.id)?.pl ?? e.p.reel);
  else if (cat === "pics") list = list.filter((e) => !(seenBy(e.p.id)?.pl ?? e.p.reel));
  else if (/^t:[a-z]$/.test(cat)) list = list.filter((e) => tpOf(e.p).includes(cat[2]));
  else if (cat === "coins") list = list.filter((e) => e.ok.length);
  const s = q.trim().toLowerCase().replace(/^[$@]/, "");
  if (s) list = list.filter((e) => (e.p.tx || "").toLowerCase().includes(s) || (e.p.by || "").toLowerCase().includes(s) || (e.p.nm || "").toLowerCase().includes(s) || e.p.c.some((ck) => { const c = S.coins.get(ck); return c && ((c.y || "").toLowerCase() === s || (s.length > 2 && (c.n || "").toLowerCase().includes(s)) || ck.toLowerCase().endsWith(`:${s}`)); }));
  return { at: S.builtAt, all: list.length, posts: list.slice(from, from + n).map(view), more: from + n < list.length };
}
export function socialSums() {
  load();
  if (!S.lists || Date.now() - S.builtAt > 60000) build();
  const one = (k) => ({ posts: S.lists[k].new.length, day: S.lists[k].day, winners: S.lists[k].winners.length, press: S.lists[k].press, topics: S.lists[k].topics, copied: S.lists[k].copied[0] ? { by: S.lists[k].copied[0].p.by, n: S.lists[k].copied[0].p.n, key: S.lists[k].copied[0].p.key } : null, big: S.lists[k].big[0] ? { y: S.coins.get(S.lists[k].big[0].ok[0])?.y, m: Math.round(S.lists[k].big[0].big) } : null });
  return { x: one("x"), i: one("i"), makers: S.makers.map((w) => ({ ...w, best: w.best ? { y: w.best.y, m: Math.round(w.best.m) } : null })) };
}
/** Everything the Community page needs for its first moment, in one answer */
export const socialBoot = () => ({ sums: socialSums(), x: socialFeed({ k: "x", sort: "hot", n: 24 }), i: socialFeed({ k: "i", sort: "hot", n: 24 }) });
/** The posts one coin was made from, for its page (asked at Jupiter when the robot hasn't met the coin) */
export async function postsOfCoin(chain, addr) {
  load();
  const ck = `${chain}:${/^0x[0-9a-fA-F]{40}$/.test(addr) ? addr.toLowerCase() : addr}`;
  if (!S.coins.has(ck) && chain === "solana" && SOL.test(addr)) {
    S.asked ||= new Map();
    if (Date.now() - (S.asked.get(ck) || 0) > 15 * 60000 && S.asked.size < 4000) {
      S.asked.set(ck, Date.now());
      const j = await getJson(`${JUP}/search?query=${addr}`, 7000).catch(() => null);
      S.stats.jup++;
      const t = (Array.isArray(j) ? j : []).find((x) => x.id === addr);
      if (t) hearJup(t);
      takeInbox();
      const c = S.coins.get(ck);
      if (c && t) readRow(c, jupRow(t), Date.now());
    }
  }
  const mine = (S.coins.get(ck)?.ps || []).map((k) => S.posts.get(k)).filter(Boolean).slice(0, 4);
  await Promise.all(mine.filter((p) => !p.st && Date.now() - (p.try || 0) > 60000).map((p) => {
    p.try = Date.now();
    return (p.k === "x" ? checkX(p) : checkI(p)).catch(() => {});
  }));
  return mine.filter((p) => S.posts.has(p.key) && p.st === 1 && !p.bad && !p.hid && !(p.k === "i" && LEAVE.has(p.id))).map((p) => ({ ...view({ p, ok: [] }), cs: undefined }));
}

/* ---------- visitors ---------- */
const who = (ip) => createHash("sha256").update(`cc-social|${ip}`).digest("hex").slice(0, 16);
function often(ip, what, max) {
  const k = `${what}|${who(ip)}`;
  const l = (S.asks.get(k) || []).filter((t) => Date.now() - t < 3600000);
  if (l.length >= max) return true;
  l.push(Date.now());
  S.asks.set(k, l);
  if (S.asks.size > 5000) S.asks.delete(S.asks.keys().next().value);
  return false;
}
/** A visitor's own find. It is shown only when the post exists, is about crypto or a coin here, and passes the filter. */
export async function addPost({ url, coin = "", ip }) {
  load();
  const link = parsePost(url);
  if (!link) return { error: "Paste a link to one post: x.com/…/status/… or instagram.com/reel/…" };
  if (often(ip, "add", 8)) return { error: "That's enough for now. You can add more posts in an hour." };
  const w = clean(coin, 80).replace(/^\$/, "");
  let ck = "", info = null;
  if (w) {
    for (const [k, c] of S.coins) if (k.endsWith(`:${w}`) || (c.y || "").toLowerCase() === w.toLowerCase()) if (passes(k, c) && (!ck || c.m > info.m)) [ck, info] = [k, c];
    if (!ck) {
      for (const [k, hit] of globalThis.__prWorld?.idx || []) {
        if (k.startsWith(":") || !(k.endsWith(`:${/^0x/.test(w) ? w.toLowerCase() : w}`) || (hit.row.baseToken?.symbol || "").toLowerCase() === w.toLowerCase())) continue;
        if (verdict(k) === true && isGenuine(hit.row) && (!ck || Number(hit.row.marketCap) > info.m)) [ck, info] = [k, { y: hit.row.baseToken.symbol, n: hit.row.baseToken.name, i: hit.row.info?.imageUrl, m: Number(hit.row.marketCap) }];
      }
    }
  }
  const big = w && !ck ? cexAll().find((r) => r.baseToken?.symbol?.toLowerCase() === w.toLowerCase() || r.cgId === w.toLowerCase()) : null;
  if (w && !ck && !big) return { error: `No coin called "${w.slice(0, 20)}" passes the checks here. Try its ticker or address.` };
  if (link.k === "i" && !w) return { error: "Say which coin this reel or post is about (Instagram doesn't let us read it)." };
  S.gone.delete(link.key);
  const had = S.posts.get(link.key);
  const p = put(link, ck ? [[ck, info]] : [], had ? undefined : { v: 1 });
  if (!p) return { error: "This post can't be added." };
  if (!p.st) {
    p.try = Date.now();
    try {
      await (p.k === "x" ? checkX(p) : checkI(p));
    } catch {
      return { error: "The post couldn't be checked right now. It is tried again in a minute." };
    }
  }
  if (!S.posts.has(p.key)) return { error: "That post is deleted, private or can't be shown outside its app." };
  if (p.hid || p.bad || (p.k === "x" && !p.cr && !ck && !big)) {
    if (!had) lose(p);
    return { error: p.bad || p.hid ? "This post doesn't fit the community's rules." : "This post doesn't say anything about crypto. Tell us which coin it is about." };
  }
  if (big && p.k === "i") p.q = Date.now();
  S.stats.added++;
  build();
  return { ok: true, key: p.key, k: p.k };
}
export function reportPost(key, ip) {
  load();
  const p = S.posts.get(String(key || ""));
  if (!p || often(ip, "report", 20)) return { ok: true };
  const l = (S.reports ||= new Map()).get(p.key) || new Set();
  l.add(who(ip));
  S.reports.set(p.key, l);
  S.stats.reported++;
  // a post a visitor added goes after two reports, one the robot found after three
  // (not more than 40 an hour, so nobody can empty the page)
  S.hides = (S.hides || []).filter((t) => Date.now() - t < 3600000);
  if (!p.hid && l.size >= (p.v ? 2 : 3) && S.hides.length < 40) {
    S.hides.push(Date.now());
    p.hid = 1;
    S.dirty = true;
    S.builtAt = 0;
  }
  return { ok: true };
}
/** How many of Instagram's frames opened in a visitor's browser, and how many it refused (counts only) */
export function noteFrames({ ok, no, safari }) {
  const f = ((S.frames ||= {})[safari ? "safari" : "other"] ||= { ok: 0, no: 0, visits: 0 });
  f.ok += Math.min(60, Math.max(0, Math.round(Number(ok) || 0)));
  f.no += Math.min(60, Math.max(0, Math.round(Number(no) || 0)));
  f.visits++;
}
/** A frame told a visitor's browser how tall a post is: the next visitors' cards have the right height at once (looks only) */
export function noteShape(key, r, ip) {
  const p = S.posts.get(String(key || ""));
  const v = Math.round(Number(r) * 1000) / 1000;
  if (p?.k !== "i" || p.r || !(v > 0.4 && v < 1.45) || often(ip, "shape", 80)) return;
  p.r = v;
  S.dirty = true;
}
/** A browser saw that a post no longer shows: the robot asks X or Instagram itself */
export function recheckPost(key) {
  const p = S.posts.get(String(key || ""));
  if (p?.st === 1 && Date.now() - p.ck > 10 * 60000) p.re = 1;
}

/* ---------- keeping ---------- */
function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [k, c] of j.coins || []) S.coins.set(k, { t: 0, ...c, ps: [] });
    for (const p of j.posts || []) {
      if (p.k === "x" && p.st === 1) {
        p.tp = xTopics(p);
        p.mk = isMarket(p.tx) ? 1 : 0;
      }
      S.posts.set(p.key, p);
      for (const ck of p.c) S.coins.get(ck)?.ps.push(p.key);
    }
    for (const [k, t] of j.gone || []) S.gone.set(k, t);
    pressLoad(j.press);
  } catch {}
  // links collected before the first deploy: [k, id, writer, reel, first coin (s), coins [[chain, address, ticker, best market cap, born (s)]]]
  for (const [k, id, by, reel, f, coins] of SEED.posts || []) {
    const key = `${k}:${id}`;
    if (S.gone.has(key)) continue;
    put({ key, k, id, by, reel: Boolean(reel) }, coins.map(([ch, a, y, pk, b]) => [`${ch}:${a}`, { y, k: pk, b: b * 1000 }]), S.posts.has(key) ? undefined : { f: f * 1000 });
  }
  for (const [ck, c] of S.coins) if (!c.ps.length) S.coins.delete(ck);
}
function prune(max = MAX) {
  const now = Date.now();
  for (const k of ["x", "i"]) {
    const all = [...S.posts.values()].filter((p) => p.k === k);
    // posts only the press quoted: the newest ones
    const press = all.filter((p) => p.w && !p.n && !p.v).sort((a, b) => (a.at || a.f) - (b.at || b.f));
    for (const p of press.splice(0, Math.max(0, press.length - (max.press || 1200)))) lose(p);
    // the X page shows 48 hours: a press-only post past that (and half a day) has no page left
    if (k === "x") for (const p of press.splice(0, press.filter((p) => now - (p.at || p.f) > FRESH + DAY / 2).length)) lose(p);
    const l = all.filter((p) => !(p.w && !p.n && !p.v));
    // h = since when it is kept here (f is when its first coin was made, which can be a year ago)
    const drop = l.filter((p) => !p.q && p.n < 3 && !p.v && now - (p.h || now) > 21 * DAY);
    const room = max[k] - press.length;
    if (l.length - drop.length > room) {
      const out = new Set(drop);
      const best = (p) => Math.max(0, ...p.c.slice(0, 8).map((k) => S.coins.get(k)?.pk || S.coins.get(k)?.m || 0)) + (BIG_NAMES.has((p.by || "").toLowerCase()) ? 1e6 : 0) + p.n * 5000;
      const left = l.filter((p) => !out.has(p)).map((p) => [isFresh(p, now) ? 1 : 0, p.q ? 1 : 0, now - (p.h || now) < DAY / 2 ? 1 : 0, best(p), p]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map((e) => e[4]);
      drop.push(...left.slice(0, left.length - room));
    }
    for (const p of drop) {
      lose(p);
      S.gone.delete(p.key);
      S.stats.gone--;
    }
  }
}
function save() {
  if (!S.dirty || Date.now() - S.savedAt < 4 * 60000) return;
  S.savedAt = Date.now();
  S.dirty = false;
  const posts = [...S.posts.values()].map(({ try: _t, ...p }) => p);
  const coins = [...S.coins].map(([k, { ps, a, ...c }]) => [k, c]);
  fs.promises.writeFile(FILE, JSON.stringify({ ts: Date.now(), posts, coins, gone: [...S.gone].slice(-4000), press: pressSaved() })).catch(() => {});
}

/* ---------- the robot ---------- */
async function turn() {
  if (S.busy) return;
  S.busy = true;
  try {
    load();
    takeInbox();
    const ease = easeLevel();
    const jobs = [];
    if (ease < 2) jobs.push(checkPosts(ease ? 4 : 14, 1));
    if (ease < 2 && due("figures", ease ? 45000 : 20000)) jobs.push(figures());
    if (!ease && due("safety", 20000)) jobs.push(safety());
    if (!ease) jobs.push(readPress(pressPut));
    if (ease < 2) jobs.push(igTurn(igPut));
    const done = await Promise.allSettled(jobs);
    S.stats.failed += done.filter((d) => d.status === "rejected").length;
    if (Date.now() - S.builtAt > (ease ? 45000 : 10000)) build();
    if (S.stats.turns++ % 120 === 60) prune();
    save();
    beat("social");
  } catch (e) {
    beat("social", e);
  } finally {
    S.busy = false;
  }
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  clearInterval(S.timer);
  S.busy = false;
  onMemoryShort("social", () => prune({ x: 2500, i: 800 }));
  S.timer = setInterval(turn, 5000);
  S.timer.unref?.();
}
export function startSocialBot() {
  registerRobot({ id: "social", name: "Post and reel robot", job: "Finds the real X posts and Instagram reels coins are made from, checks each one and follows its coins", everyMs: 10000, restart: () => start(true) });
  start(false);
}
export function socialStatus() {
  const n = (k, f = () => true) => [...S.posts.values()].filter((p) => p.k === k && f(p)).length;
  return {
    running: Boolean(S.on),
    x: { kept: n("x"), checked: n("x", (p) => p.st === 1), waiting: n("x", (p) => !p.st), shown: S.lists?.x.new.length || 0, day: S.lists?.x.day || 0 },
    instagram: { kept: n("i"), checked: n("i", (p) => p.st === 1), waiting: n("i", (p) => !p.st), shown: S.lists?.i.new.length || 0, day: S.lists?.i.day || 0, callsLastHour: S.igCalls.length, fromCryptoAccounts: igStatus() },
    withCoin: S.lists ? S.lists.x.big.length + S.lists.i.big.length : 0,
    hiddenByReports: [...S.posts.values()].filter((p) => p.hid).length,
    pausedX: Date.now() < S.pausedX || undefined,
    pausedInstagram: Date.now() < S.pausedI || undefined,
    press: { ...pressStatus(), posts: n("x", (p) => p.w && p.st === 1), waiting: n("x", (p) => p.w && !p.st), instagram: n("i", (p) => p.w) },
    frames: S.frames, // how often Instagram's frames open in visitors' browsers
    ...S.stats,
  };
}
