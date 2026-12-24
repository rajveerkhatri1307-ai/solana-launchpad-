import { NextResponse } from "next/server";
import { chartBotStatus } from "../chartBot";

export const dynamic = "force-dynamic";

// What the chart robot is doing (shown on /admin). ?mint=<address>: its last check of one coin.
export async function GET(request) {
  const mint = String(new URL(request.url).searchParams.get("mint") || "").trim();
  return NextResponse.json(chartBotStatus(mint), { headers: { "Cache-Control": "no-store" } });
}
