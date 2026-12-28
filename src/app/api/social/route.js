// The Community page's X, Instagram, Bluesky and News categories: real posts coins were made from, kept by the post robot
// (../socialBot.js), open Bluesky posts about crypto, kept by the Bluesky robot (../blueskyPosts.js, k=b, sorts
// hot|new|top|talk), and news headlines and forum threads, kept by the news robot (../newsPosts.js, k=n, sorts hot|new|talk,
// cat news|forums|…; ?k=n&thread=<key> = a forum thread's first comments); this only reads what they hold.
//   GET ?k=x|i&sort=hot|new|copied|big|names&cat=memes|crypto|media|reels|pics|coins&q=&from=0&n=24 → a page of posts
//   (sort=crypto = what the crypto press quotes, cat=t:b|e|s|x|m|r|h|i|d a topic) · ?boot=1 → the first moment of both pages
//   ?sums=1 → how many posts, the most copied one, and the people whose posts become coins
//   ?coin=<address>&chain=<id> → the posts one coin was made from · ?status=1 → the robot's own state
//   POST { add: { url, coin? } } a visitor's find · { report: key } · { gone: key } (the robot checks it itself) · { shape: key, r } how tall a post is
import { gzipSync } from "node:zlib";
import { socialFeed, socialSums, socialBoot, noteFrames, noteShape, socialStatus, postsOfCoin, addPost, reportPost, recheckPost } from "../socialBot";
import { bskyFeed, bskySums, bskyReport, bskyStatus } from "../blueskyPosts";
import { newsFeed, newsSums, newsReport, newsStatus, newsThread } from "../newsPosts";
import { bodyText } from "../reqBody";
import { visitorIp } from "../visitor";

const sums = () => ({ ...socialSums(), b: bskySums(), n: newsSums() });
const boot = () => {
  const j = socialBoot();
  return { ...j, sums: { ...j.sums, b: bskySums(), n: newsSums() }, b: bskyFeed({ sort: "hot", n: 24 }), n: newsFeed({ sort: "hot", n: 24 }) };
};

export const dynamic = "force-dynamic";
const KEPT = (globalThis.__prSocialPages ||= new Map()); // query -> { at, gz }
const json = (d, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });

function answer(key, ttl, make) {
  let c = KEPT.get(key);
  if (!c || Date.now() - c.at > ttl) {
    c = { at: Date.now(), gz: gzipSync(JSON.stringify(make()), { level: 5 }) };
    KEPT.delete(key);
    KEPT.set(key, c);
    if (KEPT.size > 120) KEPT.delete(KEPT.keys().next().value);
  }
  return new Response(c.gz, { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if (q.get("status")) return json({ ...socialStatus(), bluesky: bskyStatus(), news: newsStatus() });
  if (q.get("thread")) return json(await newsThread(String(q.get("thread")).slice(0, 40)));
  if (q.get("sums")) return answer("sums", 15000, sums);
  if (q.get("boot")) return answer("boot", 8000, boot);
  const coin = String(q.get("coin") || "").replace(/[^A-Za-z0-9:._-]/g, "").slice(0, 120);
  if (coin) return json({ posts: await postsOfCoin(String(q.get("chain") || "solana").replace(/[^a-z0-9_-]/gi, "").slice(0, 30), coin) });
  const int = (k, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(Number(q.get(k))) || d));
  const o = { k: ["i", "b", "n"].includes(q.get("k")) ? q.get("k") : "x", sort: String(q.get("sort") || "hot").slice(0, 8), cat: String(q.get("cat") || "").slice(0, 8), q: String(q.get("q") || "").replace(/[\u0000-\u001f]+/g, " ").slice(0, 60), from: int("from", 0, 9000, 0), n: int("n", 1, 60, 24) };
  return answer(JSON.stringify(o), 8000, () => (o.k === "b" ? bskyFeed(o) : o.k === "n" ? newsFeed(o) : socialFeed(o)));
}

export async function POST(req) {
  const raw = await bodyText(req, 8 * 1024).catch(() => "");
  if (raw.length > 2000) return json({ error: "Too long" }, 413);
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "Not readable" }, 400);
  }
  const ip = visitorIp(req);
  if (b?.add) {
    const r = await addPost({ url: String(b.add.url || "").slice(0, 400), coin: String(b.add.coin || "").slice(0, 80), ip });
    if (r.ok) KEPT.clear();
    return json(r);
  }
  if (b?.report) {
    const k = String(b.report);
    return json(k.startsWith("b:") ? bskyReport(k, ip) : k.startsWith("n:") ? newsReport(k, ip) : reportPost(k, ip));
  }
  if (b?.gone) recheckPost(b.gone);
  if (b?.shape) noteShape(b.shape, b.r, ip);
  if (b?.frames && typeof b.frames === "object") noteFrames(b.frames);
  return json({ ok: true });
}
