import { NextResponse } from "next/server";
import { checkCoins } from "../coinSafety";
import { checkChainCoins } from "../chainSafety";
import { bodyJson } from "../reqBody";

export const dynamic = "force-dynamic";

// POST { items: [{ mint, price, chain? }] } (up to 300) -> { verdicts: { key: { ok, why?, sell } } }
// Solana coins (no chain, or "solana"): key = mint, see api/coinSafety.js. Coins on other chains:
// key = "chain:address", see api/chainSafety.js ({ unchecked } = a chain no contract check covers,
// { wait } = being checked).
// GET ?mints=a,b,c for a few Solana coins.
export async function POST(req) {
  const body = await bodyJson(req).catch(() => null);
  const items = Array.isArray(body?.items) ? body.items.slice(0, 300) : [];
  const sol = items.filter((x) => !x?.chain || x.chain === "solana");
  const other = items.filter((x) => x?.chain && x.chain !== "solana" && x.mint).map((x) => ({ chain: String(x.chain), addr: String(x.mint) }));
  try {
    const [a, b] = await Promise.all([sol.length ? checkCoins(sol) : {}, other.length ? checkChainCoins(other, 6000) : {}]);
    return NextResponse.json({ verdicts: { ...a, ...b } }, { headers: { "Cache-Control": "no-store" } });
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
