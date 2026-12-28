import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { cexList, cexMovers, cexExchanges, cexStatus, cexSearch, cexRow, cexNew, indiaPrices, cexWhy } from "../cexCoins";

// Every coin traded on the big exchanges (robot: cexCoins.js), in pieces of up to 250 rows so a phone never
// downloads thousands at once:
//   ?from=250&n=250            the next rows by market cap   (&ex=coindcx one exchange's coins, &sort=gain|loss|move|vol)
//   ?top=1                     the day's and hour's biggest moves outside the 250 biggest
//   ?id=kaspa                  one coin        ?q=kas   search
//   ?india=1                   rupee prices on Indian exchanges
//   ?new=1                     coins exchanges started trading lately, and the youngest coins
//   ?status=1                  the robot's own state
//   ?why=syrup,ftx-token       why each coin is or isn't listed
export const dynamic = "force-dynamic";

function pack(req, body) {
  const text = JSON.stringify(body);
  const headers = { "content-type": "application/json", "cache-control": "no-store", vary: "Accept-Encoding" };
  if (text.length > 2000 && /gzip/.test(req.headers.get("accept-encoding") || "")) return new Response(gzipSync(text, { level: 5 }), { headers: { ...headers, "content-encoding": "gzip" } });
  return new Response(text, { headers });
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if (q.get("status")) return NextResponse.json(cexStatus());
  if (q.get("why")) return NextResponse.json({ coins: q.get("why").split(",").slice(0, 60).map((id) => cexWhy(id.trim())) });
  if (q.get("india")) return pack(request, indiaPrices());
  if (q.get("new")) return pack(request, cexNew());
  if (q.get("id")) return NextResponse.json({ coin: cexRow(q.get("id").slice(0, 100)) });
  if (q.get("q")) return pack(request, { coins: cexSearch(q.get("q").slice(0, 60)) });
  if (q.get("top")) return pack(request, { coins: cexMovers() });
  const int = (k, d, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(q.get(k) ?? d)) || 0));
  return pack(request, { ...cexList({ from: int("from", 0, 0, 10000), n: int("n", 250, 1, 250), ex: String(q.get("ex") || "").slice(0, 20), sort: String(q.get("sort") || "mcap") }), exchanges: cexExchanges() });
}
