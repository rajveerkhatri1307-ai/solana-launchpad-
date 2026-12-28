import { gzipSync } from "zlib";
import { NextResponse } from "next/server";
import { chainCoinsList, chainCoinsStatus, scoutCoins, startChainCoins } from "../chainCoins";
import { chainSafetyStatus } from "../chainSafety";
import { bodyText } from "../reqBody";

export const dynamic = "force-dynamic";

// GET -> { coins, chains, ts }: the coins the all-chains robot (api/chainCoins.js) tracks that passed the
// safety checks: the top of each table tab (busiest, biggest gainers, newest, biggest 1h movers);
// ?chain=<DexScreener id> for one chain's list (2,000 at most). Sent compressed, rebuilt every 15 s.
// ?status=1 -> the robot's and the checker's state.
// POST { coins: [{ chain, addr, sym }] } -> { took, known }: addresses a visitor's browser saw in
// GeckoTerminal's lists of other chains (chainScout.js); the robot reads and checks each one itself.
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

export async function POST(req) {
  startChainCoins();
  let body = null;
  try {
    const text = await bodyText(req, 64 * 1024);
    if (text.length > 60000) return NextResponse.json({ error: "too big" }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  return NextResponse.json(scoutCoins(body?.coins), { headers: { "Cache-Control": "no-store" } });
}
