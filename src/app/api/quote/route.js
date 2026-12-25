import { NextResponse } from "next/server";
import { quotesFor } from "../priceBot";

export const dynamic = "force-dynamic";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// A coin page's verified figures (price, market cap, liquidity, volume, % changes) from the price
// robot: on-chain for a coin still on its bonding curve, else real trades / Jupiter / DexScreener's
// most-traded pool. ?mint=<address>
export async function GET(request) {
  const mint = String(new URL(request.url).searchParams.get("mint") || "").trim();
  if (!MINT_RE.test(mint)) return NextResponse.json({ error: "bad mint" }, { status: 400 });
  const q = (await quotesFor([mint], { page: true, waitMs: 3000 }))[mint] || null;
  const out = q && q.price > 0
    ? {
        price: q.price,
        mcap: q.mcap,
        liq: q.liq,
        vol: q.vol,
        pc: q.pc,
        // where the price was 24h / 1h ago (or a young coin's first trade) and how that was checked:
        // verified | history | single | conflict | wrong (no source matches the coin's real history)
        pcBase: q.pcBase,
        pcStatus: q.pcStatus,
        pcSrc: q.pcSrc,
        born: q.born,
        onCurve: q.onCurve,
        status: q.status,
        src: q.src,
        sources: q.sources,
        pool: q.pool,
        poolNot24h: q.poolNot24h,
        priceAt: q.priceAt || null, // when that price was real: for trades, the newest trade's own time
        at: q.at,
      }
    : null;
  return NextResponse.json({ quote: out, checkedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
