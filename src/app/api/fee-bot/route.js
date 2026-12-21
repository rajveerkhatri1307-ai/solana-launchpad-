import { NextResponse } from "next/server";
import { feeBotStatus, runFeeBotOnce } from "../feeBot";

export const dynamic = "force-dynamic";

// The fee robot's status for /admin (address, last run, what it collected).
//   GET /api/fee-bot          -> status
//   GET /api/fee-bot?run=1    -> run now (at most once every 15 minutes), then status
// It never returns the robot's key; it only ever pays out to the treasury.
let lastManual = 0;

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  let note = null;
  if (searchParams.get("run") === "1") {
    if (Date.now() - lastManual < 15 * 60_000) note = "The robot ran less than 15 minutes ago; try again later.";
    else {
      lastManual = Date.now();
      await runFeeBotOnce("manual");
    }
  }
  return NextResponse.json({ ...feeBotStatus(), note }, { headers: { "Cache-Control": "no-store" } });
}
