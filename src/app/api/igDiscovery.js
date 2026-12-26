// Fresh Instagram posts about crypto, read with Meta's own Instagram API (Business Discovery): the newest posts of crypto news
// sites', exchanges' and projects' public professional accounts, and the newest posts under a few crypto hashtags.
// Only each post's address and the time it was posted are taken (Instagram's frame then shows it); captions, names and
// counts are never kept. It needs the owner's free Meta key in Hostinger: IG_ACCESS_TOKEN (a long-lived token of their
// Instagram professional account's app) and IG_USER_ID (that account's id, 1784…). Without them it does nothing.
// The post robot (socialBot.js) calls igTurn() on its turns and keeps what it hands back like any other Instagram post.
const S = (globalThis.__prIgDisc ||= { i: 0, next: new Map(), bad: new Map(), calls: [], tags: {}, found: 0, last: 0, err: "", errAt: 0, busy: false, off: 0 });

const FRESH = 48 * 3600e3; // the Instagram page shows posts of the last 48 hours
const EVERY = 30 * 60e3; // each account and hashtag about every 30 minutes
const GAP = 20e3; // one call every 20 s at most (about 100 an hour; Meta allows more)
const GRAPH = "https://graph.facebook.com/v25.0";

// Public professional accounts that post about crypto every day. A name Meta doesn't know as a professional account
// answers an error and is skipped for a week.
const ACCOUNTS = [
  "cointelegraph", "coindesk", "decryptmedia", "bitcoinmagazine", "theblock__", "blockworks_", "watcher.guru", "cryptodaily",
  "binance", "coinbase", "krakenfx", "okx", "bybit_official", "bitget", "kucoinexchange", "cryptocom", "bingxofficial",
  "coindcx", "coinswitch", "mudrex", "zebpay", "wazirxindia",
  "solana", "ethereum", "phantom", "dexscreener", "jupiterexchange", "tether_to", "circle",
];
// the newest posts under these hashtags (Meta allows 30 different ones a week; the same few are asked again and again)
const TAGS = ["bitcoin", "crypto", "memecoin", "solana", "cryptonews"];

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
const media = "id,permalink,media_type,media_product_type,timestamp";
function hand(list, onPost) {
  const now = Date.now();
  let n = 0;
  for (const m of list || []) {
    const at = Date.parse(String(m?.timestamp || "").replace(/\+0000$/, "Z"));
    if (!m?.permalink || !(at > 0) || now - at > FRESH) continue;
    onPost({ url: m.permalink, at, reel: m.media_product_type === "REELS" || /\/reel\//.test(m.permalink) });
    n++;
  }
  S.found += n;
  return n;
}
// the job due first: an account or a hashtag that wasn't read in the last half hour
function nextJob(now) {
  const jobs = [...ACCOUNTS.map((a) => ["a", a]), ...TAGS.map((t) => ["t", t])];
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
  if (now < S.off || now - S.last < GAP) return;
  const job = nextJob(now);
  if (!job) return;
  S.busy = true;
  S.last = now;
  const id = job.join(":");
  try {
    if (job[0] === "a") {
      const j = await graph(me(), { fields: `business_discovery.username(${job[1]}){media.limit(25){${media}}}` });
      hand(j?.business_discovery?.media?.data, onPost);
    } else {
      let tag = S.tags[job[1]];
      if (!tag) {
        const j = await graph("ig_hashtag_search", { user_id: me(), q: job[1] });
        tag = S.tags[job[1]] = j?.data?.[0]?.id || null;
      }
      if (tag) {
        const j = await graph(`${tag}/recent_media`, { user_id: me(), fields: media, limit: "50" });
        hand(j?.data, onPost);
      }
    }
    S.next.set(id, now + EVERY);
    S.err = "";
  } catch (e) {
    S.err = `${id}: ${e.message}`;
    S.errAt = now;
    if (e.code === 190) S.off = now + 30 * 60e3; // the key ran out or was changed: try again in half an hour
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
