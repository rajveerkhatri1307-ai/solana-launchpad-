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
