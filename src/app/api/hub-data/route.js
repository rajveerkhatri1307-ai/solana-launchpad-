// Pro Hub's market-wide figures, kept ready by the market desk robot (api/hubData.js).
// ?k=world,themes,chains,apps,stables,odds: any of them; ?status=1: how old each one is.
import { NextResponse } from "next/server";
import { hubData, hubStatus } from "../hubData";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  if (p.get("status")) return NextResponse.json(hubStatus());
  const kinds = String(p.get("k") || "world").split(",").slice(0, 8);
  return NextResponse.json(await hubData(kinds), { headers: { "Cache-Control": "no-store" } });
}
