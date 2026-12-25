// Pro Hub's figures from years of daily candles (api/marketStats.js), kept ready on the server.
// ?k=health,coins,months,season,pairs,btc: any of them; ?status=1: how old each one is.
import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { hubStats, statsStatus } from "../marketStats";

export const dynamic = "force-dynamic";
const zipped = new Map(); // one packed copy per question, until the figures change

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  if (p.get("status")) return NextResponse.json(statsStatus());
  const kinds = String(p.get("k") || "health").split(",").slice(0, 6);
  const d = await hubStats(kinds);
  const tag = Object.values(d).map((x) => x.at || 0).join();
  const key = Object.keys(d).join();
  let z = zipped.get(key);
  if (!z || z.tag !== tag || !/[1-9]/.test(tag)) zipped.set(key, (z = { tag, buf: gzipSync(JSON.stringify(d)) }));
  if (zipped.size > 40) zipped.clear();
  return new Response(z.buf, { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
}
