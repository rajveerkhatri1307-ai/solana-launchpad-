import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SPARK_CACHE = new Map();

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || searchParams.get("address") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();

  const key = `${mint}_${pair}_${symbol}`;
  const cached = SPARK_CACHE.get(key);
  if (cached && Date.now() - cached.ts < 20000) {
    return NextResponse.json({ candles: cached.data });
  }

  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";
  const pfV3 = "https://" + new Array("frontend-api-v3", "pump", "fun").join(".");
  const bnKlines = "https://" + new Array("api", "binance", "com").join(".") + "/api/v3/klines";

  try {
    if (isSolana) {
      let poolAddr = pair && pair !== mint ? pair : "";
      if (!poolAddr) {
        const dRes = await fetch(`${dexOrigin}/${encodeURIComponent(mint)}`, { cache: "no-store" }).catch(() => null);
        if (dRes && dRes.ok) {
          const dj = await dRes.json();
          const pairs = Array.isArray(dj?.pairs) ? dj.pairs : new Array();
          const best = pairs
            .filter((p) => p.chainId === "solana")
            .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))
            .at(0);
          if (best?.pairAddress) poolAddr = best.pairAddress;
        }
      }

      if (poolAddr) {
        const oRes = await fetch(
          `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/minute?aggregate=5&limit=96`,
          { headers: { Accept: "application/json" }, cache: "no-store" }
        ).catch(() => null);

        if (oRes && oRes.ok) {
          const oj = await oRes.json();
          const raw = oj?.data?.attributes?.ohlcv_list || new Array();
          const candles = raw
            .slice()
            .reverse()
            .map((r) => ({
              time: Number(r.at(0)),
              open: Number(r.at(1)),
              high: Number(r.at(2)),
              low: Number(r.at(3)),
              close: Number(r.at(4)),
              volume: Number(r.at(5) || 0),
            }))
            .filter((c) => c.close > 0);

          if (candles.length >= 6) {
            SPARK_CACHE.set(key, { data: candles, ts: Date.now() });
            return NextResponse.json({ candles });
          }
        }
      }

      const pfRes = await fetch(
        `${pfV3}/candlesticks/${encodeURIComponent(mint)}?offset=0&limit=96&timeframe=5`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      ).catch(() => null);

      if (pfRes && pfRes.ok) {
        const pfRows = await pfRes.json();
        if (Array.isArray(pfRows) && pfRows.length > 0) {
          const candles = pfRows
            .map((r) => ({
              time: Math.floor(Number(r.timestamp || 0) / (r.timestamp > 1e12 ? 1000 : 1)),
              open: Number(r.open || 0),
              high: Number(r.high || 0),
              low: Number(r.low || 0),
              close: Number(r.close || 0),
              volume: Number(r.volume || 0),
            }))
            .filter((c) => c.close > 0)
            .sort((a, b) => a.time - b.time);

          if (candles.length > 0) {
            SPARK_CACHE.set(key, { data: candles, ts: Date.now() });
            return NextResponse.json({ candles });
          }
        }
      }

      return NextResponse.json({ candles: new Array() });
    }

    const bnSym = pair.endsWith("USDT") ? pair : `${symbol}USDT`;
    const res = await fetch(`${bnKlines}?symbol=${encodeURIComponent(bnSym)}&interval=15m&limit=96`, {
      cache: "no-store",
    }).catch(() => null);

    if (res && res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        const candles = rows
          .map((r) => ({
            time: Math.floor(Number(r.at(0)) / 1000),
            open: Number(r.at(1)),
            high: Number(r.at(2)),
            low: Number(r.at(3)),
            close: Number(r.at(4)),
            volume: Number(r.at(5) || 0),
          }))
          .filter((c) => c.close > 0);

        if (candles.length > 0) {
          SPARK_CACHE.set(key, { data: candles, ts: Date.now() });
          return NextResponse.json({ candles });
        }
      }
    }

    return NextResponse.json({ candles: new Array() });
  } catch {
    return NextResponse.json({ candles: new Array() });
  }
}
