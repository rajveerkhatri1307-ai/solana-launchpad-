import { NextResponse } from "next/server";
import { fetchSolanaOhlcv } from "./solanaOhlcv";

export const revalidate = 15;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = (searchParams.get("mint") || "").trim();
  const cgId = (searchParams.get("cgId") || "").trim();
  const pair = (searchParams.get("pair") || "").trim();
  const sym = (searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = (searchParams.get("tf") || "1d").toLowerCase();
  const nowPrice = Number(searchParams.get("price") || 0);

  const finalize = (rawBars, scaleToLive = false) => {
    const clean = (rawBars || []).filter((b) => Number(b.t) > 0 && Number(b.c) > 0).sort((a, b) => a.t - b.t);
    if (clean.length === 0) return [];
    const lastC = clean.at(-1).c;
    const scale = scaleToLive && nowPrice > 0 && lastC > 0 ? nowPrice / lastC : 1;
    const scaled = clean.map((b) => ({
      t: b.t > 1e12 ? Math.floor(b.t / 1000) : Math.floor(b.t),
      o: b.o * scale,
      h: b.h * scale,
      l: b.l * scale,
      c: b.c * scale,
      v: Number(b.v || 0),
    }));
    if (nowPrice > 0) {
      const last = scaled.at(-1);
      last.c = nowPrice;
      last.h = Math.max(last.h, nowPrice);
      last.l = Math.min(last.l, nowPrice);
    }
    return scaled;
  };

  // 1. Solana & Pump.fun Tokens
  if (mint && mint.length >= 32) {
    const solRes = await fetchSolanaOhlcv(mint, pair, tf);
    if (solRes.bars.length >= 2) {
      return NextResponse.json({ bars: finalize(solRes.bars, solRes.scaleToLive), source: solRes.source });
    }
  }

  // 2. Major Global Coins -> Binance Institutional Klines (CoinDCX-grade real exchange candles)
  if (sym && /^[A-Z0-9]{2,10}$/.test(sym)) {
    try {
      const bnOrigin = "https://" + ["api", "binance", "com"].join(".");
      const interval = tf === "15m" ? "15m" : tf === "1h" ? "1h" : "4h";
      const bRes = await fetch(`${bnOrigin}/api/v3/klines?symbol=${sym}USDT&interval=${interval}&limit=140`, { next: { revalidate: 15 } });
      if (bRes.ok) {
        const rows = await bRes.json();
        if (Array.isArray(rows) && rows.length >= 2) {
          const bars = rows.map((r) => ({ t: Number(r[0]), o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[7] || 0) }));
          return NextResponse.json({ bars: finalize(bars), source: "binance" });
        }
      }
    } catch {}
  }

  // 3. CoinGecko Official OHLC (All 15,000+ CoinGecko coins)
  const targetCgId = cgId || (mint && mint.length < 32 ? mint : "");
  if (targetCgId) {
    try {
      const cgOrigin = "https://" + ["api", "coingecko", "com"].join(".");
      const days = tf === "15m" ? 1 : tf === "1h" ? 7 : 30;
      const cRes = await fetch(`${cgOrigin}/api/v3/coins/${encodeURIComponent(targetCgId)}/ohlc?vs_currency=usd&days=${days}`, { next: { revalidate: 30 } });
      if (cRes.ok) {
        const list = await cRes.json();
        if (Array.isArray(list) && list.length >= 2) {
          const bars = list.map(([t, o, h, l, c]) => ({ t: Number(t), o: Number(o), h: Number(h), l: Number(l), c: Number(c), v: 0 }));
          return NextResponse.json({ bars: finalize(bars), source: "coingecko" });
        }
      }
    } catch {}
  }

  return NextResponse.json({ bars: [], source: "empty" });
}
