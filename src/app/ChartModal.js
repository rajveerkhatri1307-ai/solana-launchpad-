"use client";

import React, { useCallback, useEffect, useState } from "react";
import { X, Star, Copy, Check, ExternalLink, ChevronDown } from "lucide-react";
import TokenLogo from "./TokenLogo";
import CandlestickCanvas from "./CandlestickCanvas";
import ChartTradeTape from "./ChartTradeTape";
import ChartAlertsCard from "./ChartAlertsCard";
import LiveTradesList from "./LiveTradesList";
import { useLiveCandleStream, applyLiveTickToCandles } from "./useLiveCandleStream";
import { useChartHistory, TIMEFRAMES, BINANCE_SYMBOLS } from "./useChartHistory";
import { formatExactPrice } from "./chartHelpers";

export default function ChartModal({
  coin,
  onClose,
  watchlist = [],
  onToggleWatch,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [tf, setTf] = useState("1d");
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(0);
  const [resolvedPool, setResolvedPool] = useState("");
  const [poolStats, setPoolStats] = useState(null);
  const [copied, setCopied] = useState(false);

  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "TOKEN").toUpperCase();
  const name = coin?.baseToken?.name || sym;
  const initialPair = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  const activePool = resolvedPool || initialPair;
  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  const isWatched = watchlist.includes(addr);

  const initMcap = Number(coin?.marketCap || coin?.fdv || 0);
  const useBinanceSource = !isSolana || (initMcap >= 50000000 && BINANCE_SYMBOLS.has(sym));

  useEffect(() => {
    if (!coin) return;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(Number(coin.priceChange?.h24 || 0));
    setResolvedPool(initialPair);
    setCandles([]);
    setTf("1d");
    setTfMenuOpen(false);
    setPoolStats({
      vol24: Number(coin.volume?.h24 || 0),
      liq: Number(coin.liquidity?.usd || 0),
      buys24: 0,
      sells24: 0,
    });
  }, [coin, initialPair]);

  useChartHistory({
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
  });

  const handleEverySecondTick = useCallback(
    (tick) => {
      if (!tick || !tick.price) return;
      setLivePrice(tick.price);
      if (tick.poolAddress && !resolvedPool) setResolvedPool(tick.poolAddress);
      if (tick.mcap > 0) setLiveMcap(tick.mcap);
      if (tick.h24 !== undefined) setLiveH24(tick.h24);
      if (tick.stats) setPoolStats(tick.stats);

      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, tf, tick.volDelta || 0));
    },
    [tf, resolvedPool]
  );

  useLiveCandleStream({
    addr: coin ? addr : "",
    symbol: sym,
    pair: useBinanceSource ? `${sym}USDT` : activePool,
    isSolana: !useBinanceSource && isSolana,
    onTick: handleEverySecondTick,
  });

  if (!coin) return null;

  const supplyMultiplier = livePrice > 0 && liveMcap > 0 ? liveMcap / livePrice : 0;
  const activeTfObj = TIMEFRAMES.find((item) => item.id === tf) || TIMEFRAMES[TIMEFRAMES.length - 1];

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const handleCopy = () => {
    if (!addr) return;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const dexUrl = "https://" + ["dexscreener", "com"].join(".") + `/solana/${addr}`;
