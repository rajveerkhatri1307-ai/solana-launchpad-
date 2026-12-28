import { NextResponse } from "next/server";
import { followTrade, tradeBotStatus, tradeDesk, tradeState } from "../tradeBot";
import { bodyJson } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";
const H = { headers: { "Cache-Control": "no-store" } };

// The trade robot (api/tradeBot.js).
//   GET ?mint=  the review screen's live check of one coin   ·   GET ?sig=  what became of a trade   ·   GET  its status
//   POST { sig }  a trade was just sent: follow it (only its signature is taken; the rest is read from the chain)
const seen = (globalThis.__prTradeWho ||= new Map());
function tooMany(req) {
  const ip = visitorIp(req);
  const now = Date.now();
  const l = (seen.get(ip) || []).filter((t) => now - t < 60000);
  if (l.length >= 20) return true;
  l.push(now);
  seen.set(ip, l);
  if (seen.size > 2000) seen.clear();
  return false;
}
export async function GET(req) {
  const p = new URL(req.url).searchParams;
  if (p.get("mint")) {
    const d = await tradeDesk(p.get("mint")).catch(() => null);
    return NextResponse.json(d || { error: "no answer" }, { status: d ? 200 : 400, ...H });
  }
  if (p.get("sig")) {
    const s = globalThis.__prTrade?.follow?.has(p.get("sig")) || !tooMany(req) ? tradeState(p.get("sig")) : null;
    return NextResponse.json(s || { error: "no answer" }, { status: s ? 200 : 400, ...H });
  }
  return NextResponse.json(tradeBotStatus(), H);
}
export async function POST(req) {
  if (tooMany(req)) return NextResponse.json({ error: "slow down" }, { status: 429, ...H });
  const b = await bodyJson(req, 16 * 1024).catch(() => null);
  const s = followTrade(String(b?.sig || ""));
  return NextResponse.json(s || { error: "bad signature" }, { status: s ? 200 : 400, ...H });
}
