// News & forums robot (started in instrumentation.js, a turn every 5 s): the Community page's "News" category, in place of
// Reddit (Reddit closed new access to its posts on 31 Oct 2026 and ends public access in March 2027, except paid partners).
//   News: crypto, gold and commodities news sites' own public feeds (RSS, made for reading by programs). Kept: the headline,
//   the feed's short summary (cut to 280 characters), its picture and the site's name, never the article itself. The press
//   reader (pressPosts.js) hands over every newest page it reads (no second request to those sites); the feeds in EXTRA are
//   read here, each every 10 minutes, one every 20 s at most, only where the site's robots.txt allows the feed.
//   The same story told by several sites is shown once, with the other sites named ("Also reported by…").
//   Forums: Hacker News (its free public search API, hn.algolia.com) and Lemmy (an open forum network built like Reddit;
//   its public API through lemmy.world): each thread's title, words, score and comment count, and on a tap its first
//   comments. A Lemmy post its writer deleted or a moderator removed is dropped the next time its community is read.
// Only items of the last 48 hours about crypto, futures, gold or commodities; slurs / sexual / "free money" hidden
// (socialWords.js), and paid promotion (presales, casinos, press releases) too. Nothing on the page leads out of the site.
// Reports: 3 visitors hide an item. Kept in a temp file.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { badWords, isCrypto, topicsOf, hiGold, hiFut } from "./socialWords";

const FILE = path.join(os.tmpdir(), "createcrypto-news-v1.json");
const HOUR = 3600000;
const FRESH = 48 * HOUR;
const MAX = 6000;
const UA = "CreateCrypto news reader (+https://createcrypto.in)";
// news feeds read by this robot (the press reader's 23 come on top). Checked Dec 2026: fresh articles on the first page,
// robots.txt allows the feed. Left out: The Defiant and AMBCrypto (robots.txt disallows their feed), CoinCentral (no answer).
const EXTRA = [
  ["cointelegraph", "Cointelegraph", "https://cointelegraph.com/rss"],
  ["cryptonewsdot", "crypto.news", "https://crypto.news/feed/"],
  ["utoday", "U.Today", "https://u.today/rss"],
  ["coingape", "CoinGape", "https://coingape.com/feed/"],
  ["invezz", "Invezz", "https://invezz.com/feed/"],
  ["oilprice", "OilPrice", "https://oilprice.com/rss/main"],
  ["finbold", "Finbold", "https://finbold.com/feed/"],
  ["theblock", "The Block", "https://www.theblock.co/rss.xml"],
  ["cryptoslate", "CryptoSlate", "https://cryptoslate.com/feed/"],
  ["coinpedia", "Coinpedia", "https://coinpedia.org/feed/"],
  ["bitcoincom", "Bitcoin.com News", "https://news.bitcoin.com/feed/"],
  ["decrypt", "Decrypt", "https://decrypt.co/feed"],
  ["coinspeaker", "Coinspeaker", "https://www.coinspeaker.com/feed/"],
  ["investinglive", "investingLive", "https://investinglive.com/feed/"], // markets, gold, oil and crypto
  ["ctmeme", "Cointelegraph", "https://cointelegraph.com/rss/tag/memecoin"], // memecoin stories (same site's tag feed)
  ["cnmeme", "crypto.news", "https://crypto.news/tag/meme-coin/feed/"],
  ["inc42", "Inc42", "https://inc42.com/feed/"], // India's startup and crypto business news (only its crypto stories are kept)
];
const HN_Q = ["bitcoin", "crypto", "cryptocurrency", "ethereum", "stablecoin", "solana", "coinbase", "binance", "tether", "blockchain", "defi", "memecoin", "xrp", "gold price", "oil price", "commodities", "futures", "meme coin", "pump.fun", "dogecoin", "shiba inu", "rug pull", "solana token"];
// Lemmy communities about crypto and markets (read through lemmy.world, which follows them), one every 45 s in turn
const LEMMY = ["cryptonews@lemmy.zip", "crypto@lemmy.ml", "cryptocurrency@lemmy.world", "cryptocurrency@lemmy.ml", "bitcoin@lemmy.ml", "bitcoin@lemmy.world", "bitcoin@sh.itjust.works", "ethereum@lemmy.ml", "ethereum@lemmy.world", "solana@lemmy.ml", "monero@monero.town", "trading_and_crypto_memes@lemmy.world", "economics@lemmy.ml", "economics@lemmy.world", "investing@lemmy.world", "stocks@lemmy.world"];

// what counts: crypto, or gold and the other commodities as markets, or futures as trading words (as on the Bluesky page)
const COMMOD = /\b(xau|xag|bullion|commodit(?:y|ies)|opec|troy ounces?|ounces? of (?:gold|silver)|barrels?|comex|lbma)\b|\b(?:gold|silver|oil|crude|brent|wti|copper|platinum|palladium|uranium|natural gas|lng)\s+(?:price|prices|futures|market|markets|rall(?:y|ies|ied)|surge[sd]?|jump(?:s|ed)?|slide[sd]?|drop(?:s|ped)?|fell|falls|rose|rises|hits?|record|demand|supply|reserves|etfs?|miners?|output|production|exports?|imports?|holdings)\b|\b(?:price|prices|futures) (?:of|for) (?:gold|silver|oil|crude|copper)\b/i;
const FUT = /\b(futures|perps?|perpetuals?|liquidat(?:ed|ion|ions)|open interest|funding rates?|options expiry)\b/i;
const topical = (s) => isCrypto(s) || COMMOD.test(s) || FUT.test(s) || hiGold(s) || hiFut(s);
// India's own outlets: everything they keep counts as India news (the India filter, and a lift in Top stories)
const INDIAN = new Set(["inc42", "mudrex"]);
// energy and metals sites: an article about these markets counts as commodities news even without a price word
const LOOSE = new Set(["oilprice", "investinglive"]);
const ENERGY = /\b(oil|crude|brent|wti|natural gas|lng|opec\+?|energy|coal|uranium|copper|gold|silver|metals?|mining|refiner(?:y|ies)|pipelines?|barrels?|commodit(?:y|ies))\b/i;
// paid promotion dressed as news: presales of unknown coins, casinos, "press releases", "sponsored"
const PROMO = /\b(pre-?sales?|casinos?|gambling|betting|sportsbook|sponsored|press release|promoted|partner content|guest post|best crypto to buy|next 100x|1000x gem|airdrop guide)\b/i;

const S = (globalThis.__prNews ||= {
  items: new Map(), // key -> item
  reports: new Map(),
  feeds: new Map(), // feed id -> { at, miss, until }
  threads: new Map(), // key -> { at, list }
  lists: null,
  builtAt: 0,
  loaded: false,
  busy: false,
  dirty: false,
  savedAt: 0,
  newsAt: 0,
  hnAt: 0,
  hnTurn: 0,
  lmAt: 0,
  lmTurn: 0,
  threadCalls: [],
  hides: [],
  asks: new Map(),
  stats: { turns: 0, calls: 0, failed: 0, pages: 0, read: 0, kept: 0, skipped: 0, promo: 0, removed: 0, reported: 0, hidden: 0, threads: 0 },
});

/* ---------- text ---------- */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", laquo: "«", raquo: "»", euro: "€", pound: "£", rupee: "₹" };
const decode = (s) =>
  String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const safeChar = (n) => (n > 31 && n < 0x110000 && n !== 0x7f ? String.fromCodePoint(n) : " ");
const strip = (h) =>
  decode(
    String(h || "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
const cut = (s, n) => {
  const t = String(s || "").trim();
  if (t.length <= n) return t;
  const c = t.slice(0, n);
  const i = Math.max(c.lastIndexOf(". "), c.lastIndexOf(" "));
  return `${c.slice(0, i > n * 0.6 ? i : n).trim()}…`;
};
const clean = (s, n) => String(s || "").replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").slice(0, 60);
  } catch {
    return "";
  }
};
const httpsUrl = (u) => {
  const s = decode(String(u || "").trim());
  return /^https:\/\/[^\s"'<>]{4,400}$/i.test(s) ? s : null;
};
const hash = (s) => createHash("sha1").update(String(s)).digest("hex").slice(0, 16);
// a summary's tail that isn't the summary ("The post … appeared first on …", "Read more", "[…]")
const tidy = (s) =>
  String(s || "")
    .replace(/\s*The post .{0,300}? appeared first on .{0,80}?\.?\s*$/i, "")
    .replace(/\s*(?:Continue reading|Read more|Read the full story).{0,80}$/i, "")
    .replace(/\s*\[(?:…|&#8230;|\.\.\.)\]\s*$/, "…")
    .trim();
function topicsFor(words) {
  return (topicsOf(words).replace(/[gf]/g, "") + (COMMOD.test(words) || hiGold(words) ? "g" : "") + (FUT.test(words) || hiFut(words) ? "f" : "")) || undefined;
}

/* ---------- news ---------- */
function tag(part, name) {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(part);
  return m ? m[1] : "";
}
function pictureOf(part) {
  const m =
    /<media:content[^>]+url="([^"]+)"[^>]*(?:medium="image"|type="image)/i.exec(part) ||
    /<media:content[^>]*(?:medium="image"|type="image)[^>]+url="([^"]+)"/i.exec(part) ||
    /<media:thumbnail[^>]+url="([^"]+)"/i.exec(part) ||
    /<media:content[^>]+url="([^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/i.exec(part) ||
    /<enclosure[^>]+url="([^"]+)"[^>]+type="image/i.exec(part) ||
    /<enclosure[^>]+type="image[^>]+url="([^"]+)"/i.exec(part) ||
    /<img[^>]+src="([^"]+)"/i.exec(decode(tag(part, "description") + tag(part, "content:encoded")));
  return m ? httpsUrl(m[1]) : null;
}
/** One feed page's articles (any site): kept when fresh and about the markets */
export function noteFeed(id, name, xml) {
  load();
  const now = Date.now();
  let n = 0;
  for (const part of String(xml || "").split(/<item[\s>]/i).slice(1, 120)) {
    S.stats.read++;
    const title = clean(strip(tag(part, "title")), 220);
    const link = clean(decode(tag(part, "link")), 400) || clean(decode(tag(part, "guid")), 400);
    const at = Date.parse(clean(tag(part, "pubDate"), 60)) || Date.parse(clean(tag(part, "dc:date"), 60));
    if (!title || !link || !Number.isFinite(at) || now - at > FRESH || at > now + 10 * 60000) continue;
    const key = `n:${hash(link)}`;
    const had = S.items.get(key);
    if (had) continue;
    const sum = cut(tidy(strip(tag(part, "description")) || cut(strip(tag(part, "content:encoded")), 600)), 280);
    const words = `${title} ${sum}`;
    const energy = LOOSE.has(id) && ENERGY.test(title);
    if (!(topical(words) || energy) || badWords(words)) {
      S.stats.skipped++;
      continue;
    }
    if (PROMO.test(words) || /\/(?:press-releases?|sponsored|pr)\//i.test(link)) {
      S.stats.promo++;
      continue;
    }
    let tp = energy && !COMMOD.test(words) ? `${topicsFor(words) || ""}g` : topicsFor(words);
    if (INDIAN.has(id) && !tp?.includes("i")) tp = `${tp || ""}i`;
    S.items.set(key, { key, src: "news", sid: id, site: clean(name, 40), host: host(link), tt: title, tx: sum === title ? "" : sum, im: pictureOf(part), at, sig: sigOf(title), cr: isCrypto(words) || undefined, tp });
    S.stats.kept++;
    n++;
  }
  if (n) {
    S.dirty = true;
    S.builtAt = 0;
  }
  S.stats.pages++;
  return n;
}
async function readNews() {
  const now = Date.now();
  if (now - S.newsAt < 20000) return;
  const due = EXTRA.filter(([id]) => {
    const f = S.feeds.get(id) || {};
    return now > (f.until || 0) && now - (f.at || 0) > 10 * 60000;
  }).sort((a, b) => (S.feeds.get(a[0])?.at || 0) - (S.feeds.get(b[0])?.at || 0))[0];
  if (!due) return;
  S.newsAt = now;
  const [id, name, url] = due;
  const f = S.feeds.get(id) || {};
  S.feeds.set(id, f);
  f.at = now;
  try {
    S.stats.calls++;
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000), headers: { "User-Agent": "Mozilla/5.0 (compatible; RSS reader)", Accept: "application/rss+xml, application/xml, text/xml, */*" } });
    if (!r.ok) throw new Error(`${id} ${r.status}`);
    f.kept = noteFeed(id, name, await r.text());
    f.miss = 0;
  } catch (e) {
    S.stats.failed++;
    S.lastError = String(e?.message || e).slice(0, 80);
    f.miss = (f.miss || 0) + 1;
    if (f.miss >= 2) f.until = now + Math.min(12, f.miss) * HOUR; // a site that keeps refusing is left alone, longer each time
  }
}

/* ---------- forums ---------- */
async function getJson(url) {
  S.stats.calls++;
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000), headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw new Error(`${host(url)} ${r.status}`);
  return r.json();
}
async function readHn() {
  const now = Date.now();
  if (now - S.hnAt < 30000) return;
  S.hnAt = now;
  const q = HN_Q[S.hnTurn++ % HN_Q.length];
  const j = await getJson(`https://hn.algolia.com/api/v1/search_by_date?${new URLSearchParams({ query: q, tags: "story", numericFilters: `created_at_i>${Math.floor((now - FRESH) / 1000)}`, hitsPerPage: "100" })}`);
  for (const h of j.hits || []) {
    S.stats.read++;
    const id = String(h.objectID || "").replace(/\D/g, "").slice(0, 12);
    if (!id || !h.title) continue;
    const key = `n:hn:${id}`;
    const sc = Number(h.points) || 0;
    const cm = Number(h.num_comments) || 0;
    const had = S.items.get(key);
    if (had) {
      Object.assign(had, { sc, cm });
      continue;
    }
    const title = clean(h.title, 220);
    const body = cut(strip(h.story_text || ""), 600);
    const words = `${title} ${body}`;
    const at = (Number(h.created_at_i) || 0) * 1000;
    if (now - at > FRESH || (sc < 2 && cm < 1) || !topical(title) || badWords(words) || PROMO.test(words)) {
      S.stats.skipped++;
      continue;
    }
    S.items.set(key, { key, src: "hn", site: "Hacker News", host: host(h.url || ""), tt: title, tx: body, at, sc, cm, by: clean(h.author, 40), sig: sigOf(title), cr: isCrypto(words) || undefined, tp: topicsFor(words) });
    S.stats.kept++;
  }
  S.dirty = true;
  S.builtAt = 0;
}
const mdText = (s) =>
  strip(
    String(s || "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // pictures
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links: their words only
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/[*_`~>]+/g, "")
  );
async function readLemmy() {
  const now = Date.now();
  if (now - S.lmAt < 45000) return;
  S.lmAt = now;
  const c = LEMMY[S.lmTurn++ % LEMMY.length];
  const j = await getJson(`https://lemmy.world/api/v3/post/list?${new URLSearchParams({ community_name: c, sort: "New", limit: "50", type_: "All" })}`);
  for (const v of j.posts || []) {
    S.stats.read++;
    const p = v.post || {};
    const id = String(p.id || "").replace(/\D/g, "");
    if (!id) continue;
    const key = `n:lm:${id}`;
    if (p.deleted || p.removed || v.creator_banned_from_community || v.creator?.banned) {
      if (S.items.delete(key)) S.stats.removed++;
      continue;
    }
    const had = S.items.get(key);
    const sc = Number(v.counts?.score) || 0;
    const cm = Number(v.counts?.comments) || 0;
    if (had) {
      Object.assign(had, { sc, cm });
      continue;
    }
    const pub = String(p.published || "");
    const at = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(pub) ? pub : `${pub}Z`);
    const title = clean(p.name, 220);
    const body = cut(mdText(p.body), 600);
    const words = `${title} ${body}`;
    const own = /crypto|bitcoin|ethereum|solana|monero/i.test(c);
    if (!title || !Number.isFinite(at) || now - at > FRESH || p.nsfw || v.community?.nsfw || v.creator?.bot_account || !topical(own ? words : title) || badWords(`${words} ${v.creator?.name || ""}`) || PROMO.test(words)) {
      S.stats.skipped++;
      continue;
    }
    const where = `${clean(v.community?.name, 40)}@${host(v.community?.actor_id || "")}`;
    S.items.set(key, { key, src: "lemmy", site: where, host: host(p.url || ""), tt: title, tx: body, im: httpsUrl(p.thumbnail_url), at, sc, cm, by: clean(v.creator?.display_name || v.creator?.name, 40), pid: Number(id), sig: sigOf(title), cr: isCrypto(words) || undefined, tp: topicsFor(words) });
    S.stats.kept++;
  }
  S.dirty = true;
  S.builtAt = 0;
}

/** A forum thread's first comments (asked for when a visitor opens it; kept 5 minutes) */
export async function newsThread(key) {
  load();
  const p = S.items.get(String(key || ""));
  if (!p || (p.src !== "hn" && p.src !== "lemmy")) return { comments: [] };
  const had = S.threads.get(p.key);
  if (had && Date.now() - had.at < 5 * 60000) return { comments: had.list };
  S.threadCalls = S.threadCalls.filter((t) => Date.now() - t < 60000);
  if (S.threadCalls.length >= 30) return { comments: had?.list || [], busy: true };
  S.threadCalls.push(Date.now());
  S.stats.threads++;
  let list = [];
  try {
    if (p.src === "hn") {
      const j = await getJson(`https://hn.algolia.com/api/v1/items/${p.key.slice(5)}`);
      list = (j.children || [])
        .filter((c) => c.text && c.author)
        .slice(0, 12)
        .map((c) => ({ by: clean(c.author, 40), tx: cut(strip(c.text), 900), at: (Number(c.created_at_i) || 0) * 1000, n: (c.children || []).length }));
    } else {
      const j = await getJson(`https://lemmy.world/api/v3/comment/list?${new URLSearchParams({ post_id: String(p.pid), sort: "Top", max_depth: "1", limit: "12", type_: "All" })}`);
      list = (j.comments || [])
        .filter((c) => c.comment && !c.comment.deleted && !c.comment.removed && !c.creator?.bot_account)
        .map((c) => ({ by: clean(c.creator?.display_name || c.creator?.name, 40), tx: cut(mdText(c.comment.content), 900), at: Date.parse(/[zZ]$/.test(c.comment.published || "") ? c.comment.published : `${c.comment.published}Z`) || 0, sc: Number(c.counts?.score) || 0, n: Number(c.counts?.child_count) || 0 }));
    }
    list = list.filter((c) => c.tx && !badWords(`${c.tx} ${c.by}`));
  } catch (e) {
    S.stats.failed++;
    return { comments: had?.list || [], failed: true };
  }
  S.threads.set(p.key, { at: Date.now(), list });
  if (S.threads.size > 300) S.threads.delete(S.threads.keys().next().value);
  return { comments: list };
}

/* ---------- the lists ---------- */
const STOP = new Set("this that with from will have says said after over into amid about could would than more what when they their your just been were also here there which while price prices market markets crypto news today week year report reports update says".split(" "));
function sigOf(t) {
  return [...new Set(String(t).toLowerCase().replace(/['’]s\b/g, "").split(/[^a-z0-9$\u0900-\u097f]+/).filter((w) => w.length >= 4 && !STOP.has(w)))].slice(0, 14);
}
// the same story from several sites: one card (the first site that told it), the others named on it
function stories(list) {
  const lead = [];
  const index = new Map(); // word -> lead indexes
  for (const p of [...list].sort((a, b) => a.at - b.at)) {
    if (p.src !== "news" || (p.sig || []).length < 3) {
      lead.push({ p, co: [] });
      continue;
    }
    const seen = new Map();
    for (const w of p.sig) for (const i of index.get(w) || []) seen.set(i, (seen.get(i) || 0) + 1);
    let best = -1;
    for (const [i, n] of seen) {
      const l = lead[i];
      if (p.at - l.p.at > 12 * HOUR || l.p.sid === p.sid) continue;
      if (n >= 3 && n / Math.min(p.sig.length, l.p.sig.length) >= 0.6 && (best < 0 || n > seen.get(best))) best = i;
    }
    if (best >= 0) {
      const l = lead[best];
      if (!l.co.includes(p.site) && l.p.site !== p.site) l.co.push(p.site);
      if (!l.p.im && p.im) l.im = p.im;
      continue;
    }
    lead.push({ p, co: [] });
    const i = lead.length - 1;
    for (const w of p.sig) {
      const l = index.get(w) || [];
      l.push(i);
      index.set(w, l);
    }
  }
  return lead;
}
const heat = (s, now) => {
  const p = s.p;
  const age = (now - p.at) / HOUR;
  // India's own news counts a little more (most visitors are in India)
  if (p.src === "news") return ((1 + 1.6 * s.co.length) * (p.tp?.includes("i") ? 1.5 : 1)) / Math.pow(1 + age / 3, 1.35);
  return Math.pow(1 + (p.sc + 2 * p.cm) / 6, 0.8) / Math.pow(1 + age / 6, 1.2);
};
function build() {
  const now = Date.now();
  for (const [k, p] of S.items) if (now - p.at > FRESH) S.items.delete(k);
  const all = stories([...S.items.values()].filter((p) => !p.hid));
  // one site can't fill a list: its 2nd, 3rd… story of a list counts a little less each
  const spread = (l, f) => {
    const n = new Map();
    return l
      .map((s) => ({ s, v: f(s) }))
      .sort((a, b) => b.v - a.v)
      .map(({ s, v }) => {
        const c = n.get(s.p.site) || 0;
        n.set(s.p.site, c + 1);
        return { s, v: v / (1 + 0.35 * c) };
      })
      .sort((a, b) => b.v - a.v)
      .map(({ s }) => s);
  };
  const newest = [...all].sort((a, b) => b.p.at - a.p.at);
  S.lists = {
    hot: spread(all, (s) => heat(s, now)),
    new: newest,
    talk: all.filter((s) => s.p.cm > 0 || s.co.length > 0).sort((a, b) => (b.p.cm || 0) + b.co.length * 3 - ((a.p.cm || 0) + a.co.length * 3) || b.p.at - a.p.at),
    day: newest.filter((s) => now - s.p.at < 24 * HOUR).length,
    sources: new Set(newest.map((s) => s.p.site)).size,
    forums: newest.filter((s) => s.p.src !== "news").length,
    topics: newest.reduce((o, s) => ([...(s.p.tp || "")].forEach((t) => (o[t] = (o[t] || 0) + 1)), o), {}),
  };
  S.builtAt = now;
}
const view = (s) => {
  const p = s.p;
  return { key: p.key, k: "n", src: p.src, site: p.site, host: p.host || undefined, tt: p.tt, tx: p.tx || undefined, im: s.im || p.im || undefined, at: p.at, f: p.at, l: p.at, n: 0, sc: p.src === "news" ? undefined : p.sc, cm: p.src === "news" ? undefined : p.cm, by: p.by, co: s.co.length ? s.co.slice(0, 6) : undefined, med: s.im || p.im ? 1 : undefined };
};

export function newsFeed({ sort = "hot", cat = "", q = "", from = 0, n = 24 } = {}) {
  load();
  if (!S.lists || Date.now() - S.builtAt > 20000) build();
  let list = S.lists[["hot", "new", "talk"].includes(sort) ? sort : "hot"] || [];
  if (cat === "news") list = list.filter((s) => s.p.src === "news");
  else if (cat === "forums") list = list.filter((s) => s.p.src !== "news");
  else if (cat === "memes") list = list.filter((s) => s.p.tp?.includes("m"));
  else if (cat === "gold") list = list.filter((s) => s.p.tp?.includes("g"));
  else if (cat === "futures") list = list.filter((s) => s.p.tp?.includes("f"));
  else if (/^t:[a-z]$/.test(cat)) list = list.filter((s) => s.p.tp?.includes(cat[2]));
  const w = q.trim().toLowerCase();
  if (w) list = list.filter((s) => s.p.tt.toLowerCase().includes(w) || (s.p.tx || "").toLowerCase().includes(w) || s.p.site.toLowerCase().includes(w) || s.co.some((c) => c.toLowerCase().includes(w)));
  return { at: S.builtAt, all: list.length, posts: list.slice(from, from + n).map(view), more: from + n < list.length };
}
export function newsSums() {
  load();
  if (!S.lists || Date.now() - S.builtAt > 20000) build();
  return { posts: S.lists.new.length, day: S.lists.day, sources: S.lists.sources, forums: S.lists.forums, topics: S.lists.topics };
}

/* ---------- visitors ---------- */
const who = (ip) => createHash("sha256").update(`news|${ip}`).digest("hex").slice(0, 16);
function often(ip, max) {
  const k = who(ip);
  const l = (S.asks.get(k) || []).filter((t) => Date.now() - t < HOUR);
  l.push(Date.now());
  S.asks.set(k, l);
  if (S.asks.size > 5000) S.asks.delete(S.asks.keys().next().value);
  return l.length > max;
}
/** Three visitors report an item: it is hidden */
export function newsReport(key, ip) {
  load();
  const p = S.items.get(String(key || ""));
  if (!p || often(ip, 20)) return { ok: true };
  const l = S.reports.get(p.key) || new Set();
  l.add(who(ip));
  S.reports.set(p.key, l);
  S.stats.reported++;
  S.hides = S.hides.filter((t) => Date.now() - t < HOUR);
  if (!p.hid && l.size >= 3 && S.hides.length < 40) {
    S.hides.push(Date.now());
    p.hid = 1;
    S.stats.hidden++;
    S.dirty = true;
    S.builtAt = 0;
  }
  return { ok: true };
}

/* ---------- keeping ---------- */
function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const p of j.items || []) {
      if (Date.now() - p.at >= FRESH) continue;
      // topics again with today's words (Hindi, the wider India list): a saved item keeps up with the rules
      if (p.src === "news") {
        const words = `${p.tt} ${p.tx || ""}`;
        let tp = LOOSE.has(p.sid) && ENERGY.test(p.tt) && !COMMOD.test(words) ? `${topicsFor(words) || ""}g` : topicsFor(words);
        if (INDIAN.has(p.sid) && !tp?.includes("i")) tp = `${tp || ""}i`;
        p.tp = tp;
      }
      S.items.set(p.key, p);
    }
  } catch {}
}
function prune(max = MAX) {
  if (S.items.size <= max) return;
  const l = [...S.items.values()].sort((a, b) => a.at - b.at);
  for (const p of l.slice(0, S.items.size - max)) S.items.delete(p.key);
}
function save() {
  if (!S.dirty || Date.now() - S.savedAt < 4 * 60000) return;
  S.savedAt = Date.now();
  S.dirty = false;
  fs.promises.writeFile(FILE, JSON.stringify({ ts: Date.now(), items: [...S.items.values()] })).catch(() => {});
}

/* ---------- the robot ---------- */
async function turn() {
  if (S.busy) return;
  S.busy = true;
  try {
    load();
    const ease = easeLevel();
    if (ease < 2) {
      const done = await Promise.allSettled([readNews(), readHn(), readLemmy()]);
      for (const d of done) {
        if (d.status === "rejected") {
          S.stats.failed++;
          S.lastError = String(d.reason?.message || d.reason).slice(0, 80);
        }
      }
    }
    if (Date.now() - S.builtAt > 10000) build();
    if (S.stats.turns++ % 60 === 30) prune();
    save();
    beat("news");
  } catch (e) {
    beat("news", e);
  } finally {
    S.busy = false;
  }
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  clearInterval(S.timer);
  S.busy = false;
  onMemoryShort("news", () => (prune(2000), (S.lists = null), S.threads.clear()));
  S.timer = setInterval(turn, 5000);
  S.timer.unref?.();
}
export function startNewsBot() {
  registerRobot({ id: "news", name: "News & forums robot", job: "Reads crypto and markets news feeds, Hacker News and Lemmy, and keeps the last 48 hours about crypto, futures, gold and commodities", everyMs: 10000, restart: () => start(true) });
  start(false);
}
export function newsStatus() {
  return { running: Boolean(S.on), kept: S.items.size, shown: S.lists?.new.length || 0, day: S.lists?.day || 0, sources: S.lists?.sources || 0, forums: S.lists?.forums || 0, feeds: EXTRA.length, feedState: Object.fromEntries([...S.feeds].map(([id, f]) => [id, { kept: f.kept ?? null, miss: f.miss || 0 }])), lastError: S.lastError, ...S.stats };
}
