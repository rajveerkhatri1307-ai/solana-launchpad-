import { NextResponse } from "next/server";
import { launchAlertsStatus } from "../launchAlerts";

export const dynamic = "force-dynamic";

// Status of the Telegram launch alerts (shown on /admin). Never returns the bot token.
export async function GET() {
  return NextResponse.json(launchAlertsStatus(), { headers: { "Cache-Control": "no-store" } });
}
