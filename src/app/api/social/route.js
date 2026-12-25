// The Community page's X and Instagram categories: real posts coins were made from, kept by the post robot
// (../socialBot.js); this only reads what it holds.
//   GET ?k=x|i&sort=hot|new|copied|big|names&cat=memes|crypto|media|reels|pics|coins&q=&from=0&n=24 → a page of posts
//   (sort=crypto = what the crypto press quotes, cat=t:b|e|s|x|m|r|h|i|d a topic) · ?boot=1 → the first moment of both pages
//   ?sums=1 → how many posts, the most copied one, and the people whose posts become coins
//   ?coin=<address>&chain=<id> → the posts one coin was made from · ?status=1 → the robot's own state
//   POST { add: { url, coin? } } a visitor's find · { report: key } · { gone: key } (the robot checks it itself) · { shape: key, r } how tall a post is
import { gzipSync } from "node:zlib";
import { socialFeed, socialSums, socialBoot, noteFrames, noteShape, socialStatus, postsOfCoin, addPost, reportPost, recheckPost } from "../socialBot";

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
  if (q.get("status")) return json(socialStatus());
  if (q.get("sums")) return answer("sums", 15000, socialSums);
  if (q.get("boot")) return answer("boot", 8000, socialBoot);
  const coin = String(q.get("coin") || "").replace(/[^A-Za-z0-9:._-]/g, "").slice(0, 120);
  if (coin) return json({ posts: await postsOfCoin(String(q.get("chain") || "solana").replace(/[^a-z0-9_-]/gi, "").slice(0, 30), coin) });
  const int = (k, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(Number(q.get(k))) || d));
  const o = { k: q.get("k") === "i" ? "i" : "x", sort: String(q.get("sort") || "hot").slice(0, 8), cat: String(q.get("cat") || "").slice(0, 8), q: String(q.get("q") || "").replace(/[\u0000-\u001f]+/g, " ").slice(0, 60), from: int("from", 0, 9000, 0), n: int("n", 1, 60, 24) };
  return answer(JSON.stringify(o), 8000, () => socialFeed(o));
}

export async function POST(req) {
  const raw = await req.text().catch(() => "");
  if (raw.length > 2000) return json({ error: "Too long" }, 413);
  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "Not readable" }, 400);
  }
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
  if (b?.add) {
    const r = await addPost({ url: String(b.add.url || "").slice(0, 400), coin: String(b.add.coin || "").slice(0, 80), ip });
    if (r.ok) KEPT.clear();
    return json(r);
  }
  if (b?.report) return json(reportPost(b.report, ip));
  if (b?.gone) recheckPost(b.gone);
  if (b?.shape) noteShape(b.shape, b.r, ip);
  if (b?.frames && typeof b.frames === "object") noteFrames(b.frames);
  return json({ ok: true });
}
