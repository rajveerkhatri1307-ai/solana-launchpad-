import { NextResponse } from "next/server";
import { priceBotStatus } from "../priceBot";

export const dynamic = "force-dynamic";

// What the price robot is doing (shown on /admin). ?mint=<address>: its quote and sources for one coin.
export async function GET(request) {
  const mint = String(new URL(request.url).searchParams.get("mint") || "").trim();
  return NextResponse.json(priceBotStatus(mint), { headers: { "Cache-Control": "no-store" } });
}
