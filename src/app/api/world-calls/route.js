// The world feed (Community): coins called all over the world and what really happened after each call. Kept by the
// world callout robot (../worldCalls.js); this only reads what it holds, so it answers in milliseconds.
//   GET ?src=gt,jup&chain=base&min=2&sort=new|now|peak&from=0&n=40&within=<hours>&coin=<address> → a page of callouts
//   ?sums=1 → counts, each source's track record, the 500%+ club, the most-called coins and the best calls
//   ?status=1 → the robot's own state
import { gzipSync } from "node:zlib";
import { worldFeed, worldSums, worldStatus } from "../worldCalls";

export const dynamic = "force-dynamic";
const KEPT = (globalThis.__prWorldPages ||= new Map()); // query -> { at, gz }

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
  if (q.get("status")) return Response.json(worldStatus(), { headers: { "Cache-Control": "no-store" } });
  if (q.get("sums")) return answer("sums", 10000, worldSums);
  const word = (k, len = 60) => String(q.get(k) || "").replace(/[^A-Za-z0-9:._,-]/g, "").slice(0, len);
  const int = (k, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(Number(q.get(k))) || d));
  const o = {
    src: word("src", 120),
    chain: word("chain", 30),
    min: Math.min(10000, Math.max(0, Number(q.get("min")) || 0)),
    sort: ["now", "peak"].includes(q.get("sort")) ? q.get("sort") : "new",
    from: int("from", 0, 4000, 0),
    n: int("n", 1, 100, 40),
    coin: word("coin", 160),
    within: int("within", 0, 168, 0) * 3600000,
    people: q.get("people") === "1",
  };
  return answer(JSON.stringify(o), 4000, () => worldFeed(o));
}
