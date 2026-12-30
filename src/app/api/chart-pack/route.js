import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { packed, cleanNet } from "../chartData";
import { gtNetworkOf } from "../../chains";
import { noteTop, notePack } from "../chartBot";
import { bodyJson } from "../reqBody";
import { openTf } from "../../chartOpen";

// Charts sent ahead of the click: the rows on a visitor's screen are listed here right after the table
// loads, and the charts this server already holds for them (real candles, at most 8 minutes old, kept
// ready by the chart robot) go back in one small answer. Opening one of those coins draws its chart at
// once; the coin page still loads the newest candles as always. Nothing is fetched here, so this costs
// the data sources nothing and answers in milliseconds.
export const dynamic = "force-dynamic";

const MAX = 24;

export async function POST(request) {
  let body = null;
  try {
    body = await bodyJson(request);
  } catch {}
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, MAX);
  const packs = {};
  for (const it of items) {
    const mint = String(it?.addr || "").trim().slice(0, 100);
    const pair = String(it?.pair || "").trim().slice(0, 100);
    const cg = String(it?.cg || "").trim().toLowerCase();
    if (cg) {
      const p = /^[a-z0-9.-]{1,60}$/.test(cg) ? packed({ mint: "", cg, tf: "15m" }) : null;
      if (p) packs[cg] = p;
      continue;
    }
    if (!mint) continue;
    const chain = String(it?.chain || "");
    const net = chain && chain !== "solana" ? cleanNet(gtNetworkOf(chain)) : "";
    if (chain && chain !== "solana" && !net) continue;
    const p = packed({ mint, pair, net, tf: openTf(it?.born) });
    if (p) packs[mint] = { ...p, pair };
  }
  // rows not ready yet: the chart robot prepares them next (Solana rows in table order, others with room)
  noteTop(items.filter((it) => !it?.cg && !packs[String(it?.addr || "")]).map((it) => ({ addr: it.addr, row: it.pair || "", pair: it.pair || "", chain: it.chain || "", born: it.born, vis: 1 })));
  notePack(items.length, Object.keys(packs).length);
  const text = JSON.stringify({ packs });
  if (text.length > 2000 && /gzip/.test(request.headers.get("accept-encoding") || "")) {
    return new Response(gzipSync(text), { headers: { "content-type": "application/json", "content-encoding": "gzip", "cache-control": "no-store" } });
  }
  return new NextResponse(text, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
