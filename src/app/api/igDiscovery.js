// Fresh Instagram posts about crypto, read with Meta's own Instagram API (Business Discovery): the newest posts of crypto news
// sites', exchanges' and projects' public professional accounts, and the newest posts under a few crypto hashtags.
// Each post's address and the time it was posted are taken (Instagram's frame then shows it). The caption is read only for
// the coins and markets it names (`mentionWords`: cashtags, tickers in capitals, coin and market names), so the card can offer
// Buy / Futures; the caption itself, names and counts are never kept. A general news account's post is kept only when it
// names crypto, a commodity or a futures market. It needs the owner's free Meta key in Hostinger: IG_ACCESS_TOKEN (a long-lived token of their
// Instagram professional account's app) and IG_USER_ID (that account's id, 1784…). Without them it does nothing.
// The post robot (socialBot.js) calls igTurn() on its turns and keeps what it hands back like any other Instagram post.
import { isMarket, topicsOf, INDIAN_VOICES } from "./socialWords";

const S = (globalThis.__prIgDisc ||= { i: 0, next: new Map(), bad: new Map(), calls: [], tags: {}, found: 0, last: 0, err: "", errAt: 0, busy: false, off: 0 });

const FRESH = 48 * 3600e3; // the Instagram page shows posts of the last 48 hours
const EVERY = 12 * 60e3; // each account and hashtag about every 12 minutes (the round takes ~20 at one call per 22 s)
const GAP = 22e3; // one call every 22 s at most (~160 an hour; Meta allows 200 per user an hour)
const GRAPH = "https://graph.facebook.com/v25.0";

// Public professional accounts that post about crypto every day. A name Meta doesn't know as a professional account
// answers an error and is skipped for a week.
const ACCOUNTS = [
  "cointelegraph", "coindesk", "decryptmedia", "bitcoinmagazine", "theblock__", "blockworks_", "watcher.guru", "cryptodaily",
  "binance", "coinbase", "krakenfx", "okx", "bybit_official", "bitget", "kucoinexchange", "cryptocom", "bingxofficial",
  "giottus", "unocoin",
  "solana", "ethereum", "phantom", "dexscreener", "jupiterexchange", "tether_to", "circle",
  "coingecko", "coinmarketcap", "trustwallet", "metamask", "ledger", "chainlink", "ripple", "polygon", "avalanche", "bitcoin.com",
  "cryptopotato", "beincrypto", "u.today", "cryptoslate", "thedefiant", "kitconews",
];
// general business news accounts: only their posts naming crypto, a commodity or a futures market are kept
const WIDE = ["cnbc", "bloombergbusiness", "reuters", "financialtimes", "wsj", "economictimes", "moneycontrolcom", "businessinsider",
  // India's business news: Economic Times, Moneycontrol, CNBC TV18, Zee Business, NDTV Profit, Mint, Business Standard, Financial Express…
  "cnbctv18india", "zeebusiness", "ndtvprofitindia", "livemint", "businessstandard", "financialexpress", "businesstoday", "etnow", "inc42", "yourstory_co"];
// India's own accounts and hashtags: their posts count as India (the India filter, and a lift in "For you")
// India's crypto and trading voices the owner picked: only their posts naming crypto, a commodity or a futures market are kept,
// each asked about every 90 minutes (a name Meta doesn't know as a professional account is skipped for a week like any other)
const PEOPLE = INDIAN_VOICES.filter((n) => /^[a-z0-9._]{1,30}$/.test(n));
const PEOPLE_EVERY = 90 * 60e3;
const INDIAN = new Set([...PEOPLE, "giottus", "unocoin", "economictimes", "moneycontrolcom",
  "cnbctv18india", "zeebusiness", "ndtvprofitindia", "livemint", "businessstandard", "financialexpress", "businesstoday", "etnow", "inc42", "yourstory_co",
  "cryptoindia", "cryptohindi", "bitcoinindia"]);
// the newest posts under these hashtags (Meta allows 30 different ones a week; the same few are asked again and again)
const TAGS = ["bitcoin", "crypto", "memecoin", "solana", "cryptonews", "ethereum", "gold", "commodities", "futurestrading", "memecoins", "pumpfun", "dogecoin", "shibainu", "cryptotrading", "cryptoindia", "cryptohindi", "bitcoinindia"];

// The coins and markets a caption names, as a short line for the card's Buy / Futures finder (mentions.js reads it like a post's
// words). Only these words are kept, never the caption.
const NAMES = ["bitcoin", "ethereum", "ether", "solana", "ripple", "dogecoin", "cardano", "tron", "toncoin", "chainlink", "avalanche", "polkadot",
  "litecoin", "shiba inu", "pepe", "bonk", "dogwifhat", "hyperliquid", "sui", "aptos", "arbitrum", "optimism", "polygon", "uniswap", "aave",
  "monero", "zcash", "stellar", "tether", "usdc", "bnb", "binance coin", "pump.fun", "jupiter", "raydium", "trump coin", "world liberty",
  "gold", "silver", "brent", "crude", "oil price", "oil prices", "natural gas", "nat gas", "copper", "platinum", "palladium", "nasdaq",
  "s&p 500", "s&p500", "nvidia", "tesla", "apple inc", "microsoft", "alphabet", "amazon", "meta platforms", "microstrategy", "coinbase",
  "robinhood", "circle internet", "palantir", "spacex"];
const NAME_RE = new RegExp(`(?<![\\w$])(${NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\&]/g, "\\$&").replace(/ /g, "\\s+")).join("|")})(?![\\w])`, "gi");
const MARKET_RE = /\b(crypto|bitcoin|btc|ethereum|eth|solana|blockchain|token|memecoin|altcoin|stablecoin|defi|nft|web3|gold|silver|oil|crude|brent|commodit\w*|futures?|copper|natural gas|nasdaq|s&p ?500)\b/i;
export function mentionWords(caption) {
  const t = String(caption || "").slice(0, 2200);
  if (!t) return "";
  const out = new Set();
  for (const m of t.matchAll(/\$[A-Za-z][A-Za-z0-9]{1,11}\b/g)) out.add(m[0]);
  for (const m of t.matchAll(/(?<![\w$#@])[A-Z][A-Z0-9]{1,5}(?![\w])/g)) out.add(m[0]);
  for (const m of t.matchAll(NAME_RE)) out.add(m[0].replace(/\s+/g, " "));
  return [...out].slice(0, 24).join(" · ").slice(0, 300);
}

const token = () => (process.env.IG_ACCESS_TOKEN || "").trim();
const me = () => (process.env.IG_USER_ID || "").trim();
export const igKeyOn = () => Boolean(token() && /^\d{6,25}$/.test(me()));

async function graph(path, params) {
  S.calls = S.calls.filter((t) => Date.now() - t < 3600e3);
  S.calls.push(Date.now());
  const r = await fetch(`${GRAPH}/${path}?${new URLSearchParams({ ...params, access_token: token() })}`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
  const j = await r.json().catch(() => null);
  if (j?.error) {
    const e = new Error(String(j.error.message || "error").replace(/access_token=[^&\s]+/g, "…").slice(0, 160));
    e.code = j.error.code;
    throw e;
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return j;
}
const media = "id,permalink,media_type,media_product_type,timestamp,caption";
function hand(list, onPost, wide = false, indian = false) {
  const now = Date.now();
  let n = 0;
  for (const m of list || []) {
    const at = Date.parse(String(m?.timestamp || "").replace(/\+0000$/, "Z"));
    if (!m?.permalink || !(at > 0) || now - at > FRESH) continue;
    const cap = String(m.caption || "");
    if (wide && !MARKET_RE.test(cap) && !isMarket(cap)) continue; // a general news account's post about something else
    // its topics (letters only, never the caption), India for India's own accounts and hashtags
    const ti = [...new Set(`${topicsOf(cap)}${indian ? "i" : ""}`)].join("") || undefined;
    onPost({ url: m.permalink, at, reel: m.media_product_type === "REELS" || /\/reel\//.test(m.permalink), mw: mentionWords(m.caption) || undefined, ti });
    n++;
  }
  S.found += n;
  return n;
}
// the job due first: an account or a hashtag that wasn't read in the last half hour
function nextJob(now) {
  const jobs = [...ACCOUNTS.map((a) => ["a", a]), ...TAGS.map((t) => ["t", t]), ...WIDE.map((a) => ["w", a]), ...PEOPLE.map((a) => ["p", a])];
  for (let k = 0; k < jobs.length; k++) {
    const j = jobs[(S.i + k) % jobs.length];
    const id = j.join(":");
    if ((S.bad.get(id) || 0) > now || (S.next.get(id) || 0) > now) continue;
    S.i = (S.i + k + 1) % jobs.length;
    return j;
  }
  return null;
}

/** Called on the post robot's turns; hands each fresh post found to onPost({ url, at, reel }). */
export async function igTurn(onPost) {
  if (!igKeyOn() || S.busy) return;
  const now = Date.now();
  // a new key (the owner replaced it in Hostinger) gets a clean slate: what the old one couldn't do may work now
  const kh = token().slice(-12);
  if (S.key !== kh) {
    S.key = kh;
    S.bad.clear();
    S.off = 0;
    S.err = "";
  }
  if (now < S.off || now - S.last < GAP) return;
  const job = nextJob(now);
  if (!job) return;
  S.busy = true;
  S.last = now;
  const id = job.join(":");
  try {
    if (job[0] === "a" || job[0] === "w" || job[0] === "p") {
      const j = await graph(me(), { fields: `business_discovery.username(${job[1]}){media.limit(25){${media}}}` });
      hand(j?.business_discovery?.media?.data, onPost, job[0] !== "a", INDIAN.has(job[1]));
    } else {
      let tag = S.tags[job[1]];
      if (!tag) {
        const j = await graph("ig_hashtag_search", { user_id: me(), q: job[1] });
        tag = S.tags[job[1]] = j?.data?.[0]?.id || null;
      }
      if (tag) {
        const j = await graph(`${tag}/recent_media`, { user_id: me(), fields: media, limit: "50" });
        hand(j?.data, onPost, false, INDIAN.has(job[1]));
      }
    }
    S.next.set(id, now + (job[0] === "p" ? PEOPLE_EVERY : EVERY));
    S.err = "";
  } catch (e) {
    S.err = `${id}: ${e.message}`;
    S.errAt = now;
    if (e.code === 190 || e.code === 10 || e.code === 200) S.off = now + 30 * 60e3; // the key ran out, or lacks a permission: try again in half an hour
    else if ([4, 17, 32, 613].includes(e.code)) S.off = now + 15 * 60e3; // Meta's limit: rest
    else S.bad.set(id, now + 7 * 86400e3); // not a professional account, or hashtag search not allowed for this app
  } finally {
    S.busy = false;
  }
}

export function igStatus() {
  return {
    on: igKeyOn(),
    found: S.found,
    callsLastHour: S.calls.filter((t) => Date.now() - t < 3600e3).length,
    skipped: [...S.bad.entries()].filter(([, t]) => t > Date.now()).map(([k]) => k),
    resting: Date.now() < S.off || undefined,
    lastError: S.err || undefined,
  };
}
