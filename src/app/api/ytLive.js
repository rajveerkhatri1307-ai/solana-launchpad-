// YouTube live robot (started in instrumentation.js, a turn every 5 s; state globalThis.__prYtLive, file createcrypto-yt-live-v1.json):
// which big Indian crypto YouTubers are streaming right now, for the small "LIVE" button at the bottom of every page (LiveButton.js).
// Only YouTube's official Data API v3 (YouTube's robots.txt keeps programs off its channel feeds and pages). It needs the owner's free
// key in Hostinger: YOUTUBE_API_KEY (Google Cloud, "YouTube Data API v3" switched on), sent as the X-Goog-Api-Key header. Without it
// the robot does nothing. The free quota is 10,000 units a day; this robot spends at most ~6,000:
//   - each name (INDIAN_VOICES + YT_LIVE_HANDLES) is looked up once as a YouTube handle (channels.list forHandle, 1 unit), again every
//     3 days for its subscriber count; a name with no channel is asked again after a week;
//   - channels with YT_MIN_SUBS+ subscribers (default 100,000) are "big": one of them is read every 20 s in turn (playlistItems.list on
//     its uploads, 1 unit: a stream is in the uploads list from the moment it starts), so 30 big channels are each read every 10 minutes;
//   - every 60 s the new and still-live videos are checked together (videos.list, 50 per call, 1 unit): live now, embeddable, and about
//     crypto, gold, commodities or futures by its title (socialWords.js isMarket, Hindi too); no badWords.
// Kept: the video id, title, channel name and picture, viewers and start time. Shown in our own player (YouTube's embed), never a link out.
// It also fills Community's YouTube page (ytVideos): market videos of the last 48 hours from the same names plus YT_WORLD (big
// crypto, gold and markets channels worldwide), channels under YT_MIN_SUBS read one every 2 minutes, and one YouTube search every
// 3 hours (100 units, the newest 48 hours by views, an Indian search every other time). Every video goes through the same check
// (embeddable, not made for kids, isMarket, no badWords or giveaway scams); views are refreshed every 30 minutes. Budget 9,000 a day.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerRobot, beat, easeLevel } from "./robots";
import { INDIAN_VOICES, indianVoice, isMarket, badWords, topicsOf } from "./socialWords";

const FILE = path.join(os.tmpdir(), "createcrypto-yt-live-v1.json");
const API = process.env.YOUTUBE_API_BASE || "https://www.googleapis.com/youtube/v3"; // YOUTUBE_API_BASE: a stand-in server for tests
const DAY = 86400e3;
const MIN_SUBS = Math.max(1000, Number(process.env.YT_MIN_SUBS) || 100000);
const BUDGET = 9000; // units in any 24 hours (YouTube's free day is 10,000)
const KEEP = 2 * DAY; // Community shows only the last 48 hours
const MAX_VIDS = 1500;
// big crypto, gold and markets channels outside India (a handle with no channel is simply skipped)
const YT_WORLD = [
  "coinbureau", "altcoindaily", "intothecryptoverse", "cryptobanter", "bankless", "coindesk", "cointelegraph", "kitconews",
  "anthonypompliano", "investanswers", "larkdavis", "cryptocasey", "mmcrypto", "themooncarl", "datadash", "cryptojebb",
  "binance", "coinbase", "coingecko", "solana", "ethereumfoundation", "realvisionfinance", "thedefiant", "blockworks_",
  "unchainedcrypto", "whatbitcoindid", "cryptozombie", "elliotrades", "bitboycrypto", "kitco", "wallstreetmillennial",
  "cnbctelevision", "bloombergtelevision", "yahoofinance", "coinmarketcap", "krakenfx", "cryptocrewuniversity", "tokenmetrics",
];
// Indian crypto, trading and market YouTubers the owner listed (YouTube handles): tagged India, and the only ones the LIVE button shows
const YT_INDIA = [
  "umarpunjabi-v8m", "umarpunjabilive", "umarpunjabiunfiltered", "cryptoindia", "earnwithsapna", "cryptokingkeyur", "cryptobaba1", "asygyan",
  "pushkarrajthakurofficial", "carachanaranade", "sharekhan", "neerajjoshi", "sanjaykathuria", "edurekain", "telusko", "techkinglalit",
  "yuktisbeautifulworld", "tusharloot69", "cryptowithsunny", "cryptocrown", "cryptopoint", "cryptohindi", "bitcoinexpertindia", "cryptonagari",
  "open4profit", "anuragkashyapcrypto",
];
// worldwide crypto and markets YouTubers the owner listed
const YT_WORLD_MORE = [
  "coinbureau", "altcoindaily", "brianjung", "benjaminjcowen", "datadash", "bitboycrypto", "themooncarl", "ivanontech", "boxmining", "cryptocasey",
  "larkdavis", "investanswers", "cryptobantergroup", "sheldonsniper", "ranneuner", "elliotrades", "alexbeckerschannel", "jrnycrypto",
  "coinmarketcapofficial", "bankless", "unchainedpodcast", "cryptomasun", "cryptowendyo", "virtualbacon", "davincij15", "krowncryptocave",
  "cryptojebb", "mmcrypto", "cryptorover", "austinhilton", "claybro", "zachhumphries", "cilinixcrypto", "jacobcryptobury", "alessandrodecrypto",
  "matthewperry", "99bitcoins", "sheldonevans", "technicalroundup", "tradermayne", "anthonypompliano", "realvision", "kitconews",
  "stansberryresearch", "bloombergtelevision", "cnbctelevision", "tastylive", "smbcapital", "thetradingchannel", "raynerteo", "natbrunell",
  "professorcrypto", "cryptoolga", "fabrinftpro", "itsmebnzz", "mohammadkhalidcrypto",
];
const SEARCHES = [
  ["crypto news today"], ["bitcoin price analysis"], ["crypto news hindi", "IN"], ["memecoin"], ["solana news"],
  ["crypto market update", "IN"], ["gold price today"], ["ethereum news"], ["bitcoin hindi", "IN"], ["altcoins"],
];
// giveaway and "double your coins" streams copy real channels; never shown
const SCAM_VID = /\b(give ?away|giving away|double your|send \d|free (btc|eth|sol|crypto|bitcoin)|airdrop claim|claim (your|free)|elon musk.{0,30}(live|bitcoin|crypto)|get rich quick)\b/i;
const S = (globalThis.__prYtLive ||= {
  ch: new Map(), // handle -> { id, t (title), img, subs, up (uploads playlist), at, none }
  vids: new Map(), // video id -> the page's record (see keepVideo)
  skip: new Map(), // video id -> when it failed the check (not asked again for 48 hours)
  j: 0, // turn of the smaller channels
  q: 0, // turn of the searches
  cand: new Map(), // video id -> { ch: handle, at (first seen), seen }
  live: [],
  units: [], // [time, n]
  i: 0,
  last: { resolve: 0, list: 0, check: 0, small: 0, search: 0, views: 0 },
  loaded: false,
  busy: false,
  on: false,
  err: "",
  stats: { calls: 0, failed: 0, found: 0 },
});

const key = () => String(process.env.YOUTUBE_API_KEY || "").trim();
const extraHandles = () => String(process.env.YT_LIVE_HANDLES || "").split(/[\s,]+/).map((h) => h.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
const handles = () => [...new Set([...YT_INDIA, ...INDIAN_VOICES, ...extraHandles(), ...YT_WORLD, ...YT_WORLD_MORE])].filter((h) => /^[a-z0-9._-]{3,30}$/.test(h));
const INDIA_SET = new Set(YT_INDIA);
// an Indian channel: the owner's YouTube list, an Indian voice, or a YT_LIVE_HANDLES name
const indianCh = (h) => Boolean(h) && (INDIA_SET.has(h) || indianVoice(h) || extraHandles().includes(h));
const spent = () => {
  const now = Date.now();
  S.units = S.units.filter(([t]) => now - t < DAY);
  return S.units.reduce((a, [, n]) => a + n, 0);
};
async function yt(pathName, params, cost = 1) {
  if (spent() + cost > BUDGET) throw new Error("day's budget used");
  S.units.push([Date.now(), cost]);
  S.stats.calls++;
  const r = await fetch(`${API}/${pathName}?${new URLSearchParams(params)}`, { cache: "no-store", signal: AbortSignal.timeout(10000), headers: { "X-Goog-Api-Key": key(), Accept: "application/json" } });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const e = new Error(`${r.status} ${String(j?.error?.errors?.[0]?.reason || j?.error?.message || "").slice(0, 80)}`);
    e.status = r.status;
    throw e;
  }
  return j;
}
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const httpsImg = (u) => (/^https:\/\/[a-z0-9.-]+\.(?:ggpht|googleusercontent|ytimg)\.com\//i.test(String(u || "")) ? String(u) : null);

// one name not looked up (or stale): its channel, subscribers and uploads list
const LOOK_V = 2; // a miss recorded by an older lookup is asked again
const looks = []; // the last lookups as YouTube answered them (status: lastLookups)
async function resolveOne(now) {
  const h = handles().find((x) => {
    const c = S.ch.get(x);
    return !c || (c.none && c.v !== LOOK_V) || now - c.at > (c.none ? 7 * DAY : 3 * DAY);
  });
  if (!h) return;
  const j = await yt("channels", { part: "snippet,statistics,contentDetails", forHandle: `@${h}`, maxResults: "1" });
  const it = j?.items?.[0];
  looks.unshift({ h, n: Array.isArray(j?.items) ? j.items.length : null, total: j?.pageInfo?.totalResults ?? null, kind: j?.kind || null, subs: Number(it?.statistics?.subscriberCount) || 0 });
  looks.length = Math.min(looks.length, 8);
  if (!it) {
    S.ch.set(h, { at: now, none: 1, v: LOOK_V });
  } else {
    S.ch.set(h, {
      at: now,
      id: it.id,
      t: clean(it.snippet?.title, 60),
      img: httpsImg(it.snippet?.thumbnails?.default?.url),
      subs: Number(it.statistics?.subscriberCount) || 0,
      up: it.contentDetails?.relatedPlaylists?.uploads || null,
    });
  }
  S.dirty = true;
}
const bigOnes = () => [...S.ch.entries()].filter(([, c]) => c.up && c.subs >= MIN_SUBS).sort((a, b) => b[1].subs - a[1].subs);

const smallOnes = () => [...S.ch.entries()].filter(([, c]) => c.up && c.subs < MIN_SUBS);
// the newest uploads of one channel: any of the last 48 hours not seen yet becomes a candidate
async function readChannel(h, c, now) {
  const j = await yt("playlistItems", { part: "contentDetails", playlistId: c.up, maxResults: "6" });
  for (const it of j?.items || []) {
    const id = it.contentDetails?.videoId;
    const at = Date.parse(it.contentDetails?.videoPublishedAt || "") || now;
    if (!id || now - at > KEEP || S.cand.has(id) || S.vids.has(id) || S.skip.has(id)) continue;
    S.cand.set(id, { ch: h, at: now });
  }
}
async function listOne(now) {
  const big = bigOnes();
  if (!big.length) return;
  const [h, c] = big[S.i++ % big.length];
  await readChannel(h, c, now);
}
async function listSmall(now) {
  const small = smallOnes();
  if (!small.length) return;
  const [h, c] = small[S.j++ % small.length];
  await readChannel(h, c, now);
}
// one search: the most watched market videos of the last 48 hours (100 units)
async function searchOne(now) {
  const [q, region] = SEARCHES[S.q++ % SEARCHES.length];
  const params = { part: "snippet", type: "video", order: "viewCount", q, maxResults: "25", publishedAfter: new Date(now - KEEP).toISOString(), safeSearch: "strict", videoEmbeddable: "true" };
  if (region) Object.assign(params, { regionCode: region, relevanceLanguage: "hi" });
  const j = await yt("search", params, 100);
  for (const it of j?.items || []) {
    const id = it.id?.videoId;
    if (!id || S.cand.has(id) || S.vids.has(id) || S.skip.has(id)) continue;
    S.cand.set(id, { ch: null, at: now, found: 1 });
  }
}
// a video is about markets by its title; a followed channel's upload may say it in its description only when the channel itself is a
// crypto / trading / markets channel by its name, or its title speaks of trading or the share market (a coding channel's "AI roadmap" isn't)
const MKT_TITLE = /\b(trading|trader|traders|stock ?market|share ?market|nifty|sensex|bank ?nifty|option ?chain|price action)\b|ट्रेडिंग|शेयर ?बाजार|शेयर ?मार्केट/i;
const MKT_CH = /crypto|bitcoin|\bbtc\b|coin|trad(?:e|er|es|ing)|market|financ|invest|money|wealth|stock|kitco|bank|क्रिप्टो/i;
const CRYPTO_CH = /crypto|bitcoin|\bbtc\b|coin|क्रिप्टो/i; // a channel that is about crypto by its very name
const onTopic = (title, chTitle, desc) =>
  isMarket(title) || MKT_TITLE.test(title) || CRYPTO_CH.test(chTitle || "") || (MKT_CH.test(chTitle || "") && isMarket(`${title} ${desc || ""}`));
// what the page keeps of one video
function keepVideo(v, cand, now) {
  const at = Date.parse(v.snippet?.publishedAt || "") || now;
  if (now - at > KEEP) return;
  const title = clean(v.snippet?.title, 140);
  const words = `${title} ${clean(v.snippet?.description, 500)}`;
  // a search's find must say it in its title; a followed market channel's upload may say it in its description (onTopic)
  const about = isMarket(title) || (cand?.ch && onTopic(title, S.ch.get(cand.ch)?.t || v.snippet?.channelTitle, words));
  if (!v.status?.embeddable || v.status?.madeForKids || v.status?.privacyStatus !== "public" || !about || badWords(words) || SCAM_VID.test(words)) return;
  const views = Number(v.statistics?.viewCount) || 0;
  if (cand?.found && views < 1000) return; // a search's find needs some audience; a followed channel's upload doesn't
  const c = (cand?.ch && S.ch.get(cand.ch)) || {};
  const dur = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(v.contentDetails?.duration || "");
  const d = dur ? (Number(dur[1]) || 0) * 3600 + (Number(dur[2]) || 0) * 60 + (Number(dur[3]) || 0) : 0;
  const live = v.snippet?.liveBroadcastContent === "live" ? 1 : 0;
  const tp = topicsOf(words);
  S.vids.set(v.id, {
    id: v.id,
    t: title,
    tx: clean(v.snippet?.description, 200),
    ch: c.t || clean(v.snippet?.channelTitle, 60),
    img: c.img || null,
    subs: c.subs || 0,
    th: httpsImg(v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.high?.url || v.snippet?.thumbnails?.default?.url),
    at,
    d,
    v: views,
    lk: Number(v.statistics?.likeCount) || 0,
    cm: Number(v.statistics?.commentCount) || 0,
    live,
    w: Number(v.liveStreamingDetails?.concurrentViewers) || 0,
    in: indianCh(cand?.ch) || tp.includes("i") ? 1 : 0,
    tp,
    seen: now,
  });
  if (S.vids.size > MAX_VIDS) {
    const old = [...S.vids.values()].sort((a, b) => a.at - b.at).slice(0, S.vids.size - MAX_VIDS);
    for (const o of old) S.vids.delete(o.id);
  }
  S.dirty = true;
}
// views of the kept videos, 50 a call, the ones read longest ago first
async function refreshViews(now) {
  for (const [id, v] of S.vids) if (now - v.at > KEEP) S.vids.delete(id);
  const ids = [...S.vids.values()].filter((v) => now - v.seen > 30 * 60000).sort((a, b) => a.seen - b.seen).slice(0, 50).map((v) => v.id);
  if (!ids.length) return;
  const j = await yt("videos", { part: "snippet,statistics,status,contentDetails,liveStreamingDetails", id: ids.join(","), maxResults: "50" });
  const got = new Map((j?.items || []).map((v) => [v.id, v]));
  for (const id of ids) {
    const v = got.get(id);
    const was = S.vids.get(id);
    if (!v || !v.status?.embeddable || v.status?.privacyStatus !== "public") {
      S.vids.delete(id); // removed, made private or no longer embeddable
      continue;
    }
    was.v = Number(v.statistics?.viewCount) || was.v;
    was.lk = Number(v.statistics?.likeCount) || was.lk;
    was.cm = Number(v.statistics?.commentCount) || was.cm;
    was.live = v.snippet?.liveBroadcastContent === "live" ? 1 : 0;
    was.w = Number(v.liveStreamingDetails?.concurrentViewers) || 0;
    was.seen = now;
  }
  S.dirty = true;
}
// candidates checked together: live now, embeddable, about the markets
async function checkLive(now) {
  for (const [id, v] of S.cand) if (now - v.at > KEEP) S.cand.delete(id);
  for (const [id, t] of S.skip) if (now - t > KEEP) S.skip.delete(id);
  const ids = [...S.cand.keys()].slice(0, 50);
  if (!ids.length) {
    S.live = [];
    return;
  }
  const j = await yt("videos", { part: "snippet,liveStreamingDetails,status,statistics,contentDetails", id: ids.join(","), maxResults: "50" });
  const got = new Map((j?.items || []).map((v) => [v.id, v]));
  const live = [];
  for (const id of ids) {
    const v = got.get(id);
    const cand = S.cand.get(id);
    const state = v?.snippet?.liveBroadcastContent;
    if (v && state !== "upcoming") keepVideo(v, cand, now); // the YouTube page: uploads, finished and running streams
    if (!v || state === "none" || v.liveStreamingDetails?.actualEndTime) {
      S.cand.delete(id); // an ordinary upload or a finished stream: never asked again
      if (!S.vids.has(id)) S.skip.set(id, now);
      continue;
    }
    if (state !== "live") continue; // upcoming: asked again next minute
    const title = clean(v.snippet?.title, 140);
    const words = `${title} ${clean(v.snippet?.description, 400)}`;
    if (!v.status?.embeddable || !isMarket(words) || badWords(words) || SCAM_VID.test(words) || !indianCh(cand.ch)) continue; // the button: Indian channels only
    const c = S.ch.get(cand.ch) || {};
    live.push({
      id,
      t: title,
      ch: c.t || clean(v.snippet?.channelTitle, 60),
      img: c.img || null,
      th: httpsImg(v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url),
      subs: c.subs || 0,
      w: Number(v.liveStreamingDetails?.concurrentViewers) || 0,
      since: Date.parse(v.liveStreamingDetails?.actualStartTime || "") || null,
    });
  }
  live.sort((a, b) => b.w - a.w || b.subs - a.subs);
  if (live.length && !S.live.some((x) => live.find((y) => y.id === x.id))) S.stats.found++;
  S.live = live.slice(0, 12);
  S.liveAt = now;
}

async function turn() {
  if (S.busy || !key()) return;
  S.busy = true;
  const now = Date.now();
  try {
    load();
    if (easeLevel() < 2) {
      if (now - S.last.resolve > 15000) {
        S.last.resolve = now;
        await resolveOne(now);
      }
      if (now - S.last.list > 20000) {
        S.last.list = now;
        await listOne(now);
      }
      if (now - S.last.small > 120000) {
        S.last.small = now;
        await listSmall(now);
      }
      if (now - S.last.search > 3 * 3600e3 && spent() < BUDGET - 1500) {
        S.last.search = now;
        await searchOne(now);
      }
      if (now - S.last.views > 60000) {
        S.last.views = now;
        await refreshViews(now);
      }
    }
    if (now - S.last.check > 60000) {
      S.last.check = now;
      await checkLive(now);
    }
    S.err = "";
    save();
    beat("ytlive");
  } catch (e) {
    S.stats.failed++;
    S.err = String(e?.message || e).slice(0, 120);
    if (e?.status === 403 || e?.status === 400) S.last.resolve = S.last.list = S.last.check = S.last.small = S.last.views = now + 10 * 60000; // a refused key or used quota: rest
    beat("ytlive", e);
  } finally {
    S.busy = false;
  }
}

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [h, c] of j.ch || []) S.ch.set(h, c);
    for (const u of j.units || []) S.units.push(u);
    for (const v of j.vids || []) if (v?.id && Date.now() - v.at < KEEP) S.vids.set(v.id, v);
    if (j.search) S.last.search = j.search;
  } catch {}
}
function save() {
  if (!S.dirty && Date.now() - (S.savedAt || 0) < 5 * 60000) return;
  S.dirty = false;
  S.savedAt = Date.now();
  fs.promises.writeFile(FILE, JSON.stringify({ ch: [...S.ch], units: S.units, vids: [...S.vids.values()], search: S.last.search })).catch(() => {});
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  clearInterval(S.timer);
  S.busy = false;
  S.timer = setInterval(turn, 5000);
  S.timer.unref?.();
}
export function startYtLive() {
  registerRobot({ id: "ytlive", name: "YouTube robot", job: "Finds big Indian crypto YouTubers streaming now (LIVE button) and keeps Community's YouTube page of market videos", everyMs: 60000, off: key() ? undefined : "needs YOUTUBE_API_KEY in Hostinger", restart: () => start(true) });
  start(false);
}
/** Streams on now (biggest audience first) */
export function ytLive() {
  const fresh = S.liveAt && Date.now() - S.liveAt < 5 * 60000;
  return { on: Boolean(key()), at: S.liveAt || 0, live: fresh ? S.live : [] };
}
export function ytLiveStatus() {
  load();
  const ch = [...S.ch.entries()];
  return {
    on: Boolean(key()),
    names: handles().length,
    lookedUp: ch.length,
    found: ch.filter(([, c]) => c.id).length,
    lastLookups: looks,
    big: bigOnes().map(([h, c]) => ({ h, t: c.t, subs: c.subs })),
    minSubs: MIN_SUBS,
    candidates: S.cand.size,
    videos: S.vids.size,
    live: S.live.length,
    unitsLast24h: spent(),
    budget: BUDGET,
    err: S.err || null,
    calls: S.stats.calls,
    failed: S.stats.failed,
    streamsSeen: S.stats.found, // live streams found so far (it used to overwrite "found", the channels found)
  };
}

const hot = (v, now) => {
  const hours = Math.max(1, (now - v.at) / 3600e3);
  return ((v.v + v.lk * 20 + v.cm * 40) / Math.pow(hours + 2, 1.3)) * (v.in ? 1.5 : 1) * (v.live ? 2 : 1);
};
/** Community's YouTube page: sort hot | new | top | talk; cat all | india | live | shorts | long | t:<topic letter>; q words */
export function ytVideos({ sort = "hot", cat = "", q = "", from = 0, n = 24 } = {}) {
  load();
  const now = Date.now();
  let all = [...S.vids.values()].filter((v) => now - v.at < KEEP && onTopic(v.t, v.ch, v.tx));
  const sums = { videos: all.length, day: all.filter((v) => now - v.at < DAY).length, channels: new Set(all.map((v) => v.ch)).size, india: all.filter((v) => v.in).length, live: all.filter((v) => v.live).length };
  if (cat === "india") all = all.filter((v) => v.in);
  else if (cat === "live") all = all.filter((v) => v.live);
  else if (cat === "shorts") all = all.filter((v) => v.d > 0 && v.d <= 60);
  else if (cat === "long") all = all.filter((v) => v.d > 60 || v.live);
  else if (/^t:[a-z]$/.test(cat)) all = all.filter((v) => v.tp.includes(cat[2]));
  const words = String(q || "").toLowerCase().trim().slice(0, 60);
  if (words) all = all.filter((v) => `${v.t} ${v.ch} ${v.tx}`.toLowerCase().includes(words));
  const by = sort === "new" ? (a, b) => b.at - a.at : sort === "top" ? (a, b) => b.v - a.v : sort === "talk" ? (a, b) => b.cm - a.cm || b.v - a.v : (a, b) => hot(b, now) - hot(a, now);
  all.sort(by);
  // one channel at most twice in every ten, so a busy channel doesn't fill the page
  if (sort === "hot" && !words) {
    const out = [];
    const rest = [];
    const count = new Map();
    for (const v of all) {
      const k = v.ch;
      const c = count.get(k) || 0;
      if (c >= 2) rest.push(v);
      else {
        out.push(v);
        count.set(k, c + 1);
        if (out.length % 10 === 0) count.clear();
      }
    }
    all = out.concat(rest);
  }
  const start = Math.max(0, Number(from) || 0);
  const size = Math.min(60, Math.max(1, Number(n) || 24));
  return { on: Boolean(key()), all: all.length, more: start + size < all.length, rows: all.slice(start, start + size), sums };
}
