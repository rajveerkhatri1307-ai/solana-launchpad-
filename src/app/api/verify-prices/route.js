import { NextResponse } from "next/server";
import { quotesFor } from "../priceBot";

export const dynamic = "force-dynamic";

// Checks the price, market cap, liquidity and % changes the coin table shows against the price robot's
// verified quotes (api/priceBot.js), built only from real sources:
//   - a pump.fun coin still on its bonding curve: the curve account on-chain (exact, read every 2.5 s)
//   - any other Solana coin: the newest real trades in its most-traded pool (pump.fun feed), Jupiter's
//     live price and DexScreener's most-traded pool (token-pairs); verified when two agree
//   - % changes: that pool's own figures, re-based to the verified price; Jupiter's 24h change confirms
// Nothing is estimated: a source with no answer is left out, and a coin no source can confirm is
// reported as such. The coins sent are the rows on the visitor's screen: the robot keeps them fresh.

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const gainsAgree = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(5, Math.abs(a) * 0.15);
const offPct = (shown, real) => (shown > 0 && real > 0 ? Number(((shown / real - 1) * 100).toFixed(2)) : null);

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const shown = new Map();
  for (const c of Array.isArray(body?.coins) ? body.coins : []) {
    if (c && MINT_RE.test(String(c.mint)) && !shown.has(c.mint)) shown.set(c.mint, c);
    if (shown.size >= 30) break;
  }
  const mints = [...shown.keys()];
  if (!mints.length) return NextResponse.json({ results: {} });

  const quotes = await quotesFor(mints, { waitMs: 4000 });
  const out = {};
  for (const mint of mints) {
    const q = quotes[mint];
    if (!q) continue;
    const vals = Object.values(q.sources || {}).filter((x) => x > 0);
    const h24 = q.poolNot24h ? null : q.pc?.h24 ?? null;
    const s = shown.get(mint);
    const shownPrice = num(s?.price);
    const shownH24 = num(s?.h24);
    out[mint] = {
      price: q.price,
      h24,
      h1: q.pc?.h1 ?? null,
      mcap: q.mcap > 0 ? q.mcap : null,
      liq: q.liq,
      vol: q.vol,
      onCurve: q.onCurve,
      pool: q.pool,
      dexPrice: q.dexPrice,
      // the lowest and highest price any source reports right now
      low: vals.length ? Math.min(...vals) : null,
      high: vals.length ? Math.max(...vals) : null,
      // exact (on-chain curve) | verified (two sources agree) | single | conflict | unverified
      status: q.status,
      src: q.src,
      h24Status: q.poolNot24h ? "pool-under-24h" : h24 != null && q.jupH24 != null ? (gainsAgree(h24, q.jupH24) ? "verified" : "conflict") : h24 != null ? "single" : "unknown",
      sources: q.sources,
      jupH24: q.jupH24,
      priceOffPct: offPct(shownPrice, q.price),
      h24OffPts: shownH24 != null && h24 != null ? Number((shownH24 - h24).toFixed(2)) : null,
      mcapOffPct: offPct(num(s?.mcap), q.mcap),
      liqOffPct: offPct(num(s?.liq), q.liq),
    };
  }
  return NextResponse.json({ checkedAt: Date.now(), results: out }, { headers: { "Cache-Control": "no-store" } });
}
