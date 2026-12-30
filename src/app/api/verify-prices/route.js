import { NextResponse } from "next/server";
import { failedOf } from "../coinSafety";
import { quotesFor, shownChangeMatches } from "../priceBot";
import { chainQuotes } from "../chainCheck";
import { bodyJson } from "../reqBody";

export const dynamic = "force-dynamic";

// Checks the price, market cap, liquidity and % changes the coin table shows against the price robot's
// verified quotes (api/priceBot.js), built only from real sources:
//   - a pump.fun coin still on its bonding curve: the curve account on-chain (exact, read every 2.5 s)
//   - any other Solana coin: the newest real trades in its most-traded pool (pump.fun feed), Jupiter's
//     live price and DexScreener's most-traded pool (token-pairs); verified when two agree
//   - % changes: each with the reference price it is measured from (where the price was 24h / 1h ago):
//     DexScreener's main pool and Jupiter, checked against the coin's real price history when they
//     disagree (GeckoTerminal candles / pump.fun trades: the price 24h ago, or a young coin's first trade)
// Nothing is estimated: a source with no answer is left out, and a coin no source can confirm is
// reported as such. The coins sent are the rows on the visitor's screen: the robot keeps them fresh.

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const offPct = (shown, real) => (shown > 0 && real > 0 ? Number(((shown / real - 1) * 100).toFixed(2)) : null);

export async function POST(request) {
  let body;
  try {
    body = await bodyJson(request, 512 * 1024);
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const shown = new Map();
  for (const c of Array.isArray(body?.coins) ? body.coins : []) {
    if (c && MINT_RE.test(String(c.mint)) && !shown.has(c.mint)) shown.set(c.mint, c);
    if (shown.size >= 30) break;
  }
  const mints = [...shown.keys()];
  // coins of other chains: { chain, addr, price, h24, mcap, liq } (api/chainCheck.js)
  const others = (Array.isArray(body?.chains) ? body.chains : [])
    .filter((c) => c && typeof c.chain === "string" && /^[a-z0-9-]{2,24}$/.test(c.chain) && c.chain !== "solana" && /^[A-Za-z0-9:_.-]{20,140}$/.test(String(c.addr || "")))
    .slice(0, 40);
  if (!mints.length && !others.length) return NextResponse.json({ results: {} });

  const [quotes, cq] = await Promise.all([mints.length ? quotesFor(mints, { waitMs: 4000 }) : {}, others.length ? chainQuotes(others).catch(() => ({})) : {}]);
  const chainResults = {};
  for (const c of others) {
    const q = cq[`${c.chain}:${c.addr}`];
    if (!q) continue;
    chainResults[`${c.chain}:${c.addr}`] = {
      ...q,
      priceOffPct: offPct(num(c.price), q.price),
      mcapOffPct: offPct(num(c.mcap), q.mcap),
      liqOffPct: offPct(num(c.liq), q.liq),
    };
  }
  const out = {};
  for (const mint of mints) {
    const q = quotes[mint];
    if (!q) continue;
    const vals = Object.values(q.sources || {}).filter((x) => x > 0);
    const s = shown.get(mint);
    const shownPrice = num(s?.price);
    const shownH24 = num(s?.h24);
    let b24 = q.pcBase?.h24 ?? null;
    let h24Status = q.pcStatus?.h24 || "none";
    let h24Src = q.pcSrc?.h24 || null;
    // DexScreener and Jupiter both miss the coin's real history (or disagree and one stands in), but the figure
    // on the visitor's screen (another list's own, e.g. pump.fun's) matches it: that one stays, a source's own
    // figure (it needs the real history: a figure no history confirms never wins this way)
    if (h24Status === "wrong" || h24Status === "history" || q.pcDisputed || /differs/.test(String(h24Src || ""))) {
      const b = shownChangeMatches(mint, shownPrice, shownH24);
      if (b > 0) [b24, h24Status, h24Src] = [b, "verified", "list+history"];
    }
    const h24 = b24 > 0 && q.price > 0 ? Number(((q.price / b24 - 1) * 100).toFixed(2)) : h24Status === "wrong" ? null : q.pc?.h24 ?? null;
    out[mint] = {
      price: q.price,
      h24,
      h1: q.pc?.h1 ?? null,
      // where the price was 24h / 1h ago (or at a young coin's first trade): the live % follows these
      b24,
      b1: q.pcBase?.h1 ?? null,
      // verified | history | single | conflict | wrong (no source matches the real history) | none
      h24Status,
      // the sources disagree and the real history hasn't settled it yet: one source's figure stands in
      h24Disputed: Boolean(q.pcDisputed) && h24Status === "single",
      h1Status: q.pcStatus?.h1 || "none",
      h24Src,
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
      // how old the price's own source data is (ms)
      ageMs: q.priceAt > 0 ? Date.now() - q.priceAt : null,
      src: q.src,
      sources: q.sources,
      jupH24: q.jupH24,
      priceOffPct: offPct(shownPrice, q.price),
      h24OffPts: shownH24 != null && h24 != null ? Number((shownH24 - h24).toFixed(2)) : null,
      mcapOffPct: offPct(num(s?.mcap), q.mcap),
      liqOffPct: offPct(num(s?.liq), q.liq),
    };
  }
  // coins of this batch the safety robot or the sell guard failed: the browser hides them at once
  const bad = failedOf(mints);
  return NextResponse.json({ checkedAt: Date.now(), results: out, chainResults, ...(Object.keys(bad).length ? { bad } : {}) }, { headers: { "Cache-Control": "no-store" } });
}
