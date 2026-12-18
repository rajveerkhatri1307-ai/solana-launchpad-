import { NextResponse } from "next/server";
import { warmCoinAges } from "../coinAges";

// CoinGecko's top 250 coins by market cap, for browsers where CoinGecko refuses direct
// requests. Kept in memory for 60s and served at once (refreshed in the background), so it
// answers in well under a second, unlike /api/coins (1.4 MB with every Solana pool).
export const dynamic = "force-dynamic";

let CACHE = { coins: [], ts: 0 };
let refreshing = null;

async function refresh() {
  const url =
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!r.ok) return;
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length === 0) return;
  const coins = rows
    .filter((c) => c?.id && Number(c.current_price) > 0)
    .map((c) => {
      const sym = String(c.symbol || "").toUpperCase();
      const spark = Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-25) : null;
      const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(Number(v).toFixed(2)));
      return {
        cgId: c.id,
        pairAddress: `${sym}USDT`,
        baseToken: { address: c.id, name: String(c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
        info: { imageUrl: c.image || "" },
        priceUsd: Number(c.current_price),
        sparkline: spark,
        priceChange: { m5: null, h1: num(c.price_change_percentage_1h_in_currency), h6: null, h24: num(c.price_change_percentage_24h_in_currency) },
        volume: { h24: Number(c.total_volume || 0) },
        liquidity: { usd: null },
        marketCap: Number(c.market_cap || 0),
        cex: { supply: Number.isFinite(Number(c.circulating_supply)) && c.circulating_supply != null ? Number(c.circulating_supply) : null, athPct: Number.isFinite(Number(c.ath_change_percentage)) && c.ath_change_percentage != null ? Number(c.ath_change_percentage) : null },
      };
    });
  CACHE = { coins, ts: Date.now() };
  // look up every big coin's launch date in the background (the table's Age column)
  warmCoinAges(coins.map((c) => ({ id: c.cgId, symbol: c.baseToken.symbol, name: c.baseToken.name })));
}

export async function GET() {
  const stale = Date.now() - CACHE.ts > 60000;
  if (stale && !refreshing) refreshing = refresh().catch(() => {}).finally(() => (refreshing = null));
  if (CACHE.coins.length === 0 && refreshing) await refreshing;
  return NextResponse.json({ coins: CACHE.coins, ts: CACHE.ts });
}
