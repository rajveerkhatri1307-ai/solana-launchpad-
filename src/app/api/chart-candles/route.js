import { NextResponse } from "next/server";
import { TF_CONFIG, serveCandles } from "../chartData";
import { noteView, noteAnswer, checkOf } from "../chartBot";

export const dynamic = "force-dynamic";

// Real candles for a coin's chart. The work is in chartData.js (sources, cache); the chart robot
// (chartBot.js) keeps the charts people open ready in the same cache and checks them against the
// live price. `alt` carries the same real trades in a finer timeframe when this one has few
// candles (a young coin), `pool` is the pool the candles come from, `check` the robot's last check.
export async function GET(request) {
  const t0 = Date.now();
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = TF_CONFIG[searchParams.get("tf")] ? searchParams.get("tf") : "1m";
  const born = Number(searchParams.get("born")) || 0; // when the coin was created (ms), if the page knows
  if (!mint && !symbol) return NextResponse.json({ candles: [], source: "none" });
  noteView(mint, pair, tf, born);
  const r = await serveCandles({ mint, pair, symbol, tf, born });
  noteAnswer(Date.now() - t0, r.hit);
  const check = mint ? checkOf(mint) : null;
  return NextResponse.json({
    candles: r.candles,
    source: r.source,
    ...(r.stale ? { stale: true } : {}),
    ...(r.alt?.candles?.length ? { alt: r.alt } : {}),
    ...(r.pool ? { pool: r.pool } : {}),
    ...(check ? { check: { at: check.at, ok: check.ok, diffPct: check.diffPct ?? null, ref: check.refSrc || "" } } : {}),
  });
}
