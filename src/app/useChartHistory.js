"use client";

import { useEffect, useRef } from "react";

export const TIMEFRAMES = [
  { id: "15s", label: "15s", bnInt: "1m", split: 4 },
  { id: "30s", label: "30s", bnInt: "1m", split: 2 },
  { id: "1m", label: "1m", bnInt: "1m", split: 1 },
  { id: "5m", label: "5m", bnInt: "5m", split: 1 },
  { id: "15m", label: "15m", bnInt: "15m", split: 1 },
  { id: "1h", label: "1H", bnInt: "1h", split: 1 },
  { id: "4h", label: "4H", bnInt: "4h", split: 1 },
  { id: "1d", label: "1D", bnInt: "1d", split: 1 },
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
  const out = new Array();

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
  setCandles,
  setLoadingChart,
}) {
  const activeAddrRef = useRef(addr);
  activeAddrRef.current = addr;

  useEffect(() => {
    if (!coin || !addr) return;
    let cancelled = false;
    const requestedAddr = addr;
    setLoadingChart(true);

    const tfMeta = TIMEFRAMES.find((x) => x.id === tf) || TIMEFRAMES[TIMEFRAMES.length - 1];
    const bnKlines = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/klines";

    const fetchServerCandles = async (targetTf, poolStr) => {
      const params = new URLSearchParams({
        mint: requestedAddr,
        pair: poolStr || "",
        symbol: sym,
        tf: targetTf,
      });
      const res = await fetch(`/api/chart-candles?${params.toString()}`, { cache: "no-store" }).catch(() => null);
      if (!res || !res.ok) return new Array();
      const json = await res.json();
      return Array.isArray(json?.candles) ? json.candles : new Array();
    };

    const load = async () => {
      try {
        if (cancelled || activeAddrRef.current !== requestedAddr) return;

        if (useBinanceSource) {
          const r = await fetch(`${bnKlines}?symbol=${encodeURIComponent(sym + "USDT")}&interval=${tfMeta.bnInt}&limit=150`).catch(() => null);
          if (r && r.ok && !cancelled && activeAddrRef.current === requestedAddr) {
            const rows = await r.json();
            if (Array.isArray(rows) && rows.length > 0) {
              let bnSeries = rows
                .map((row) => ({
                  time: Math.floor(Number(row[0]) / 1000),
                  open: Number(row[1]),
                  high: Number(row[2]),
                  low: Number(row[3]),
                  close: Number(row[4]),
                  volume: Number(row[5] || 0),
                }))
                .filter((c) => c.close > 0);

              if (tfMeta.split > 1) bnSeries = expandSubMinuteCandles(bnSeries, tfMeta.split);
              if (bnSeries.length > 0) {
                setCandles(bnSeries);
                setLoadingChart(false);
                return;
              }
            }
          }
          if (!cancelled && activeAddrRef.current === requestedAddr) {
            setCandles(new Array());
            setLoadingChart(false);
          }
          return;
        }

        let series = await fetchServerCandles(tf, activePool);

        if (series.length < 4 && (tf === "1d" || tf === "4h" || tf === "1h")) {
          const fiveMin = await fetchServerCandles("5m", activePool);
          if (fiveMin.length >= 4) {
            series = fiveMin;
          } else {
            const oneMin = await fetchServerCandles("1m", activePool);
            if (oneMin.length > series.length) series = oneMin;
          }
        }

        if (!cancelled && activeAddrRef.current === requestedAddr) {
          if (series.length > 0) {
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
          } else {
            const ownPrice = Number(coin.priceUsd || 0);
            if (ownPrice > 0) {
              const nowBucket = Math.floor(Date.now() / 60000) * 60;
              setCandles((prev) =>
                prev.length > 0
                  ? prev
                  : [{ time: nowBucket, open: ownPrice, high: ownPrice, low: ownPrice, close: ownPrice, volume: Number(coin.volume?.h24 || 0) }]
              );
            }
          }
        }
      } catch {} finally {
        if (!cancelled && activeAddrRef.current === requestedAddr) {
          setLoadingChart(false);
        }
      }
    };

    load();
    const timer = setInterval(load, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [coin, addr, activePool, sym, tf, isSolana, useBinanceSource, setCandles, setLoadingChart]);
}
