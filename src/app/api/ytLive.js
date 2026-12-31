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
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerRobot, beat, easeLevel } from "./robots";
import { INDIAN_VOICES, isMarket, badWords } from "./socialWords";

const FILE = path.join(os.tmpdir(), "createcrypto-yt-live-v1.json");
const API = "https://www.googleapis.com/youtube/v3";
const DAY = 86400e3;
const MIN_SUBS = Math.max(1000, Number(process.env.YT_MIN_SUBS) || 100000);
const BUDGET = 6000; // units in any 24 hours (YouTube's free day is 10,000)
const S = (globalThis.__prYtLive ||= {
  ch: new Map(), // handle -> { id, t (title), img, subs, up (uploads playlist), at, none }
  cand: new Map(), // video id -> { ch: handle, at (first seen), seen }
  live: [],
  units: [], // [time, n]
  i: 0,
  last: { resolve: 0, list: 0, check: 0 },
  loaded: false,
  busy: false,
  on: false,
  err: "",
  stats: { calls: 0, failed: 0, found: 0 },
});

const key = () => String(process.env.YOUTUBE_API_KEY || "").trim();
const handles = () => {
  const extra = String(process.env.YT_LIVE_HANDLES || "").split(/[\s,]+/).map((h) => h.trim().toLowerCase().replace(/^@/, ""));
  return [...new Set([...INDIAN_VOICES, ...extra])].filter((h) => /^[a-z0-9._-]{3,30}$/.test(h));
};
const spent = () => {
  const now = Date.now();
  S.units = S.units.filter(([t]) => now - t < DAY);
  return S.units.reduce((a, [, n]) => a + n, 0);
};
async function yt(pathName, params) {
  if (spent() >= BUDGET) throw new Error("day's budget used");
  S.units.push([Date.now(), 1]);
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
async function resolveOne(now) {
  const h = handles().find((x) => {
    const c = S.ch.get(x);
    return !c || now - c.at > (c.none ? 7 * DAY : 3 * DAY);
  });
  if (!h) return;
  const j = await yt("channels", { part: "snippet,statistics,contentDetails", forHandle: `@${h}`, maxResults: "1" });
  const it = j?.items?.[0];
  if (!it) {
    S.ch.set(h, { at: now, none: 1 });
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

// the newest uploads of the next big channel: any of the last day becomes a candidate
async function listOne(now) {
  const big = bigOnes();
  if (!big.length) return;
  const [h, c] = big[S.i++ % big.length];
  const j = await yt("playlistItems", { part: "contentDetails", playlistId: c.up, maxResults: "5" });
  for (const it of j?.items || []) {
    const id = it.contentDetails?.videoId;
    const at = Date.parse(it.contentDetails?.videoPublishedAt || "") || now;
    if (!id || now - at > DAY || S.cand.has(id)) continue;
    S.cand.set(id, { ch: h, at: now });
  }
}
// candidates checked together: live now, embeddable, about the markets
async function checkLive(now) {
  for (const [id, v] of S.cand) if (now - v.at > DAY) S.cand.delete(id);
  const ids = [...S.cand.keys()].slice(0, 50);
  if (!ids.length) {
    S.live = [];
    return;
  }
  const j = await yt("videos", { part: "snippet,liveStreamingDetails,status", id: ids.join(","), maxResults: "50" });
  const got = new Map((j?.items || []).map((v) => [v.id, v]));
  const live = [];
  for (const id of ids) {
    const v = got.get(id);
    const cand = S.cand.get(id);
    const state = v?.snippet?.liveBroadcastContent;
    if (!v || state === "none" || v.liveStreamingDetails?.actualEndTime) {
      S.cand.delete(id); // an ordinary upload or a finished stream: never asked again
      continue;
    }
    if (state !== "live") continue; // upcoming: asked again next minute
    const title = clean(v.snippet?.title, 140);
    const words = `${title} ${clean(v.snippet?.description, 400)}`;
    if (!v.status?.embeddable || !isMarket(words) || badWords(words)) continue;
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
    if (e?.status === 403 || e?.status === 400) S.last.resolve = S.last.list = S.last.check = now + 10 * 60000; // a refused key or used quota: rest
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
  } catch {}
}
function save() {
  if (!S.dirty && Date.now() - (S.savedAt || 0) < 5 * 60000) return;
  S.dirty = false;
  S.savedAt = Date.now();
  fs.promises.writeFile(FILE, JSON.stringify({ ch: [...S.ch], units: S.units })).catch(() => {});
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
  registerRobot({ id: "ytlive", name: "YouTube live robot", job: "Finds big Indian crypto YouTubers streaming now, for the small LIVE button", everyMs: 60000, off: key() ? undefined : "needs YOUTUBE_API_KEY in Hostinger", restart: () => start(true) });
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
    big: bigOnes().map(([h, c]) => ({ h, t: c.t, subs: c.subs })),
    minSubs: MIN_SUBS,
    candidates: S.cand.size,
    live: S.live.length,
    unitsLast24h: spent(),
    budget: BUDGET,
    err: S.err || null,
    ...S.stats,
  };
}
