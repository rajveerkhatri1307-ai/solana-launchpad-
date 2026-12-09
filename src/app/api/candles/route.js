import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CACHE = new Map();

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || searchParams.get("address") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = String(searchParams.get("tf") || searchParams.get("interval") || "15m").trim();

  const key = `${mint}_${pair}_${symbol}_${tf}`;
  const cached = CACHE.get(key);
  if (cached && Date.now() - cached.ts < 15000) {
    return NextResponse.json({ candles: cached.data });
  }

  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
  const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";

  try {
    if (isSolana) {
      let poolAddr = pair && pair !== mint ? pair : "";
      if (!poolAddr) {
        const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
        if (dRes && dRes.ok) {
          const dj = await dRes.json();
          const best = (dj?.pairs || [])
            .filter((p) => p.chainId === "solana")
            .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
          if (best?.pairAddress) poolAddr = best.pairAddress;
        }
      }

      if (poolAddr) {
        const oRes = await fetch(
          `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/minute?aggregate=5&limit=60`,
          { headers: { Accept: "application/json" }, cache: "no-store" }
        ).catch(() => null);

        if (oRes && oRes.ok) {
          const oj = await oRes.json();
          const raw = oj?.data?.attributes?.ohlcv_list || [];
          const candles = raw
            .slice()
            .reverse()
            .map((r) => ({
              time: Number(r[0]),
              open: Number(r[1]),
              high: Number(r[2]),
              low: Number(r[3]),
              close: Number(r[4]),
              volume: Number(r[5] || 0),
            }))
            .filter((c) => c.close > 0);

          if (candles.length > 0) {
            CACHE.set(key, { data: candles, ts: Date.now() });
            return NextResponse.json({ candles });
          }
        }
      }

      return NextResponse.json({ candles: [] });
    }

    const bnSym = pair.endsWith("USDT") ? pair : `${symbol}USDT`;
    const validInt = ["1m", "5m", "15m", "1h", "4h", "1d"].includes(tf) ? tf : "15m";
    const res = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=${validInt}&limit=100`, {
      cache: "no-store",
    });

    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        const candles = rows
          .map((r) => ({
            time: Math.floor(Number(r[0]) / 1000),
            open: Number(r[1]),
            high: Number(r[2]),
            low: Number(r[3]),
            close: Number(r[4]),
            volume: Number(r[5] || 0),
          }))
          .filter((c) => c.close > 0);

        if (candles.length > 0) {
          CACHE.set(key, { data: candles, ts: Date.now() });
          return NextResponse.json({ candles });
        }
      }
    }

    return NextResponse.json({ candles: [] });
  } catch {
    return NextResponse.json({ candles: [] });
  }
}
