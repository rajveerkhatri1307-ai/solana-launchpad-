"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, Copy, Check, CandlestickChart, TrendingUp, Star, RefreshCw } from "lucide-react";
import { loadCandleBars, formatExactPrice } from "./chartHelpers";
import { useLiveChartTick } from "./useLiveChartTick";
import { gradeCoin } from "./coinGrader";
import InteractiveChartCanvas from "./InteractiveChartCanvas";
import TokenAlertBox from "./TokenAlertBox";
import ChartFooterBar from "./ChartFooterBar";

const TOP_TFS = [
  { id: "1h", label: "1H" },
  { id: "1d", label: "1D" },
];

const SCALP_TFS = [
  { id: "1m", label: "1M" },
  { id: "5m", label: "5M" },
  { id: "15m", label: "15M" },
];

const TF_SECONDS = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "1d": 86400,
};

function GlobalTradingViewWidget({ symbol }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = "";
    const div = document.createElement("div");
    div.className = "tradingview-widget-container__widget w-full h-full";
    el.appendChild(div);

    const script = document.createElement("script");
    script.src = ["https://s3", "tradingview", "com"].join(".") + "/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: `BINANCE:${(symbol || "SOL").toUpperCase()}USDT`,
      interval: "15",
      timezone: "Asia/Kolkata",
      theme: "dark",
      style: "1",
      locale: "en",
      backgroundColor: "#040a07",
      gridColor: "rgba(16, 185, 129, 0.08)",
      hide_top_toolbar: false,
      allow_symbol_change: true,
      save_image: false,
    });
    el.appendChild(script);
  }, [symbol]);

  return <div ref={ref} className="tradingview-widget-container w-full h-[360px]" />;
}

export default function ChartModal({
  coin,
  onClose,
  watchlist = [],
  onToggleWatch,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [checkingPair, setCheckingPair] = useState(true);
  const [hasBinancePair, setHasBinancePair] = useState(false);
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [tf, setTf] = useState("15m");
  const [chartType, setChartType] = useState("candles");
  const [unitMode, setUnitMode] = useState("price"); // "price" | "mcap"
  const [hoverIdx, setHoverIdx] = useState(-1);
  const [reloadTick, setReloadTick] = useState(0);

  const livePrice = useLiveChartTick(coin);
  const mint = coin?.baseToken?.address || "";
  const symbol = (coin?.baseToken?.symbol || "SOL").toUpperCase();
  const isSolana = mint.length >= 32;
  const starred = Array.isArray(watchlist) && watchlist.includes(mint);

  useEffect(() => {
    setImgFailed(false);
    setHoverIdx(-1);
    setCandles([]);
    setHasBinancePair(false);
    setCheckingPair(true);
    setLoadingChart(true);

    if (!coin) return;

    let cancelled = false;

    const initChart = async () => {
      if (!isSolana && /^[A-Z0-9]{2,10}$/.test(symbol)) {
        try {
          const bnCheck = await fetch(
            "https://" + ["api", "binance", "com"].join(".") + `/api/v3/ticker/price?symbol=${symbol}USDT`
          );
          if (bnCheck.ok && !cancelled) {
            setHasBinancePair(true);
            setCheckingPair(false);
            setLoadingChart(false);
            return;
          }
        } catch {}
      }

      if (cancelled) return;
      setCheckingPair(false);

      try {
        const bars = await loadCandleBars(coin, tf);
        if (!cancelled) setCandles(bars);
      } catch {} finally {
        if (!cancelled) setLoadingChart(false);
      }
    };

    initChart();
    return () => {
      cancelled = true;
    };
  }, [coin, tf, reloadTick, isSolana, symbol]);

  const liveBars = useMemo(() => {
    if (!Array.isArray(candles) || candles.length === 0) return [];
    const copy = [...candles];
    if (livePrice > 0) {
      const last = { ...copy.at(-1) };
      const step = TF_SECONDS[tf] || 900;
      const nowBucket = Math.floor(Date.now() / 1000 / step) * step;

      if (nowBucket > Number(last.t || 0)) {
        copy.push({
          t: nowBucket,
          o: last.c,
          h: Math.max(last.c, livePrice),
          l: Math.min(last.c, livePrice),
          c: livePrice,
          v: 0,
        });
      } else {
        last.c = livePrice;
        last.h = Math.max(Number(last.h || livePrice), livePrice);
        last.l = Math.min(Number(last.l || livePrice), livePrice);
        copy[copy.length - 1] = last;
      }
    }

    const basePrice = Number(livePrice || coin?.priceUsd || 0);
    const mcap = Number(coin?.marketCap || coin?.fdv || 0);
    if (unitMode === "mcap" && basePrice > 0 && mcap > 0) {
      const supplyMult = mcap / basePrice;
      return copy.map((b) => ({
        ...b,
        o: b.o * supplyMult,
        h: b.h * supplyMult,
        l: b.l * supplyMult,
        c: b.c * supplyMult,
      }));
    }
    return copy;
  }, [candles, livePrice, tf, unitMode, coin]);

  if (!coin) return null;

  const name = coin.baseToken?.name || symbol;
  const imgUrl = coin.info?.imageUrl || "";
  const c24 = Number(coin.priceChange?.h24 || 0);
  const up = c24 >= 0;
  const rating = gradeCoin(coin);

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const fmtVal = (v) => (unitMode === "mcap" ? fmtUsd(v) : formatExactPrice(v));

  const activeCandle = hoverIdx >= 0 && liveBars.at(hoverIdx) ? liveBars.at(hoverIdx) : liveBars.at(-1) || null;
  const barPct = activeCandle && activeCandle.o > 0 ? (((activeCandle.c - activeCandle.o) / activeCandle.o) * 100).toFixed(2) : "0.00";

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

        <div className="p-3 sm:p-4 space-y-2.5 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">{formatExactPrice(livePrice)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          {checkingPair ? (
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl h-[360px] flex flex-col items-center justify-center gap-2 text-emerald-300/80">
              <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
              <span className="font-bold text-xs">Loading {symbol} live chart...</span>
            </div>
          ) : hasBinancePair ? (
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden h-[360px] w-full">
              <GlobalTradingViewWidget key={symbol} symbol={symbol} />
            </div>
          ) : (
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  {TOP_TFS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTf(t.id)}
                      className={`px-3 py-1 rounded-md text-[11px] font-black transition ${
                        tf === t.id ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/70 hover:text-white"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                  <button type="button" onClick={() => setReloadTick((n) => n + 1)} className="p-1.5 rounded-md bg-[#08130e] text-emerald-300 hover:text-white">
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingChart ? "animate-spin" : ""}`} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {/* Price / MCap Toggle */}
                  {Number(coin.marketCap || coin.fdv || 0) > 0 && (
                    <div className="flex items-center bg-[#08130e] p-0.5 rounded-lg border border-emerald-900/60">
                      <button
                        type="button"
                        onClick={() => setUnitMode("price")}
                        className={`px-2 py-1 rounded text-[10px] font-bold ${unitMode === "price" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}
                      >
                        Price
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnitMode("mcap")}
                        className={`px-2 py-1 rounded text-[10px] font-bold ${unitMode === "mcap" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}
                      >
                        MCap
                      </button>
                    </div>
                  )}

                  {/* Candles / Area Toggle */}
                  <div className="flex items-center gap-1 bg-[#08130e] p-0.5 rounded-lg border border-emerald-900/60">
                    <button type="button" onClick={() => setChartType("candles")} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold ${chartType === "candles" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}>
                      <CandlestickChart className="w-3 h-3" /> Candles
                    </button>
                    <button type="button" onClick={() => setChartType("line")} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold ${chartType === "line" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"}`}>
                      <TrendingUp className="w-3 h-3" /> Area
                    </button>
                  </div>
                </div>
              </div>

              <div className="text-[10px] font-mono mb-1.5 flex flex-wrap items-center gap-2 min-h-[16px]">
                {activeCandle && !loadingChart ? (
                  <>
                    <span className="text-emerald-200/70">O <b className="text-white">{fmtVal(activeCandle.o)}</b></span>
                    <span className="text-emerald-200/70">H <b className="text-white">{fmtVal(activeCandle.h)}</b></span>
                    <span className="text-emerald-200/70">L <b className="text-white">{fmtVal(activeCandle.l)}</b></span>
                    <span className="text-emerald-200/70">C <b className={Number(barPct) >= 0 ? "text-emerald-400" : "text-red-400"}>{fmtVal(activeCandle.c)} ({Number(barPct) >= 0 ? "+" : ""}{barPct}%)</b></span>
                  </>
                ) : (
                  <span className="text-emerald-300/80">Loading {symbol} {tf.toUpperCase()} candles...</span>
                )}
              </div>

              {loadingChart ? (
                <div className="h-[310px] flex flex-col items-center justify-center gap-2 text-emerald-300/80">
                  <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                  <span className="font-bold text-xs">Loading {symbol} candlesticks...</span>
                </div>
              ) : (
                <InteractiveChartCanvas
                  key={`${mint}-${tf}-${unitMode}`}
                  bars={liveBars}
                  chartType={chartType}
                  up={up}
                  hoverIdx={hoverIdx}
                  setHoverIdx={setHoverIdx}
                  isMcap={unitMode === "mcap"}
                />
              )}

              {/* Intraday Scalping (1M / 5M / 15M) on the LEFT */}
              <div className="mt-2 pt-2 border-t border-emerald-900/50 flex items-center justify-start gap-2">
                <div className="flex items-center gap-1.5">
                  {SCALP_TFS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTf(t.id)}
                      className={`px-3 py-1 rounded-md text-[11px] font-black transition ${
                        tf === t.id
                          ? "bg-emerald-500 text-black shadow-sm shadow-emerald-500/30"
                          : "bg-[#08130e] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-bold text-emerald-200/60">Intraday Scalping</span>
              </div>
            </div>
          )}

          <TokenAlertBox coin={{ ...coin, priceUsd: livePrice }} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />

          <ChartFooterBar coin={coin} />
        </div>
      </div>
    </div>
  );
}
