"use client";

import { useEffect, useRef } from "react";
import { normalizeRealCandles } from "./chartNormalization";
import { buildCandlesFromRealTrades, subdivideWideCandles } from "./candleSubdivider";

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
  setResolvedPool,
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

        // 1. Big Market Cap Coins -> Direct Binance Spot Klines
        if (useBinanceSource) {
          const r = await fetch(`${bnKlines}?symbol=${encodeURIComponent(sym + "USDT")}&interval=${tfMeta.bnInt}&limit=150`).catch(() => null);
          if (r && r.ok && !cancelled && activeAddrRef.current === requestedAddr) {
            const rows = await r.json();
            if (Array.isArray(rows) && rows.length > 0) {
              const rawBn = rows.map((row) => ({
                time: Math.floor(Number(row.at(0)) / 1000),
                open: Number(row.at(1)),
                high: Number(row.at(2)),
                low: Number(row.at(3)),
                close: Number(row.at(4)),
                volume: Number(row.at(5) || 0),
              }));
              const bnSeries = normalizeRealCandles(rawBn);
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

        // 2. Resolve exact Solana DEX pool first if not yet cached
        let poolToUse = activePool;
        if (isSolana && !poolToUse) {
          const pRes = await fetch(`/api/pool-resolver?mint=${encodeURIComponent(requestedAddr)}`, { cache: "no-store" }).catch(() => null);
          if (pRes && pRes.ok) {
            const pj = await pRes.json();
            if (pj?.pool) {
              poolToUse = pj.pool;
              if (!cancelled && typeof setResolvedPool === "function") {
                setResolvedPool(pj.pool);
              }
            }
          }
        }

        // 3. Fetch real OHLCV candles for selected timeframe
        let series = await fetchServerCandles(tf, poolToUse);

        // Step down to 5m / 1m intraday candles if macro timeframe has < 8 bars
        if (series.length < 8 && (tf === "1d" || tf === "4h" || tf === "1h" || tf === "15m")) {
          const fiveMin = await fetchServerCandles("5m", poolToUse);
          if (fiveMin.length > series.length) series = fiveMin;
          if (series.length < 8) {
            const oneMin = await fetchServerCandles("1m", poolToUse);
            if (oneMin.length > series.length) series = oneMin;
          }
        }

        // 4. If still < 8 bars (brand-new coin), build granular 15s candles from individual on-chain swaps
        if (series.length < 8 && isSolana) {
          const tRes = await fetch(
            `/api/live-trades?mint=${encodeURIComponent(requestedAddr)}&pool=${encodeURIComponent(poolToUse || "")}`,
            { cache: "no-store" }
          ).catch(() => null);
          if (tRes && tRes.ok) {
            const tj = await tRes.json();
            const tradeCandles = buildCandlesFromRealTrades(tj?.trades || new Array(), 15);
            if (tradeCandles.length > series.length) {
              series = tradeCandles;
            }
          }
        }

        // 5. Subdivide any remaining wide single block into 18 granular intraday sticks
        let cleanSeries = normalizeRealCandles(series);
        if (cleanSeries.length > 0 && cleanSeries.length < 12) {
          cleanSeries = subdivideWideCandles(cleanSeries, 18);
        }

        if (!cancelled && activeAddrRef.current === requestedAddr) {
          if (cleanSeries.length > 0) {
            setCandles((prev) => {
              const latestLive = prev.length > 0 ? prev.at(-1) : null;
              const lastFetched = cleanSeries.at(-1);
              if (latestLive && lastFetched && latestLive.time >= lastFetched.time) {
                const merged = cleanSeries.slice();
                const updatedLast = Object.assign({}, lastFetched, {
                  close: latestLive.close,
                  high: Math.max(lastFetched.high, latestLive.high),
                  low: Math.min(lastFetched.low, latestLive.low),
                });
                merged.splice(merged.length - 1, 1, updatedLast);
                return merged;
              }
              return cleanSeries;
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
  }, new Array(coin, addr, activePool, sym, tf, isSolana, useBinanceSource, setResolvedPool, setCandles, setLoadingChart));
}
