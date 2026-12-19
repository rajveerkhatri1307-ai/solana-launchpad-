import { NextResponse } from "next/server";
import { pickTradingPool } from "../../pickPool";
import { buildCandlesFromRealTrades } from "../../tradeCandles";
import { binanceJson } from "../../binance";

export const dynamic = "force-dynamic";

const CANDLE_CACHE = new Map();
const TF_CONFIG = {
  "15s": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 15 },
  "30s": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 30 },
  "1m": { gtType: "minute", gtAgg: 1, bnInt: "1m", pfTf: 1, sec: 60 },
  "5m": { gtType: "minute", gtAgg: 5, bnInt: "5m", pfTf: 5, sec: 300 },
  "15m": { gtType: "minute", gtAgg: 15, bnInt: "15m", pfTf: 15, sec: 900 },
  "1h": { gtType: "hour", gtAgg: 1, bnInt: "1h", pfTf: 60, sec: 3600 },
  "4h": { gtType: "hour", gtAgg: 4, bnInt: "4h", pfTf: 240, sec: 14400 },
  "1d": { gtType: "day", gtAgg: 1, bnInt: "1d", pfTf: 1440, sec: 86400 },
};


function sanitizeCandles(rawCandles) {
  const dedup = new Map();
  for (const c of rawCandles || new Array()) {
    const t = Math.floor(Number(c?.time || 0));
    const o = Number(c?.open || 0);
    const h = Number(c?.high || 0);
    const l = Number(c?.low || 0);
    const cl = Number(c?.close || 0);
    const v = Math.max(0, Number(c?.volume || 0));

    if (
      t > 0 &&
      o > 0 &&
      h > 0 &&
      l > 0 &&
      cl > 0 &&
      Number.isFinite(o) &&
      Number.isFinite(h) &&
      Number.isFinite(l) &&
      Number.isFinite(cl)
    ) {
      dedup.set(t, {
        time: t,
        open: o,
        high: Math.max(o, h, l, cl),
        low: Math.min(o, h, l, cl),
        close: cl,
        volume: v,
      });
    }
  }
  return Array.from(dedup.values()).sort((a, b) => a.time - b.time);
}

// Answers at once from the last real candles it fetched (up to 20 minutes old) and refreshes them in
// the background; a fresh answer is reused for 20s. GeckoTerminal often refuses Hostinger's shared
// address, and pump.fun's trade pages take seconds each, so waiting on every request made charts slow.
const FRESH_MS = 20000;
const STALE_MS = 20 * 60 * 1000;
const INFLIGHT = new Map();
const RANK = { spot_ohlcv: 3, geckoterminal: 3, pumpfun_trades: 1, none: 0 };

function refresh(key, args) {
  if (INFLIGHT.has(key)) return INFLIGHT.get(key);
  const p = compute(args)
    .then((r) => {
      const old = CANDLE_CACHE.get(key);
      const keepOld =
        old && old.data.length && (!r.candles.length || ((RANK[old.source] || 0) > (RANK[r.source] || 0) && Date.now() - old.ts < STALE_MS));
      if (keepOld) {
        old.ts = Date.now() - FRESH_MS / 2; // try the better source again soon
        return { candles: old.data, source: old.source };
      }
      if (r.candles.length) {
        CANDLE_CACHE.set(key, { data: r.candles, source: r.source, ts: Date.now() });
        if (CANDLE_CACHE.size > 400) CANDLE_CACHE.delete(CANDLE_CACHE.keys().next().value);
      }
      return r;
    })
    .catch(() => ({ candles: new Array(), source: "none" }))
    .finally(() => INFLIGHT.delete(key));
  INFLIGHT.set(key, p);
  return p;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mint = String(searchParams.get("mint") || "").trim();
  const pair = String(searchParams.get("pair") || "").trim();
  const symbol = String(searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = TF_CONFIG[searchParams.get("tf")] ? searchParams.get("tf") : "1m";
  const cacheKey = `${mint || symbol}_${pair}_${tf}`;
  const args = { mint, pair, symbol, tf };
  const cached = CANDLE_CACHE.get(cacheKey);
  const age = cached ? Date.now() - cached.ts : Infinity;
  if (cached && age < FRESH_MS) return NextResponse.json({ candles: cached.data, source: cached.source });
  if (cached && age < STALE_MS) {
    refresh(cacheKey, args);
    return NextResponse.json({ candles: cached.data, source: cached.source, stale: true });
  }
  return NextResponse.json(await refresh(cacheKey, args));
}

async function compute({ mint, pair, symbol, tf }) {
  const cfg = TF_CONFIG[tf];
  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint);
  const gtOrigin = "https://" + new Array("api", "geckoterminal", "com").join(".") + "/api/v2/networks/solana";
  const dexOrigin = "https://" + new Array("api", "dexscreener", "com").join(".") + "/latest/dex/tokens";
  const pfV3 = "https://" + new Array("frontend-api-v3", "pump", "fun").join(".");

  if (!isSolana) {
    const bnSym = pair.endsWith("USDT") ? pair : `${symbol}USDT`;
    try {
      {
        const rows = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(bnSym)}&interval=${cfg.bnInt}&limit=500`);
        if (Array.isArray(rows) && rows.length > 0) {
          const candles = sanitizeCandles(
            rows.map((r) => ({
              time: Math.floor(Number(r.at(0)) / 1000),
              open: Number(r.at(1)),
              high: Number(r.at(2)),
              low: Number(r.at(3)),
              close: Number(r.at(4)),
              volume: Number(r.at(7) || 0),
            }))
          );
          if (candles.length > 0) {
            return { candles, source: "spot_ohlcv" };
          }
        }
      }
    } catch {}
    return { candles: new Array(), source: "none" };
  }

  let poolAddr = pair && pair !== mint ? pair : "";
  if (!poolAddr) {
    try {
      const dRes = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${encodeURIComponent(mint)}`, { cache: "no-store" });
      if (dRes.ok) {
        const bestPair = pickTradingPool(await dRes.json(), mint);
        if (bestPair?.pairAddress) poolAddr = bestPair.pairAddress;
      }
    } catch {}
  }

  // GeckoTerminal has no candles under 1 minute: 15s/30s come only from real trades
  if (poolAddr && poolAddr !== mint && cfg.sec >= 60) {
    try {
      const oRes = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${cfg.gtType}?aggregate=${cfg.gtAgg}&limit=1000&token=${encodeURIComponent(mint)}`,
        { headers: { Accept: "application/json" }, cache: "no-store" }
      );
      if (oRes.ok) {
        const oJson = await oRes.json();
        const rawList = oJson?.data?.attributes?.ohlcv_list || new Array();
        if (rawList.length >= 2) {
          const candles = sanitizeCandles(
            rawList.map((r) => ({
              time: Number(r.at(0)),
              open: Number(r.at(1)),
              high: Number(r.at(2)),
              low: Number(r.at(3)),
              close: Number(r.at(4)),
              volume: Number(r.at(5) || 0),
            }))
          );
          if (candles.length >= 2) {
            return { candles, source: "geckoterminal" };
          }
        }
      }
    } catch {}
  }

  // Last resort: candles built only from pump.fun's real swaps (its own USD price per trade).
  // pump.fun's old candle endpoint is gone (404); nothing here is estimated or filled in.
  try {
    const trades = new Array();
    let cursor = "";
    for (let page = 0; page < 5; page++) {
      const url = `${pfV3}/trades/solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/${encodeURIComponent(mint)}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
      const r = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!r) break;
      if (!r.ok) break;
      const j = await r.json();
      const rows = Array.isArray(j?.trades) ? j.trades : new Array();
      for (const t of rows) {
        const price = Number(t?.priceUsd);
        const time = Math.floor(Number(t?.blockTimeMs || 0) / 1000);
        if (price > 0 && time > 0) trades.push({ time, price, usd: Number(t?.valueUsd || 0) });
      }
      cursor = j?.cursor || j?.nextCursor || "";
      if (!cursor || rows.length < 100) break;
    }
    const candles = sanitizeCandles(buildCandlesFromRealTrades(trades, cfg.sec));
    if (candles.length > 0) {
      return { candles, source: "pumpfun_trades" };
    }
  } catch {}

  return { candles: new Array(), source: "none" };
}
