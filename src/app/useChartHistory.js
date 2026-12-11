"use client";

import { useEffect, useRef } from "react";

export const TIMEFRAMES = new Array(
  { id: "15s", label: "15s", bnInt: "1m" },
  { id: "30s", label: "30s", bnInt: "1m" },
  { id: "1m", label: "1m", bnInt: "1m" },
  { id: "5m", label: "5m", bnInt: "5m" },
  { id: "15m", label: "15m", bnInt: "15m" },
  { id: "1h", label: "1H", bnInt: "1h" },
  { id: "4h", label: "4H", bnInt: "4h" },
  { id: "1d", label: "1D", bnInt: "1d" }
);

export const BINANCE_SYMBOLS = new Set(
  new Array(
    "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "LINK", "DOT",
    "SHIB", "PEPE", "WIF", "BONK", "FLOKI", "BOME", "JUP", "RAY", "PYTH", "JTO",
    "RENDER", "RNDR", "FET", "NEAR", "SUI", "APT", "ARB", "OP", "INJ", "TIA",
    "SEI", "ORDI", "WLD", "PENGU", "TRUMP", "MELANIA", "FARTCOIN", "POPCAT", "PNUT"
  )
);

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

    const tfMeta = TIMEFRAMES.find((x) => x.id === tf) || TIMEFRAMES.at(-1);
    const bnKlines = "https://" + new Array("api", "binance", "com").join(".") + "/api/v3/klines";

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
              const bnSeries = rows
                .map((row) => ({
                  time: Math.floor(Number(row.at(0)) / 1000),
                  open: Number(row.at(1)),
                  high: Number(row.at(2)),
                  low: Number(row.at(3)),
                  close: Number(row.at(4)),
                  volume: Number(row.at(5) || 0),
                }))
                .filter((c) => c.close > 0);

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

        if (series.length < 5 && (tf === "1d" || tf === "4h" || tf === "1h")) {
          const fiveMin = await fetchServerCandles("5m", activePool);
          if (fiveMin.length >= 5) {
            series = fiveMin;
          } else {
            const oneMin = await fetchServerCandles("1m", activePool);
            if (oneMin.length > series.length) series = oneMin;
          }
        }

        if (!cancelled && activeAddrRef.current === requestedAddr) {
          if (series.length > 0) {
            setCandles((prev) => {
              const latestLive = prev.length > 0 ? prev.at(-1) : null;
              const lastFetched = series.at(-1);
              if (latestLive && lastFetched && latestLive.time >= lastFetched.time) {
                const merged = series.slice();
                const updatedLast = Object.assign({}, lastFetched, {
                  close: latestLive.close,
                  high: Math.max(lastFetched.high, latestLive.high),
                  low: Math.min(lastFetched.low, latestLive.low),
                });
                merged.splice(merged.length - 1, 1, updatedLast);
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
                  : new Array({
                      time: nowBucket,
                      open: ownPrice,
                      high: ownPrice,
                      low: ownPrice,
                      close: ownPrice,
                      volume: Number(coin.volume?.h24 || 0),
                    })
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
  }, new Array(coin, addr, activePool, sym, tf, isSolana, useBinanceSource, setCandles, setLoadingChart));
}
