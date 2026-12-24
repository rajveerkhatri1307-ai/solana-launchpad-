import { gzipSync } from "zlib";
import { NextResponse } from "next/server";
import { chainCoinsList, chainCoinsStatus, startChainCoins } from "../chainCoins";
import { chainSafetyStatus } from "../chainSafety";

export const dynamic = "force-dynamic";

// GET -> { coins, chains, ts }: every actively traded coin the all-chains robot (api/chainCoins.js)
// tracks that passed the safety checks, busiest first (4,000 at most; ?chain=<DexScreener id> for one
// chain's list). Sent compressed, rebuilt every 15 s. ?status=1 -> the robot's and the checker's state.
const CACHE = new Map(); // chain -> { ts, gz }

export async function GET(req) {
  startChainCoins();
  const sp = new URL(req.url).searchParams;
  if (sp.get("status")) {
    return NextResponse.json({ robot: chainCoinsStatus(), safety: chainSafetyStatus() }, { headers: { "Cache-Control": "no-store" } });
  }
  const chain = String(sp.get("chain") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 30);
  let c = CACHE.get(chain);
  if (!c || Date.now() - c.ts > 15000) {
    c = { ts: Date.now(), gz: gzipSync(JSON.stringify(chainCoinsList(chain))) };
    CACHE.set(chain, c);
    if (CACHE.size > 80) CACHE.delete(CACHE.keys().next().value);
  }
  return new Response(c.gz, {
    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" },
  });
}
