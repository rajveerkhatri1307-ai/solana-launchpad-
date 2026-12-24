// CoinGecko's top 250 coins by market cap, shared by /api/big-coins, the chart robot and
// /api/chart-candles (?cg=). Kept in memory for 60 s and served at once (refreshed in the background).
import { warmCoinAges } from "./coinAges";
import { noteLogos } from "./logoBot";
import { cexTop, cexRow } from "./cexCoins";

const S = (globalThis.__prBigCoins ||= { coins: [], ts: 0, byId: new Map(), refreshing: null });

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
  S.coins = coins;
  S.ts = Date.now();
  S.byId = new Map(coins.map((c) => [c.cgId, c]));
  noteLogos(coins, 250);
  // look up every big coin's launch date in the background (the table's Age column)
  warmCoinAges(coins.map((c) => ({ id: c.cgId, symbol: c.baseToken.symbol, name: c.baseToken.name })));
}

// The list as it is now; asks CoinGecko again in the background when it is over a minute old.
// `wait`: with nothing in memory yet, wait for the first answer.
export async function bigCoins(wait = false) {
  // the exchange coins robot keeps this same list, with live exchange prices: its copy while it is fresh
  const top = cexTop();
  if (top.coins.length >= 100 && Date.now() - top.ts < 15 * 60000) return top;
  if (Date.now() - S.ts > 60000 && !S.refreshing) S.refreshing = refresh().catch(() => {}).finally(() => (S.refreshing = null));
  if (wait && S.coins.length === 0 && S.refreshing) await S.refreshing;
  return { coins: S.coins, ts: S.ts };
}

export const bigCoin = (id) => cexRow(id) || S.byId.get(String(id || "").toLowerCase()) || null;
