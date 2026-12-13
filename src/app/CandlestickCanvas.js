"use client";

import React, { useEffect, useRef, useState } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle } from "lightweight-charts";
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

// Real decimal precision so sub-penny memecoin prices are never rounded into flat steps
function priceFormatFor(sample, isMcap) {
  if (isMcap) return { type: "price", precision: 0, minMove: 1 };
  const v = Math.abs(Number(sample) || 0);
  let precision = 2;
  if (v > 0 && v < 1) precision = Math.min(12, Math.max(4, Math.ceil(-Math.log10(v)) + 3));
  else if (v < 10) precision = 4;
  return { type: "price", precision, minMove: Number((1 / Math.pow(10, precision)).toFixed(precision)) };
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
  const intervalSec = Number(props.intervalSec || 60);
  const barsByTimeRef = useRef(new Map());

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
      height: 410,
      layout: {
        background: { type: ColorType.Solid, color: "#030806" },
        textColor: "#a7f3d0",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.07)" },
        horzLines: { color: "rgba(16, 185, 129, 0.07)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(167, 243, 208, 0.4)", width: 1, style: LineStyle.Dashed },
        horzLine: { color: "rgba(167, 243, 208, 0.4)", width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.22)",
        scaleMargins: { top: 0.1, bottom: 0.22 },
        autoScale: true,
      },
      timeScale: {
        borderColor: "rgba(16, 185, 129, 0.22)",
        timeVisible: true,
        secondsVisible: true,
        rightOffset: 8,
        barSpacing: 11,
        minBarSpacing: 4,
      },
      localization: {
        priceFormatter: (price) => fmtVal(price),
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#0ecb81",
      downColor: "#f6465d",
      borderUpColor: "#0ecb81",
      borderDownColor: "#f6465d",
      wickUpColor: "#0ecb81",
      wickDownColor: "#f6465d",
      priceLineVisible: true,
      priceLineWidth: 1,
      priceLineStyle: LineStyle.Dotted,
      lastValueVisible: true,
    });

    const areaSeries = chart.addAreaSeries({
      lineColor: "#0ecb81",
      topColor: "rgba(14, 203, 129, 0.28)",
      bottomColor: "rgba(14, 203, 129, 0.01)",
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

    // Works in both Candles and Line mode (hidden series report no data)
    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time) return;
      const bar = barsByTimeRef.current.get(param.time);
      if (bar) setOhlcReadout(bar);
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
      barsByTimeRef.current = new Map();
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
    barsByTimeRef.current = new Map(sorted.map((c) => [c.time, c]));

    const fmt = priceFormatFor(sorted.at(-1).close, mult !== 1);
    candleSeriesRef.current.applyOptions({ priceFormat: fmt });
    areaSeriesRef.current.applyOptions({ priceFormat: fmt });
    ema9Ref.current.applyOptions({ priceFormat: fmt });
    ema21Ref.current.applyOptions({ priceFormat: fmt });

    candleSeriesRef.current.setData(sorted);
    areaSeriesRef.current.setData(sorted.map((c) => ({ time: c.time, value: c.close })));
    volSeriesRef.current.setData(
      sorted.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? "rgba(14, 203, 129, 0.35)" : "rgba(246, 70, 93, 0.35)",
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
      if (sorted.length > 45) {
        chartRef.current.timeScale().setVisibleLogicalRange({
          from: sorted.length - 45,
          to: sorted.length + 3,
        });
      } else {
        chartRef.current.timeScale().fitContent();
      }
      didFitRef.current = true;
    }

    setOhlcReadout(sorted.at(-1));
  }, [candles, mult]);

  // Axis labels match the real interval: seconds only for sub-minute bars, dates for daily
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      timeScale: { timeVisible: intervalSec < 86400, secondsVisible: intervalSec < 60 },
    });
  }, [intervalSec]);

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

      <div className="relative w-full h-[410px] bg-[#030806] rounded-xl border border-emerald-950/80 overflow-hidden">
        {loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-xs text-emerald-300/75 bg-[#030806]/85">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading real-time TradingView candles...</span>
          </div>
        )}
        {!loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-emerald-300/60 pointer-events-none">
            <span>No real trade history yet - candles appear as soon as trades happen.</span>
          </div>
        )}
        <div ref={containerRef} className="w-full h-full" />
      </div>
    </div>
  );
}
