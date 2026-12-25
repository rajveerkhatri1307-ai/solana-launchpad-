"use client";

// Chart Lab's candles: the coin page's own loader and live feed (Binance, the coin's exchange, GeckoTerminal, pump.fun
// trades), plus older real candles on demand for exchange coins. Nothing of the last coin ever shows on the next one.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChartHistory, BINANCE_SOLANA_MINTS } from "../useChartHistory";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "../useLiveCandleStream";
import { useOlderCandles } from "../olderCandles";
import { cleanCandles } from "../analyzerMath";
import { coinChain, gtNetworkOf } from "../chains";

export function useLabChart(coin, tf) {
  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "").toUpperCase();
  const chain = coinChain(coin);
  const isSolana = chain === "solana";
  const net = gtNetworkOf(chain);
  const onBinance = !chain || Boolean(BINANCE_SOLANA_MINTS[addr]);
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [shownTf, setShownTf] = useState(tf);
  const [source, setSource] = useState("");
  const [pool, setPoolState] = useState({ addr: "", pool: "" });
  const setResolvedPool = useCallback((p) => setPoolState({ addr, pool: String(p || "") }), [addr]);
  const resolved = pool.addr === addr ? pool.pool : "";
  const activePool = resolved || (coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "");
  const key = `${addr}:${tf}`;
  const keyRef = useRef(key);
  if (keyRef.current !== key) {
    keyRef.current = key;
    setCandles([]);
    setLoading(true);
    setSource("");
    setShownTf(tf);
  }
  useChartHistory({ coin, addr, sym, tf, activePool, isSolana, network: net, useBinanceSource: onBinance, setResolvedPool, setCandles, setLoadingChart: setLoading, setEffectiveTf: setShownTf, setSource });
  const onTick = useCallback(
    (tick) => {
      if (!tick?.price) return;
      if (tick.poolAddress && !resolved) setResolvedPool(tick.poolAddress);
      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, shownTf, tick.volDelta || 0));
    },
    [shownTf, resolved, setResolvedPool]
  );
  const binanceLive = onBinance && source === "binance";
  const binSym = BINANCE_SOLANA_MINTS[addr] || sym;
  const cexId = !chain ? coin?.cgId || addr : "";
  useLiveCandleStream({
    addr: coin && (!chain || isSolana) ? addr : "",
    symbol: sym,
    pair: binanceLive ? `${binSym}USDT` : activePool,
    isSolana: !binanceLive && isSolana,
    cexId: cexId && (String(source).startsWith("ex:") || source === "coingecko") ? cexId : "",
    onTick,
  });
  const [all, loadMore, loadingMore] = useOlderCandles({ id: cexId || addr, sym: binSym, tf: shownTf, source, candles });
  const clean = useMemo(() => cleanCandles(all), [all]);
  return { key, addr, sym, chain, net, cexId, candles: clean, loading: loading && !clean.length, tf: shownTf, step: TF_SECONDS[shownTf] || 60, source, loadMore, loadingMore };
}

/**
 * The same candles for the heavy sums: while only the live candle moves they are handed on every few seconds; a new
 * candle, another coin or a replay step comes through at once.
 */
export function useCalm(c, key, ms = 4000) {
  const mark = `${key}:${c.length}:${c[0]?.time || 0}`;
  const [st, setSt] = useState({ mark, c });
  const at = useRef(0);
  useEffect(() => {
    if (st.mark === mark && st.c === c) return undefined;
    const wait = st.mark === mark ? Math.max(0, ms - (Date.now() - at.current)) : 0;
    const put = () => {
      at.current = Date.now();
      setSt({ mark, c });
    };
    if (!wait) return void put();
    const id = setTimeout(put, wait);
    return () => clearTimeout(id);
  }, [c, mark, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return st.mark === mark ? st.c : c;
}
