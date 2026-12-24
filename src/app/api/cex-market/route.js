import { NextResponse } from "next/server";
import { cexMarket, cexCandles, cexRow } from "../cexCoins";

// One exchange coin's market: ?id=kaspa → its order book and latest trades on its busiest exchange;
// &tf=1h → its real candles there (&end=<unix seconds> for older ones). All as the exchange gives them.
export const dynamic = "force-dynamic";
const TFS = new Set(["1m", "5m", "15m", "1h", "4h", "1d"]);

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const id = String(q.get("id") || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,100}$/.test(id) || !cexRow(id)) return NextResponse.json({ error: "unknown coin" }, { status: 404 });
  const tf = q.get("tf");
  if (tf) {
    if (!TFS.has(tf)) return NextResponse.json({ error: "bad timeframe" }, { status: 400 });
    const end = Math.max(0, Math.floor(Number(q.get("end")) || 0));
    const got = await cexCandles(id, tf, end);
    return NextResponse.json(got || { candles: [] }, { headers: { "cache-control": "no-store" } });
  }
  const m = await cexMarket(id);
  return NextResponse.json(m || { book: null, trades: null }, { headers: { "cache-control": "no-store" } });
}
