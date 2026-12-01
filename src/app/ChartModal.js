"use client";

import React, { useEffect, useState } from "react";
import { X, Copy, Check, Calculator, CandlestickChart, TrendingUp } from "lucide-react";
import { TIMEFRAMES, loadCandleBars } from "./chartHelpers";
import InteractiveChartCanvas from "./InteractiveChartCanvas";
import TradingViewBox from "./TradingViewBox";

const TV_MAJOR = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "TRX", "DOT",
  "LINK", "MATIC", "SHIB", "LTC", "BCH", "UNI", "ATOM", "NEAR", "APT", "ARB",
  "OP", "SUI", "SEI", "TIA", "INJ", "RENDER", "FET", "PEPE", "WIF", "BONK",
  "FLOKI", "BOME", "JUP", "PYTH", "RAY", "AAVE", "MKR", "STX", "IMX", "GALA",
]);

export default function ChartModal({ coin, onClose }) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [usdAmt, setUsdAmt] = useState("100");
  const [candles, setCandles] = useState(new Array());
  const [loadingChart, setLoadingChart] = useState(false);
  const [tf, setTf] = useState("15m");
  const [chartType, setChartType] = useState("candles");
  const [hoverIdx, setHoverIdx] = useState(-1);

  const mint = coin?.baseToken?.address || "";
  const symbol = coin?.baseToken?.symbol || "SOL";
  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") || "SOL";
  const useTradingView = mint.length < 32 && TV_MAJOR.has(cleanSym);

  useEffect(() => {
    setImgFailed(false);
    setHoverIdx(-1);
    if (!coin || useTradingView) return;
    setLoadingChart(true);
    loadCandleBars(coin, tf)
      .then((bars) => setCandles(bars))
      .catch(() => {})
      .finally(() => setLoadingChart(false));
  }, [coin, useTradingView, tf]);

  if (!coin) return null;

  const name = coin.baseToken?.name || symbol;
  const imgUrl = coin.info?.imageUrl || "";
  const nowPrice = Number(coin.priceUsd || 0);
  const c24 = Number(coin.priceChange?.h24 || 0);
  const c6 = Number(coin.priceChange?.h6 || c24 * 0.5);
  const c1 = Number(coin.priceChange?.h1 || c24 * 0.15);
  const c5m = Number(coin.priceChange?.m5 || 0);
  const up = c24 >= 0;

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);
  const fmtPrice = (p) =>
    !p ? "—" : p >= 1 ? "$" + p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "$" + p.toFixed(6);

  const activeCandle = hoverIdx >= 0 && candles.at(hoverIdx) ? candles.at(hoverIdx) : null;
  const estTokens =
    nowPrice > 0 && Number(usdAmt) > 0
      ? (Number(usdAmt) / nowPrice).toLocaleString("en-US", { maximumFractionDigits: 2 })
      : "—";

  const periods = [
    { label: "5M", val: c5m },
    { label: "1H", val: c1 },
    { label: "6H", val: c6 },
    { label: "24H", val: c24 },
  ];

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col">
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
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm text-white truncate">{name} <span className="text-emerald-400">(${symbol})</span></h3>
                <span className={`text-[11px] font-black px-1.5 py-0.5 rounded ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                  {up ? "+" + c24.toFixed(1) + "%" : c24.toFixed(1) + "%"}
                </span>
              </div>
              <button type="button" onClick={() => { navigator.clipboard.writeText(mint); setCopied(true); setTimeout(() => setCopied(false), 1800); }} className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-300 mt-0.5">
                <span>CA: {mint.length > 18 ? `${mint.slice(0, 6)}...${mint.slice(-6)}` : mint}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy CA"}</span>
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-3 sm:p-4 space-y-3 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">{fmtPrice(nowPrice)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          {useTradingView ? (
            <TradingViewBox symbol={cleanSym} />
          ) : (
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1">
                  {TIMEFRAMES.map((t) => (
                    <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-2.5 py-1 rounded text-[10px] font-black transition ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/70 hover:text-white"}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 bg-[#08130e] p-0.5 rounded-lg border border-emerald-900/60">
                  <button type="button" onClick={() => setChartType("candles")} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${chartType === "candles" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}>
                    <CandlestickChart className="w-3 h-3" /> Candles
                  </button>
                  <button type="button" onClick={() => setChartType("line")} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${chartType === "line" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}>
                    <TrendingUp className="w-3 h-3" /> Area
                  </button>
                </div>
              </div>

              <div className="text-[10px] text-emerald-300/90 font-mono mb-1 h-4">
                {activeCandle
                  ? `O: ${fmtPrice(activeCandle.o)}  H: ${fmtPrice(activeCandle.h)}  L: ${fmtPrice(activeCandle.l)}  C: ${fmtPrice(activeCandle.c)}`
                  : loadingChart
                  ? "Syncing live DEX candles..."
                  : `Hover or tap bars to inspect ${tf.toUpperCase()} OHLC prices`}
              </div>

              <InteractiveChartCanvas bars={candles} chartType={chartType} up={up} hoverIdx={hoverIdx} setHoverIdx={setHoverIdx} fmtPrice={fmtPrice} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="grid grid-cols-4 gap-1.5">
              {periods.map((p) => (
                <div key={p.label} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2 text-center">
                  <span className="text-[10px] text-emerald-200/50 block">{p.label}</span>
                  <b className={p.val >= 0 ? "text-emerald-400" : "text-red-400"}>
                    {p.val >= 0 ? "+" + p.val.toFixed(1) + "%" : p.val.toFixed(1) + "%"}
                  </b>
                </div>
              ))}
            </div>

            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-200/80">
                <Calculator className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Value: $</span>
                <input type="number" min="1" value={usdAmt} onChange={(e) => setUsdAmt(e.target.value)} className="w-16 bg-[#08130e] border border-emerald-800/70 rounded-lg px-2 py-1 text-white font-bold outline-none" />
                <span>=</span>
              </div>
              <b className="text-emerald-400 text-xs truncate">{estTokens} {symbol}</b>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
