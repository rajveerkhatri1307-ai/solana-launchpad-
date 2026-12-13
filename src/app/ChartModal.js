"use client";

import React, { useCallback, useEffect, useState } from "react";
import { X, Star, Copy, Check, ChevronDown } from "lucide-react";
import TokenLogo from "./TokenLogo";
import CandlestickCanvas from "./CandlestickCanvas";
import ChartTradeTape from "./ChartTradeTape";
import ChartAlertsCard from "./ChartAlertsCard";
import LiveTradesList from "./LiveTradesList";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "./useLiveCandleStream";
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
  const [tf, setTf] = useState("5m");
  const [effectiveTf, setEffectiveTf] = useState("5m");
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
    setTf("5m");
    setEffectiveTf("5m");
    setTfMenuOpen(false);
    setPoolStats({
      vol24: Number(coin.volume?.h24 || 0),
      liq: Number(coin.liquidity?.usd || 0),
      buys24: 0,
      sells24: 0,
    });
  }, [coin, initialPair]);

  // Switching timeframe must never mix bars of different intervals
  useEffect(() => {
    setCandles([]);
    setLoadingChart(true);
    setEffectiveTf(tf);
  }, [tf]);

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
    setEffectiveTf,
  });

  const handleEverySecondTick = useCallback(
    (tick) => {
      if (!tick || !tick.price) return;
      setLivePrice(tick.price);
      if (tick.poolAddress && !resolvedPool) setResolvedPool(tick.poolAddress);
      if (tick.mcap > 0) setLiveMcap(tick.mcap);
      if (tick.h24 !== undefined) setLiveH24(tick.h24);
      if (tick.stats) setPoolStats(tick.stats);

      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, effectiveTf, tick.volDelta || 0));
    },
    [effectiveTf, resolvedPool]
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
  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-6xl w-full p-4 sm:p-5 shadow-2xl relative my-auto max-h-[95vh] overflow-y-auto space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
          <div className="flex items-center gap-3">
            <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-11 h-11 rounded-xl text-sm" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">{name}</h2>
                <span className="text-xs font-mono text-emerald-300/80">${sym}</span>
                {useBinanceSource && (
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300">
                    Binance Feed
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onToggleWatch && onToggleWatch(addr)}
                  className="p-1 rounded-lg bg-[#040a07] border border-emerald-900/70"
                >
                  <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-yellow-400 text-yellow-400" : "text-gray-400"}`} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono mt-0.5">
                <span className="text-emerald-400 font-black text-sm">{formatExactPrice(livePrice)}</span>
                <span className={`font-bold ${liveH24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {liveH24 >= 0 ? "+" : ""}
                  {liveH24.toFixed(2)}% (24h)
                </span>
                <span className="text-emerald-200/60">MCap: {formatMoney(liveMcap)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSolana && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied CA" : `${addr.slice(0, 4)}..${addr.slice(-4)}`}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {useBinanceSource ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTfMenuOpen((open) => !open)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-xs shadow transition hover:bg-emerald-400"
                >
                  <span>Timeframe: {activeTfObj.label}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${tfMenuOpen ? "rotate-180" : ""}`} />
                </button>

                {tfMenuOpen && (
                  <div className="absolute left-0 mt-1.5 w-36 bg-[#08130e] border border-emerald-500/50 rounded-xl shadow-2xl py-1 z-30">
                    {TIMEFRAMES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTf(item.id);
                          setTfMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs font-mono font-bold flex items-center justify-between transition ${
                          tf === item.id
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "text-emerald-100/80 hover:bg-emerald-950/60 hover:text-white"
                        }`}
                      >
                        <span>{item.label}</span>
                        {tf === item.id && <span className="text-[10px] text-emerald-400">●</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {TIMEFRAMES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTf(item.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                      tf === item.id ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/75 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <span className="text-[10px] font-mono text-emerald-400/80 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>1s Live Intraday Feed</span>
            </span>
          </div>

          {effectiveTf !== tf && candles.length > 0 && (
            <div className="text-[10px] font-mono text-amber-300/80">
              Not enough {activeTfObj.label} history yet - showing real{" "}
              {(TIMEFRAMES.find((item) => item.id === effectiveTf) || activeTfObj).label} candles.
            </div>
          )}

          <CandlestickCanvas
            candles={candles}
            loading={loadingChart}
            supplyMultiplier={supplyMultiplier}
            intervalSec={TF_SECONDS[effectiveTf] || 60}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="space-y-3">
            <ChartTradeTape stats={poolStats} />
            <ChartAlertsCard
              addr={addr}
              sym={sym}
              livePrice={livePrice}
              alerts={alerts}
              onAddAlert={onAddAlert}
              onDeleteAlert={onDeleteAlert}
            />
          </div>
          <div className="lg:col-span-2">
            <LiveTradesList mint={addr} pair={activePool} symbol={sym} isSolana={isSolana} />
          </div>
        </div>
      </div>
    </div>
  );
}
