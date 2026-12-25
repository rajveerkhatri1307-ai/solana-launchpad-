// Pro Hub's market-wide figures, kept ready by the market desk robot (api/hubData.js).
// ?k=world,themes,chains,apps,stables,odds or any kind of hubMore.js, several at once; ?status=1: how old each one is.
import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { hubData, hubStatus } from "../hubData";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  if (p.get("status")) return NextResponse.json(hubStatus());
  const kinds = String(p.get("k") || "world").split(",").slice(0, 8);
  return new Response(gzipSync(JSON.stringify(await hubData(kinds))), { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
}
