import { NextResponse } from "next/server";
import { priceBotStatus } from "../priceBot";
import { chainCheckStatus } from "../chainCheck";

export const dynamic = "force-dynamic";

// What the price robot is doing (shown on /admin). ?mint=<address>: its quote and sources for one coin.
export async function GET(request) {
  const mint = String(new URL(request.url).searchParams.get("mint") || "").trim();
  const out = priceBotStatus(mint);
  return NextResponse.json(mint ? out : { ...out, otherChains: chainCheckStatus() }, { headers: { "Cache-Control": "no-store" } });
}
