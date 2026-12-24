// Community → Signals: POST { items: [{ mint, kind }] } records the coins showing a signal (priced by the server)
// and returns each one's call; GET returns the 24-hour track record. See ../signalLog.js.
import { NextResponse } from "next/server";
import { recordSignals, signalStats, signalFeed } from "../signalLog";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const calls = await recordSignals(body?.items);
    return NextResponse.json({ calls }, noStore);
  } catch {
    return NextResponse.json({ calls: {} }, noStore);
  }
}

export async function GET(req) {
  try {
    if (new URL(req.url).searchParams.get("feed") === "1") return NextResponse.json({ feed: await signalFeed(120) }, noStore);
    return NextResponse.json(await signalStats(), noStore);
  } catch {
    return NextResponse.json({ calls24h: 0, judged: 0 }, noStore);
  }
}
