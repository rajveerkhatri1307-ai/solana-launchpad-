// Streams on now by big Indian crypto YouTubers (api/ytLive.js), for the small LIVE button; ?status=1 = the robot's counters
import { ytLive, ytLiveStatus } from "../ytLive";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const status = new URL(req.url).searchParams.get("status");
  const body = status ? ytLiveStatus() : ytLive();
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": status ? "no-store" : "public, max-age=20" } });
}
