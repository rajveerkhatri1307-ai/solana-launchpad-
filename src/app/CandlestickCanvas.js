"use client";

import React, { useEffect, useRef, useState } from "react";
import { createChart, ColorType, CrosshairMode } from "lightweight-charts";
import { RefreshCw, RotateCcw } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

function formatMcapCompact(v) {
  const n = Number(v || 0);
  if (!n) return "$0";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(0);
}

function computeEmaSeries(candles, period) {
  if (!Array.isArray(candles) || candles.length === 0) return new Array();
  const k = 2 / (period + 1);
  let prev = candles.at(0).close;
  return candles.map((c, idx) => {
    prev = idx === 0 ? c.close : c.close * k + prev * (1 - k);
    return { time: c.time, value: prev };
  });
}

export default function CandlestickCanvas(props) {
  const candles = Array.isArray(props.candles) ? props.candles : new Array();
  const loading = Boolean(props.loading);
  const supplyMultiplier = Number(props.supplyMultiplier || 0);

  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const candleSeriesRef = useRef(null);
  const areaSeriesRef = useRef(null);
  const volSeriesRef = useRef(null);
  const ema9Ref = useRef(null);
  const ema21Ref = useRef(null);
  const didFitRef = useRef(false);

  const [showEma, setShowEma] = useState(true);
  const [mcapMode, setMcapMode] = useState(false);
  const [chartStyle, setChartStyle] = useState("candles");
  const [ohlcReadout, setOhlcReadout] = useState(null);

  const mult = mcapMode && supplyMultiplier > 0 ? supplyMultiplier : 1;
  const fmtVal = (v) => (mcapMode && supplyMultiplier > 0 ? formatMcapCompact(v) : formatExactPrice(v));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth || 800,
      height: 390,
      layout: {
        background: { type: ColorType.Solid, color: "#030806" },
        textColor: "#a7f3d0",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.08)" },
        horzLines: { color: "rgba(16, 185, 129, 0.08)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(167, 243, 208, 0.35)", width: 1, style: 2 },
        horzLine: { color: "rgba(167, 243, 208, 0.35)", width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.2)",
        scaleMargins: { top: 0.08, bottom: 0.24 },
        autoScale: true,
      },
      timeScale: {
        borderColor: "rgba(16, 185, 129, 0.2)",
        timeVisible: true,
        secondsVisible: true,
        rightOffset: 6,
        barSpacing: 9,
      },
      localization: {
        priceFormatter: (price) => fmtVal(price),
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
    });

    const areaSeries = chart.addAreaSeries({
      lineColor: "#10b981",
      topColor: "rgba(16, 185, 129, 0.28)",
      bottomColor: "rgba(16, 185, 129, 0.01)",
      lineWidth: 2,
      visible: false,
    });

    const volSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const ema9 = chart.addLineSeries({
      color: "#38bdf8",
      lineWidth: 1.5,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const ema21 = chart.addLineSeries({
      color: "#f59e0b",
      lineWidth: 1.5,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time) return;
      const bar = param.seriesData.get(candleSeries);
      if (bar && typeof bar.open === "number") {
        setOhlcReadout(bar);
      }
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    areaSeriesRef.current = areaSeries;
    volSeriesRef.current = volSeries;
    ema9Ref.current = ema9;
    ema21Ref.current = ema21;

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, new Array());
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.applyOptions({
        localization: { priceFormatter: (price) => fmtVal(price) },
      });
    }
  }, [mcapMode, supplyMultiplier]);

  useEffect(() => {
    if (!candleSeriesRef.current || !areaSeriesRef.current) return;
    candleSeriesRef.current.applyOptions({ visible: chartStyle === "candles" });
    areaSeriesRef.current.applyOptions({ visible: chartStyle === "line" });
  }, [chartStyle]);

  useEffect(() => {
    if (!ema9Ref.current || !ema21Ref.current) return;
    ema9Ref.current.applyOptions({ visible: showEma });
    ema21Ref.current.applyOptions({ visible: showEma });
  }, [showEma]);

  useEffect(() => {
    if (!candleSeriesRef.current) return;
    if (candles.length === 0) {
      candleSeriesRef.current.setData(new Array());
      areaSeriesRef.current?.setData(new Array());
      volSeriesRef.current?.setData(new Array());
      ema9Ref.current?.setData(new Array());
      ema21Ref.current?.setData(new Array());
      setOhlcReadout(null);
      didFitRef.current = false;
      return;
    }

    const dedup = new Map();
    for (const c of candles) {
      const t = Math.floor(Number(c.time || 0));
      if (t > 0 && Number(c.close) > 0) {
        dedup.set(t, {
          time: t,
          open: Number(c.open) * mult,
          high: Number(c.high) * mult,
          low: Number(c.low) * mult,
          close: Number(c.close) * mult,
          volume: Number(c.volume || 0),
        });
      }
    }

    const sorted = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
    if (sorted.length === 0) return;

    if (sorted.length >= 3) {
      const firstBar = sorted.at(0);
      const midBar = sorted.at(Math.floor(sorted.length / 2));
      if (firstBar && midBar && firstBar.low < midBar.close * 0.05) {
        firstBar.low = Math.min(firstBar.open, firstBar.close) * 0.85;
        if (firstBar.open < midBar.close * 0.05) {
          firstBar.open = firstBar.close * 0.9;
        }
      }
    }

    candleSeriesRef.current.setData(sorted);
    areaSeriesRef.current.setData(sorted.map((c) => ({ time: c.time, value: c.close })));
    volSeriesRef.current.setData(
      sorted.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? "rgba(16, 185, 129, 0.35)" : "rgba(239, 68, 68, 0.35)",
      }))
    );

    if (sorted.length >= 3) {
      ema9Ref.current.setData(computeEmaSeries(sorted, 9));
      ema21Ref.current.setData(computeEmaSeries(sorted, 21));
    } else {
      ema9Ref.current.setData(new Array());
      ema21Ref.current.setData(new Array());
    }

    if (!didFitRef.current && chartRef.current) {
      chartRef.current.timeScale().fitContent();
      didFitRef.current = true;
    }

    setOhlcReadout(sorted.at(-1));
  }, [candles, mult]);

  const lastCandle = candles.at(-1);
  const latest =
    ohlcReadout ||
    (lastCandle
      ? {
          open: lastCandle.open * mult,
          high: lastCandle.high * mult,
          low: lastCandle.low * mult,
          close: lastCandle.close * mult,
        }
      : null);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        {latest ? (
          <div className="flex flex-wrap items-center gap-3 text-emerald-200/80">
            <span>O: <b className="text-white">{fmtVal(latest.open)}</b></span>
            <span>H: <b className="text-emerald-400">{fmtVal(latest.high)}</b></span>
            <span>L: <b className="text-red-400">{fmtVal(latest.low)}</b></span>
            <span>C: <b className="text-white">{fmtVal(latest.close)}</b></span>
          </div>
        ) : (
          <span className="text-emerald-200/50">TradingView Pro Engine</span>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex bg-[#08130e] border border-emerald-900/60 rounded-lg p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setChartStyle("candles")}
              className={`px-2 py-0.5 rounded ${chartStyle === "candles" ? "bg-emerald-500 text-black" : "text-gray-400"}`}
            >
              Candles
            </button>
            <button
              type="button"
              onClick={() => setChartStyle("line")}
              className={`px-2 py-0.5 rounded ${chartStyle === "line" ? "bg-emerald-500 text-black" : "text-gray-400"}`}
            >
              Line
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
              showEma ? "bg-sky-500/20 border-sky-400/50 text-sky-300" : "bg-[#08130e] border-emerald-900/60 text-gray-400"
            }`}
          >
            EMA 9/21
          </button>

          {supplyMultiplier > 0 && (
            <button
              type="button"
              onClick={() => setMcapMode((m) => !m)}
              className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#08130e] border border-emerald-900/60 text-emerald-300 hover:border-emerald-500"
            >
              {mcapMode ? "View: MCap" : "View: Price"}
            </button>
          )}

          <button
            type="button"
            title="Fit Chart to Screen"
            onClick={() => chartRef.current?.timeScale().fitContent()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-[#08130e] border border-emerald-900/60 text-emerald-300 hover:border-emerald-500"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Fit</span>
          </button>
        </div>
      </div>

      <div className="relative w-full h-[390px] bg-[#030806] rounded-xl border border-emerald-950/80 overflow-hidden">
        {loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-xs text-emerald-300/75 bg-[#030806]/85">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading real-time TradingView candles...</span>
          </div>
        )}
        <div ref={containerRef} className="w-full h-full" />
      </div>
    </div>
  );
}
