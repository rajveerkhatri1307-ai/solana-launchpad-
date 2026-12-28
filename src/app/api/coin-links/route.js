// A screen of coins' own links (website, X, Telegram) at once, for the icons under their names (coinLinks.js)
import { NextResponse } from "next/server";
import { linksOf, linkStats } from "../coinLinks";
import { bodyJson } from "../reqBody";

export const dynamic = "force-dynamic";

export async function POST(req) {
  let keys = [];
  try {
    const j = await bodyJson(req, 32 * 1024);
    keys = (Array.isArray(j?.keys) ? j.keys : []).map(String).filter((k) => /^[A-Za-z0-9:._-]{20,120}$/.test(k)).slice(0, 80);
  } catch {}
  return NextResponse.json({ links: linksOf(keys) }, { headers: { "Cache-Control": "no-store" } });
}
export function GET() {
  return NextResponse.json(linkStats(), { headers: { "Cache-Control": "no-store" } });
}
