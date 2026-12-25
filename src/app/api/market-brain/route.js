// The market brain robot's answers (api/marketBrain.js), kept ready on the server.
// ?board=1 every coin's row · ?id=bitcoin one coin's outlook and its past · ?corr=bitcoin,ethereum&days=90
// ?closes=bitcoin,solana&days=365 daily closes · ?days1=bitcoin&days=365 one coin's daily highs, lows, closes, volume
// ?record=1 how the method did on past dates · ?status=1
import { NextResponse } from "next/server";
import { gzipSync } from "node:zlib";
import { brainBoard, brainCoin, brainCorrelation, brainCloses, brainCandles, brainRecord, brainStatus } from "../marketBrain";

export const dynamic = "force-dynamic";
const OPT = { headers: { "Cache-Control": "no-store" } };
const ids = (v) => String(v || "").split(",").map((x) => x.trim()).filter((x) => /^[a-z0-9_.-]{1,40}$/i.test(x)).slice(0, 14);
let kept = null; // the packed board, made once per refresh

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  if (p.get("status")) return NextResponse.json(brainStatus(), OPT);
  if (p.get("record")) return NextResponse.json(brainRecord(), OPT);
  if (p.get("id")) {
    const c = brainCoin(ids(p.get("id"))[0]);
    return c ? NextResponse.json(c, OPT) : NextResponse.json({ error: "No long price history for this coin yet." }, { status: 404, ...OPT });
  }
  const days = Math.min(1500, Math.max(7, Number(p.get("days")) || 90));
  const packed = (o) => new Response(gzipSync(JSON.stringify(o)), { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
  if (p.get("corr")) return NextResponse.json(brainCorrelation(ids(p.get("corr")), days), OPT);
  if (p.get("closes")) {
    const n = Math.min(5000, Math.max(7, Number(p.get("days")) || 90));
    return packed({ closes: Object.fromEntries(ids(p.get("closes")).map((id) => [id, brainCloses(id, n)])) });
  }
  if (p.get("days1")) return packed({ days: brainCandles(ids(p.get("days1"))[0], Math.min(5000, Math.max(30, Number(p.get("days")) || 365))) });
  const b = brainBoard();
  if (!kept || kept.at !== b.at || kept.n !== b.rows.length) kept = { at: b.at, n: b.rows.length, buf: gzipSync(JSON.stringify(b)) };
  return new Response(kept.buf, { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
}
