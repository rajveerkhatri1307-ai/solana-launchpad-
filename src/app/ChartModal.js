"use client";

import React, { useEffect, useState } from "react";
import { X, Copy, Check, CandlestickChart, TrendingUp, Star, RefreshCw } from "lucide-react";
import { TIMEFRAMES, loadCandleBars, formatExactPrice } from "./chartHelpers";
import { gradeCoin } from "./coinGrader";
import InteractiveChartCanvas from "./InteractiveChartCanvas";
import TradingViewBox from "./TradingViewBox";
import ChartFooterBar from "./ChartFooterBar";

const TV_MAJOR = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "TRX", "DOT",
  "LINK", "MATIC", "SHIB", "LTC", "BCH", "UNI", "ATOM", "NEAR", "APT", "ARB",
  "OP", "SUI", "SEI", "TIA", "INJ", "RENDER", "FET", "PEPE", "WIF", "BONK",
  "FLOKI", "BOME", "JUP", "PYTH", "RAY", "AAVE", "MKR", "STX", "IMX", "GALA",
]);

export default function ChartModal({ coin, onClose, watchlist = new Array(), onToggleWatch }) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [candles, setCandles] = useState(new Array());
  const [loadingChart, setLoadingChart] = useState(false);
  const [tf, setTf] = useState("15m");
  const [chartType, setChartType] = useState("candles");
  const [hoverIdx, setHoverIdx] = useState(-1);
  const [reloadTick, setReloadTick] = useState(0);

  const mint = coin?.baseToken?.address || "";
  const symbol = coin?.baseToken?.symbol || "SOL";
  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") || "SOL";
  const useTradingView = mint.length < 32 && TV_MAJOR.has(cleanSym);
  const starred = Array.isArray(watchlist) && watchlist.includes(mint);

  useEffect(() => {
    setImgFailed(false);
    setHoverIdx(-1);
    if (!coin || useTradingView) return;
    setLoadingChart(true);
    loadCandleBars(coin, tf)
      .then((bars) => setCandles(bars))
      .catch(() => {})
      .finally(() => setLoadingChart(false));
  }, [coin, useTradingView, tf, reloadTick]);

  if (!coin) return null;

  const name = coin.baseToken?.name || symbol;
  const imgUrl = coin.info?.imageUrl || "";
  const nowPrice = Number(coin.priceUsd || 0);
  const c24 = Number(coin.priceChange?.h24 || 0);
  const up = c24 >= 0;
  const rating = gradeCoin(coin);

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const activeCandle = hoverIdx >= 0 && candles.at(hoverIdx) ? candles.at(hoverIdx) : candles.at(-1) || null;
  const barPct = activeCandle && activeCandle.o > 0 ? (((activeCandle.c - activeCandle.o) / activeCandle.o) * 100).toFixed(2) : "0.00";
  const barTime =
    activeCandle && activeCandle.t > 1000000000
      ? new Date(activeCandle.t > 1e12 ? activeCandle.t : activeCandle.t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col my-auto">
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {imgUrl && !imgFailed ? (
              <img src={imgUrl} alt={symbol} onError={() => setImgFailed(true)} className="w-9 h-9 rounded-lg object-cover border border-emerald-500/40 shrink-0" />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-400 text-sm shrink-0">
                {symbol.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-black text-sm text-white truncate">{name} <span className="text-emerald-400">(${symbol})</span></h3>
                <span className={`text-[11px] font-black px-1.5 py-0.5 rounded shrink-0 ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                  {up ? "+" + c24.toFixed(1) + "%" : c24.toFixed(1) + "%"}
                </span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded border shrink-0 ${rating.cls}`}>
                  {rating.grade} • {rating.label}
                </span>
              </div>
              <button type="button" onClick={() => { navigator.clipboard.writeText(mint); setCopied(true); setTimeout(() => setCopied(false), 1800); }} className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-300 mt-0.5">
                <span>CA: {mint.length > 18 ? `${mint.slice(0, 6)}...${mint.slice(-6)}` : mint}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy CA"}</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleWatch && (
              <button type="button" onClick={() => onToggleWatch(mint)} className="p-1.5 rounded-lg bg-[#08130e] border border-emerald-900/70 text-gray-400 hover:text-yellow-400">
                <Star className={`w-4 h-4 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-3 sm:p-4 space-y-3 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">{formatExactPrice(nowPrice)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          {useTradingView ? (
            <TradingViewBox symbol={cleanSym} />
          ) : (
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  {TIMEFRAMES.map((t) => (
                    <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-3 py-1 rounded-md text-[11px] font-black transition ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/70 hover:text-white"}`}>
                      {t.label}
                    </button>
                  ))}
                  <button type="button" onClick={() => setReloadTick((n) => n + 1)} title="Refresh candles" className="p-1.5 rounded-md bg-[#08130e] text-emerald-300 hover:text-white">
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingChart ? "animate-spin" : ""}`} />
                  </button>
                </div>
                <div className="flex items-center gap-1 bg-[#08130e] p-0.5 rounded-lg border border-emerald-900/60">
                  <button type="button" onClick={() => setChartType("candles")} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold ${chartType === "candles" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}>
                    <CandlestickChart className="w-3 h-3" /> Candles
                  </button>
                  <button type="button" onClick={() => setChartType("line")} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold ${chartType === "line" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}>
                    <TrendingUp className="w-3 h-3" /> Area
                  </button>
                </div>
              </div>

              <div className="text-[10px] font-mono mb-1.5 flex flex-wrap items-center gap-2 min-h-[16px]">
                {activeCandle ? (
                  <>
                    {barTime && <span className="text-emerald-400 font-bold">{barTime}</span>}
                    <span className="text-emerald-200/70">O <b className="text-white">{formatExactPrice(activeCandle.o)}</b></span>
                    <span className="text-emerald-200/70">H <b className="text-white">{formatExactPrice(activeCandle.h)}</b></span>
                    <span className="text-emerald-200/70">L <b className="text-white">{formatExactPrice(activeCandle.l)}</b></span>
                    <span className="text-emerald-200/70">C <b className={Number(barPct) >= 0 ? "text-emerald-400" : "text-red-400"}>{formatExactPrice(activeCandle.c)} ({Number(barPct) >= 0 ? "+" : ""}{barPct}%)</b></span>
                    {Number(activeCandle.v || 0) > 0 && <span className="text-emerald-300/80">Vol <b>{fmtUsd(activeCandle.v)}</b></span>}
                  </>
                ) : (
                  <span className="text-emerald-300/80">Syncing live {tf.toUpperCase()} candles...</span>
                )}
              </div>

              <InteractiveChartCanvas bars={candles} chartType={chartType} up={up} hoverIdx={hoverIdx} setHoverIdx={setHoverIdx} fmtPrice={formatExactPrice} />
            </div>
          )}

          <ChartFooterBar coin={coin} />
        </div>
      </div>
    </div>
  );
}
