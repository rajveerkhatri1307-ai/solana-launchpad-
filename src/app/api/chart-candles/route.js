import { NextResponse } from "next/server";
import { TF_CONFIG, serveCandles, cleanNet } from "../chartData";
import { bigCoin } from "../bigCoins";
import { noteView, noteAnswer, checkOf } from "../chartBot";

export const dynamic = "force-dynamic";

// Real candles for a coin's chart. The work is in chartData.js (sources, cache); the chart robot
// (chartBot.js) keeps the charts people open ready in the same cache and checks them against the
// live price. `alt` carries the same real trades in a finer timeframe when this one has few
// candles (a young coin), `pool` is the pool the candles come from, `check` the robot's last check.
// `net` (a GeckoTerminal network) names another chain's coin: only its own pool's candles are used, never
// Binance's by ticker. `cg` (a CoinGecko id) names an exchange coin: Binance's candles, only when its price
// agrees with the coin's own.
export async function GET(request) {
  const t0 = Date.now();
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = TF_CONFIG[searchParams.get("tf")] ? searchParams.get("tf") : "1m";
  const born = Number(searchParams.get("born")) || 0; // when the coin was created (ms), if the page knows
  const net = cleanNet(searchParams.get("net"));
  const cg = String(searchParams.get("cg") || "").trim().toLowerCase();
  if (cg) {
    const c = /^[a-z0-9.-]{1,60}$/.test(cg) ? bigCoin(cg) : null;
    if (!c) return NextResponse.json({ candles: [], source: "none" });
    const r = await serveCandles({ mint: "", pair: "", symbol: c.baseToken.symbol, tf, cg, price: Number(c.priceUsd) || 0 });
    noteAnswer(Date.now() - t0, r.hit);
    return NextResponse.json({ candles: r.candles, source: r.source, ...(r.via ? { via: r.via } : {}), ...(r.stale ? { stale: true } : {}) });
  }
  if (!mint) return NextResponse.json({ candles: [], source: "none" });
  noteView(mint, pair, tf, born, net);
  const r = await serveCandles({ mint, pair, symbol, tf, born, net });
  noteAnswer(Date.now() - t0, r.hit);
  const check = mint ? checkOf(mint) : null;
  return NextResponse.json({
    candles: r.candles,
    source: r.source,
    ...(r.stale ? { stale: true } : {}),
    ...(r.alt?.candles?.length ? { alt: r.alt } : {}),
    ...(r.pool ? { pool: r.pool } : {}),
    ...(r.bad ? { bad: true } : {}), // GeckoTerminal's candles of this pool jump between two prices (feedTruth.js)
    ...(check ? { check: { at: check.at, ok: check.ok, diffPct: check.diffPct ?? null, ref: check.refSrc || "" } } : {}),
  });
}
