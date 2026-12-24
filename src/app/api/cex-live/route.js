import { NextResponse } from "next/server";
import { cexLive } from "../cexCoins";

// Live prices of exchange coins on someone's screen (?ids=kaspa,monero…, up to 60), from the exchange each one
// trades on most. Coins on Binance are followed straight from the browser (useLiveExchangeStream.js); &bn=1 asks for
// them too, from a browser whose network blocks that stream.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const ids = String(q.get("ids") || "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter((x) => /^[a-z0-9._-]{1,100}$/.test(x))
    .slice(0, 60);
  if (!ids.length) return NextResponse.json({ prices: {} });
  return NextResponse.json({ prices: await cexLive([...new Set(ids)], { binance: q.get("bn") === "1" }) }, { headers: { "cache-control": "no-store" } });
}
