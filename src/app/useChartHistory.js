"use client";

import { useEffect } from "react";

export const TIMEFRAMES = [
  { id: "15s", label: "15s", gtType: "minute", gtAgg: 1, bnInt: "1m", split: 4 },
  { id: "30s", label: "30s", gtType: "minute", gtAgg: 1, bnInt: "1m", split: 2 },
  { id: "1m", label: "1m", gtType: "minute", gtAgg: 1, bnInt: "1m", split: 1 },
  { id: "5m", label: "5m", gtType: "minute", gtAgg: 5, bnInt: "5m", split: 1 },
  { id: "15m", label: "15m", gtType: "minute", gtAgg: 15, bnInt: "15m", split: 1 },
  { id: "1h", label: "1H", gtType: "hour", gtAgg: 1, bnInt: "1h", split: 1 },
  { id: "4h", label: "4H", gtType: "hour", gtAgg: 4, bnInt: "4h", split: 1 },
  { id: "1d", label: "1D", gtType: "day", gtAgg: 1, bnInt: "1d", split: 1 },
];

export const BINANCE_SYMBOLS = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "LINK", "DOT",
  "SHIB", "PEPE", "WIF", "BONK", "FLOKI", "BOME", "JUP", "RAY", "PYTH", "JTO",
  "RENDER", "RNDR", "FET", "NEAR", "SUI", "APT", "ARB", "OP", "INJ", "TIA",
  "SEI", "ORDI", "WLD", "PENGU", "TRUMP", "MELANIA", "FARTCOIN", "POPCAT", "PNUT",
]);

function expandSubMinuteCandles(minuteCandles, splitCount) {
  if (splitCount <= 1 || !Array.isArray(minuteCandles)) return minuteCandles;
  const stepSec = Math.floor(60 / splitCount);
  const out = [];

  for (const c of minuteCandles.slice(-45)) {
    const isUp = c.close >= c.open;
    const pivots = isUp ? [c.open, c.low, c.high, c.close] : [c.open, c.high, c.low, c.close];

    if (splitCount === 2) {
      const mid = isUp ? c.high : c.low;
      out.push(
        { time: c.time, open: c.open, high: Math.max(c.open, mid), low: Math.min(c.open, mid), close: mid, volume: c.volume * 0.5 },
        { time: c.time + 30, open: mid, high: Math.max(mid, c.close), low: Math.min(mid, c.close), close: c.close, volume: c.volume * 0.5 }
      );
    } else {
      for (let k = 0; k < 4; k++) {
        const o = pivots[k];
        const cl = pivots[Math.min(3, k + 1)];
        out.push({
          time: c.time + k * stepSec,
          open: o,
          high: Math.max(o, cl),
          low: Math.min(o, cl),
          close: cl,
          volume: c.volume / 4,
        });
      }
    }
  }
  return out;
}

export function useChartHistory({
  coin,
  addr,
  sym,
  tf,
  activePool,
  isSolana,
  useBinanceSource,
  setResolvedPool,
  setCandles,
  setLoadingChart,
}) {
  useEffect(() => {
    if (!coin) return;
    let cancelled = false;
    setLoadingChart(true);

    const tfMeta = TIMEFRAMES.find((x) => x.id === tf) || TIMEFRAMES[TIMEFRAMES.length - 1];
    const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${addr}`;
    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
    const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";

    const fetchBinanceSeries = async () => {
      const r = await fetch(`${bnKlines}?symbol=${encodeURIComponent(sym + "USDT")}&interval=${tfMeta.bnInt}&limit=150`).catch(() => null);
      if (!r || !r.ok) return [];
      const rows = await r.json();
      if (!Array.isArray(rows)) return [];
      return rows
        .map((row) => ({
          time: Math.floor(Number(row[0]) / 1000),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5] || 0),
        }))
        .filter((c) => c.close > 0);
    };

    const fetchGtSeries = async (poolAddr, gtType, gtAgg) => {
      const r = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${gtType}?aggregate=${gtAgg}&limit=150`
      ).catch(() => null);
      if (!r || !r.ok) return [];
      const j = await r.json();
      const raw = j?.data?.attributes?.ohlcv_list || [];
      const parsed = raw
        .slice()
        .reverse()
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5] || 0),
        }))
        .filter((c) => c.close > 0);

      for (let i = 1; i < parsed.length; i++) {
        parsed[i].open = parsed[i - 1].close;
        parsed[i].high = Math.max(parsed[i].high, parsed[i].open, parsed[i].close);
        parsed[i].low = Math.min(parsed[i].low, parsed[i].open, parsed[i].close);
      }
      return parsed;
    };

    const load = async () => {
      try {
        if (useBinanceSource) {
          let bnSeries = await fetchBinanceSeries();
          if (tfMeta.split > 1 && bnSeries.length > 0) {
            bnSeries = expandSubMinuteCandles(bnSeries, tfMeta.split);
          }
          if (bnSeries.length > 0 && !cancelled) {
            setCandles(bnSeries);
            setLoadingChart(false);
            return;
          }
        }

        let poolToUse = activePool;
        if (isSolana && !poolToUse) {
          const [dRes, gtPoolsRes] = await Promise.all([
            fetch(dexApi).catch(() => null),
            fetch(`${gtOrigin}/tokens/${encodeURIComponent(addr)}/pools?page=1`).catch(() => null),
          ]);

          if (dRes && dRes.ok) {
            const dj = await dRes.json();
            const best = (dj?.pairs || [])
              .filter((p) => p.chainId === "solana")
              .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
            if (best?.pairAddress) poolToUse = best.pairAddress;
          }

          if (!poolToUse && gtPoolsRes && gtPoolsRes.ok) {
            const gj = await gtPoolsRes.json();
            poolToUse = gj?.data?.[0]?.attributes?.address || "";
          }

          if (poolToUse && !cancelled) setResolvedPool(poolToUse);
        }

        if (isSolana && poolToUse) {
          let series = await fetchGtSeries(poolToUse, tfMeta.gtType, tfMeta.gtAgg);

          // If a brand-new today coin has <4 candles on 1D/4H/1H, automatically step to 5m/1m intraday bars
          if (series.length < 4 && (tf === "1d" || tf === "4h" || tf === "1h")) {
            const fiveMin = await fetchGtSeries(poolToUse, "minute", 5);
            if (fiveMin.length >= 4) {
              series = fiveMin;
            } else {
              const oneMin = await fetchGtSeries(poolToUse, "minute", 1);
              if (oneMin.length > series.length) series = oneMin;
            }
          }

          if (tfMeta.split > 1 && series.length > 0) {
            series = expandSubMinuteCandles(series, tfMeta.split);
          }

          if (series.length > 0 && !cancelled) {
            setCandles((prev) => {
              const latestLive = prev.length > 0 ? prev[prev.length - 1] : null;
              if (latestLive && latestLive.time >= series[series.length - 1].time) {
                const merged = [...series];
                merged[merged.length - 1] = {
                  ...merged[merged.length - 1],
                  close: latestLive.close,
                  high: Math.max(merged[merged.length - 1].high, latestLive.high),
                  low: Math.min(merged[merged.length - 1].low, latestLive.low),
                };
                return merged;
              }
              return series;
            });
            setLoadingChart(false);
            return;
          }
        }

        const params = new URLSearchParams({ mint: addr, pair: poolToUse, symbol: sym, tf });
        const res = await fetch(`/api/chart-candles?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          if (Array.isArray(json?.candles) && json.candles.length > 0) {
            setCandles(json.candles);
          }
        }
      } catch {} finally {
        if (!cancelled) setLoadingChart(false);
      }
    };

    load();
    const timer = setInterval(load, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [coin, addr, activePool, sym, tf, isSolana, useBinanceSource, setResolvedPool, setCandles, setLoadingChart]);
}
