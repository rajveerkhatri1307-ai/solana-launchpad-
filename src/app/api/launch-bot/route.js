import { NextResponse } from "next/server";
import { launchBotStatus, checkLaunchNow } from "../launchBot";
import { tooMany } from "../visitor";
import { isAddr } from "../curveData";

export const dynamic = "force-dynamic";

// The launch robot's findings: GET /api/launch-bot (every launch), ?mint=<coin> (one coin; &now=1 checks it at once)
export async function GET(req) {
  const busy = tooMany(req, "launch-bot", 60);
  if (busy) return busy;
  const q = new URL(req.url).searchParams;
  const mint = q.get("mint") || "";
  if (mint) {
    if (!isAddr(mint)) return NextResponse.json({ error: "Not a coin address" }, { status: 400 });
    const coin = q.get("now") === "1" ? await checkLaunchNow(mint).catch(() => null) : launchBotStatus(mint);
    return NextResponse.json({ coin }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(launchBotStatus(), { headers: { "Cache-Control": "no-store" } });
}
