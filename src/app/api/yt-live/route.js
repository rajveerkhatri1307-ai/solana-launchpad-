// Streams on now by big Indian crypto YouTubers (api/ytLive.js), for the small LIVE button; ?videos=1 = Community's YouTube page; ?status=1 = the robot's counters
import { ytLive, ytLiveStatus, ytVideos } from "../ytLive";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const qs = new URL(req.url).searchParams;
  const status = qs.get("status");
  // ?videos=1: Community's YouTube page (sort, cat, q, from, n)
  const body = status ? ytLiveStatus() : qs.get("videos") ? ytVideos({ sort: qs.get("sort") || "hot", cat: qs.get("cat") || "", q: qs.get("q") || "", from: qs.get("from"), n: qs.get("n") }) : ytLive();
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": status ? "no-store" : "public, max-age=20" } });
}
