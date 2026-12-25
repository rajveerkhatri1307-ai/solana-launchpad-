"use client";

// Real candles for the Pro Hub: `useCoinCandles` for a chart (the coin page's own loader, so the same candles), and
// `candlesOnce` for one-off reads (comparisons).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChartHistory, BINANCE_SOLANA_MINTS } from "../useChartHistory";
import { applyLiveTickToCandles } from "../useLiveCandleStream";
import { cleanCandles } from "../analyzerMath";
import { normalizeRealCandles } from "../chartNormalization";
import { coinChain, gtNetworkOf } from "../chains";
import { binanceJson } from "../binance";
import { useLive } from "./useHub";

export function useCoinCandles(coin, tf) {
  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "").toUpperCase();
  const chain = coinChain(coin);
  const isSolana = chain === "solana";
  const useBinanceSource = !chain || Boolean(BINANCE_SOLANA_MINTS[addr]);
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [shownTf, setShownTf] = useState(tf);
  const [source, setSource] = useState("");
  const [pool, setPoolState] = useState({ addr: "", pool: "" });
  const setResolvedPool = useCallback((p) => setPoolState({ addr, pool: String(p || "") }), [addr]);
  const own = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  const activePool = (pool.addr === addr && pool.pool) || own;
  const key = `${addr}:${tf}`;
  const keyRef = useRef(key);
  // a new coin or timeframe never starts with the last one's candles
  if (keyRef.current !== key) {
    keyRef.current = key;
    setCandles([]);
    setLoading(true);
    setSource("");
    setShownTf(tf);
  }
  useChartHistory({ coin, addr, sym, tf, activePool, isSolana, network: gtNetworkOf(chain), useBinanceSource, setResolvedPool, setCandles, setLoadingChart: setLoading, setEffectiveTf: setShownTf, setSource });
  const live = useLive(addr);
  useEffect(() => {
    if (live?.p > 0) setCandles((c) => applyLiveTickToCandles(c, live.p, shownTf));
  }, [live, shownTf]);
  const clean = useMemo(() => cleanCandles(candles), [candles]);
  return { candles: clean, loading: loading && !clean.length, tf: shownTf, source };
}

/** Real candles once, oldest first. An exchange coin: Binance from this browser, else the server's copy. */
export async function candlesOnce(coin, tf, limit = 500) {
  const addr = coin.baseToken.address;
  const chain = coinChain(coin);
  if (!chain || BINANCE_SOLANA_MINTS[addr]) {
    if (coin.cex?.live === "binance" || BINANCE_SOLANA_MINTS[addr]) {
      const sym = BINANCE_SOLANA_MINTS[addr] || coin.baseToken.symbol.toUpperCase();
      const r = await binanceJson(`/api/v3/klines?symbol=${encodeURIComponent(sym)}USDT&interval=${tf}&limit=${limit}`).catch(() => null);
      const c = normalizeRealCandles(Array.isArray(r) ? r : []);
      if (c.length > 1) return c;
    }
    const j = await fetch(`/api/chart-candles?cg=${encodeURIComponent(coin.cgId || addr)}&tf=${tf}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return normalizeRealCandles(j?.candles || []).slice(-limit);
  }
  const q = new URLSearchParams({ mint: addr, pair: coin.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "", symbol: coin.baseToken.symbol, tf });
  if (chain !== "solana") {
    const net = gtNetworkOf(chain);
    if (!net) return [];
    q.set("net", net);
  }
  const born = Number(new Date(coin.createdAt || 0));
  if (born > 0) q.set("born", String(born));
  const j = await fetch(`/api/chart-candles?${q}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return normalizeRealCandles(j?.candles || []).slice(-limit);
}
