// Community → Signals: POST { items: [{ mint, kind }] } records the coins showing a signal (priced by the server)
// and returns each one's call; GET returns the 24-hour track record. See ../signalLog.js.
import { NextResponse } from "next/server";
import { recordSignals, signalStats } from "../signalLog";
import { bodyJson } from "../reqBody";
import { tooMany } from "../visitor";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function POST(req) {
  const busy = tooMany(req, "signal-log", 60);
  if (busy) return busy;
  try {
    const body = await bodyJson(req, 64 * 1024).catch(() => null);
    const calls = await recordSignals(body?.items);
    return NextResponse.json({ calls }, noStore);
  } catch {
    return NextResponse.json({ calls: {} }, noStore);
  }
}

export async function GET() {
  try {
    return NextResponse.json(await signalStats(), noStore);
  } catch {
    return NextResponse.json({ calls24h: 0, judged: 0 }, noStore);
  }
}
