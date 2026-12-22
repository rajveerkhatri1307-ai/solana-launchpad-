import { NextResponse } from "next/server";
import { checkCoins } from "../coinSafety";

export const dynamic = "force-dynamic";

// POST { items: [{ mint, price }] } (up to 300) -> { verdicts: { mint: { ok, why?, sell } } }
// GET ?mints=a,b,c for a few coins. See api/coinSafety.js for the checks.
export async function POST(req) {
  const body = await req.json().catch(() => null);
  const items = Array.isArray(body?.items) ? body.items.slice(0, 300) : [];
  try {
    return NextResponse.json({ verdicts: await checkCoins(items) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: "Safety checks are busy right now" }, { status: 503 });
  }
}

export async function GET(req) {
  const mints = String(new URL(req.url).searchParams.get("mints") || "").split(",").filter(Boolean).slice(0, 50);
  try {
    return NextResponse.json({ verdicts: await checkCoins(mints.map((mint) => ({ mint }))) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Safety checks are busy right now" }, { status: 503 });
  }
}
