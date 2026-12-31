// The press reader of the post robot (socialBot.js): crypto news sites quote real posts from X and Instagram inside their
// articles. This reads the sites' own public feeds (RSS, made for reading by programs) and hands the links of the quoted
// posts to the robot, which asks X or Instagram for each one like for any other post. For the X page only the link and the
// site that quoted it are kept; each page read is also handed to the news robot (newsPosts.js), which keeps the headline
// and the feed's own short summary for the Community page's News category (no second request to the site).
//   Newest page of every feed: every 8 min. Older pages (only where the site's robots.txt allows them): every 6 hours, one
//   page a turn, back to articles 48 hours old (the X page shows posts of the last 48 hours only). A site that refuses is left
//   alone for an hour, longer each time.
import { easeLevel } from "./robots";
import { parsePost } from "../socialLinks";
import { noteFeed } from "./newsPosts";

const FEEDS = [
  { id: "protos", name: "Protos", url: "https://protos.com/feed/", back: 260 },
  { id: "beincrypto", name: "BeInCrypto", url: "https://beincrypto.com/feed/", back: 260 },
  { id: "zycrypto", name: "ZyCrypto", url: "https://zycrypto.com/feed/", back: 160 },
  { id: "bitcoinmagazine", name: "Bitcoin Magazine", url: "https://bitcoinmagazine.com/feed", back: 160 },
  { id: "dailyhodl", name: "The Daily Hodl", url: "https://dailyhodl.com/feed/", back: 160 },
  { id: "newsbtc", name: "NewsBTC", url: "https://www.newsbtc.com/feed/", back: 60 },
  { id: "cryptopotato", name: "CryptoPotato", url: "https://cryptopotato.com/feed/", back: 1 }, // its feed has one page
  { id: "cryptonews", name: "Cryptonews", url: "https://cryptonews.com/news/feed/", back: 1 }, // asks robots not to page back
  { id: "bitcoinist", name: "Bitcoinist", url: "https://bitcoinist.com/feed/", back: 1 },
  // more sites whose feeds carry whole articles with the posts they quote (checked Dec 2026: fresh X posts on the first page;
  // their robots.txt allows the feed; older pages aren't read)
  { id: "timestabloid", name: "Times Tabloid", url: "https://timestabloid.com/feed/", back: 1 },
  { id: "coinfomania", name: "Coinfomania", url: "https://coinfomania.com/feed/", back: 1 },
  { id: "unchained", name: "Unchained", url: "https://unchainedcrypto.com/feed/", back: 1 },
  { id: "cryptopolitan", name: "Cryptopolitan", url: "https://www.cryptopolitan.com/feed/", back: 1 },
  { id: "zerohedge", name: "ZeroHedge", url: "https://feeds.feedburner.com/zerohedge/feed", back: 1 },
  { id: "cryptonewsz", name: "CryptoNewsZ", url: "https://www.cryptonewsz.com/feed/", back: 1 },
  { id: "blockonomi", name: "Blockonomi", url: "https://blockonomi.com/feed/", back: 1 },
  { id: "cryptoticker", name: "CryptoTicker", url: "https://cryptoticker.io/en/feed/", back: 1 },
  { id: "coinedition", name: "Coin Edition", url: "https://coinedition.com/feed/", back: 1 },
  { id: "thenewscrypto", name: "TheNewsCrypto", url: "https://thenewscrypto.com/feed/", back: 1 },
  { id: "cryptodaily", name: "Crypto Daily", url: "https://cryptodaily.co.uk/feed", back: 1 },
  { id: "financemagnates", name: "Finance Magnates", url: "https://www.financemagnates.com/feed/", back: 1 }, // forex, gold and crypto
  { id: "cryptoeconomy", name: "Crypto Economy", url: "https://crypto-economy.com/feed/", back: 1 },
  { id: "mudrex", name: "Mudrex", url: "https://mudrex.com/learn/feed/", back: 1 }, // an Indian exchange's market news
  { id: "bitcoinworld", name: "Bitcoin World", url: "https://bitcoinworld.co.in/feed/", back: 1 }, // run from India
  { id: "cryptoadventure", name: "Crypto Adventure", url: "https://cryptoadventure.com/feed/", back: 1, every: 30 * 60000 }, // one big page (~550 articles)
];
export const PRESS = Object.fromEntries(FEEDS.map((f) => [f.id, f.name]));
const FRONT = 8 * 60000;
const SWEEP = 6 * 3600000; // how often older pages are read again
const FRESH = 2 * 864e5; // older articles don't quote posts the X page can show
const LINK = /https?:\/\/(?:www\.|mobile\.)?(?:(?:x|twitter)\.com\/[A-Za-z0-9_]{1,20}\/status(?:es)?\/\d{8,25}|instagram\.com\/(?:[\w.]{1,30}\/)?(?:p|reel|tv)\/[\w-]{6,40})/gi;

const P = (globalThis.__prPress ||= { sites: {}, at: 0, stats: { pages: 0, links: 0, failed: 0 } });
const site = (id) => (P.sites[id] ||= { page: 2, front: 0, until: 0, miss: 0, done: false });

/** The links one page of a feed quotes: [{ post, at }] with the article's own time */
export function linksOf(xml) {
  const out = new Map();
  for (const part of String(xml).split(/<item[\s>]/i).slice(1)) {
    const at = Date.parse(/<pubDate>([^<]+)</i.exec(part)?.[1] || "") || Date.now();
    for (const l of part.match(LINK) || []) {
      const p = parsePost(l);
      if (p && !out.has(p.key)) out.set(p.key, { post: p, at });
    }
  }
  return [...out.values()];
}

/** One page of one feed (the one due first). hear(post, siteId, time) keeps a link. */
export async function readPress(hear) {
  const now = Date.now();
  if (easeLevel() || now - P.at < 9000) return;
  const open = FEEDS.filter((f) => now > site(f.id).until);
  // the newest page of a site first, else the next older page of the site read longest ago
  let f = open.filter((x) => now - site(x.id).front > (x.every || FRONT)).sort((a, b) => site(a.id).front - site(b.id).front)[0];
  let page = 1;
  if (!f) {
    f = open.filter((x) => !site(x.id).done && site(x.id).page <= x.back).sort((a, b) => (site(a.id).last || 0) - (site(b.id).last || 0))[0];
    if (!f) return;
    page = site(f.id).page;
  }
  P.at = now;
  const s = site(f.id);
  s.last = now;
  if (page === 1) s.front = now;
  try {
    const r = await fetch(page > 1 ? `${f.url}?paged=${page}` : f.url, { cache: "no-store", signal: AbortSignal.timeout(12000), headers: { "User-Agent": "Mozilla/5.0 (compatible; RSS reader)", Accept: "application/rss+xml, application/xml, text/xml, */*" } });
    if (page === 1 && f.back > 1 && now - (s.sweep || 0) > SWEEP) Object.assign(s, { sweep: now, page: 2, done: false });
    if (r.status === 404 && page > 1) return void (s.done = true);
    if (!r.ok) throw new Error(`${f.id} ${r.status}`);
    const xml = await r.text();
    if (!/<item[\s>]/i.test(xml)) {
      if (page > 1) s.done = true;
      return;
    }
    const l = linksOf(xml);
    for (const e of l) hear(e.post, f.id, e.at);
    try {
      noteFeed(f.id, f.name, xml);
    } catch {}
    // an older page whose articles are past 48 hours ends this sweep
    const oldest = Math.min(...[...xml.matchAll(/<pubDate>([^<]+)</gi)].map((m) => Date.parse(m[1]) || now));
    if (page > 1 && now - oldest > FRESH) s.done = true;
    P.stats.pages++;
    P.stats.links += l.length;
    s.miss = 0;
    if (page > 1) s.page = page + 1;
  } catch (e) {
    P.stats.failed++;
    P.lastError = String(e?.message || e).slice(0, 80);
    s.miss++;
    // one odd refusal of an old page: skip it; a site that keeps refusing is left alone, longer each time
    if (page > 1 && s.miss < 3) s.page = page + 1;
    else s.until = now + Math.min(12, s.miss) * 3600000;
  }
}
export const pressSaved = () => P.sites;
export function pressLoad(j) {
  if (j && typeof j === "object") for (const f of FEEDS) if (j[f.id] && !P.sites[f.id]) P.sites[f.id] = { ...j[f.id], front: 0, until: 0, miss: 0, sweep: 0 };
}
export const pressStatus = () => ({ ...P.stats, lastError: P.lastError, sites: Object.fromEntries(FEEDS.map((f) => [f.id, { page: site(f.id).page, done: site(f.id).done || site(f.id).page > f.back || undefined, resting: Date.now() < site(f.id).until || undefined }])) });
