"use client";

import React, { useEffect, useRef } from "react";
import { createChart, CandlestickSeries, AreaSeries, HistogramSeries, ColorType } from "lightweight-charts";
import { formatExactPrice } from "./chartHelpers";

export default function InteractiveChartCanvas({ bars, chartType, up, setHoverIdx }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !Array.isArray(bars) || bars.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: 290,
      layout: {
        background: { type: ColorType.Solid, color: "#040a07" },
        textColor: "rgba(167, 243, 208, 0.78)",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.08)" },
        horzLines: { color: "rgba(16, 185, 129, 0.08)" },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.25)",
        scaleMargins: { top: 0.1, bottom: 0.24 },
      },
      timeScale: {
        borderColor: "rgba(16, 185, 129, 0.25)",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "rgba(52, 211, 153, 0.45)", labelBackgroundColor: "#064e3b" },
        horzLine: { color: "rgba(52, 211, 153, 0.45)", labelBackgroundColor: "#064e3b" },
      },
      localization: {
        priceFormatter: (p) => formatExactPrice(p),
      },
    });

    const unique = [];
    let lastT = 0;
    bars.forEach((b, i) => {
      const rawT = b.t > 1e12 ? Math.floor(b.t / 1000) : b.t > 1e9 ? Math.floor(b.t) : 1700000000 + i * 900;
      const t = rawT <= lastT ? lastT + 60 : rawT;
      lastT = t;
      unique.push({
        time: t,
        open: Number(b.o),
        high: Number(b.h),
        low: Number(b.l),
        close: Number(b.c),
        volume: Number(b.v || 0),
      });
    });

    const lineColor = up ? "#22c55e" : "#ef4444";
    const mainSeries =
      chartType === "line"
        ? chart.addSeries(AreaSeries, {
            lineColor,
            topColor: up ? "rgba(34, 197, 94, 0.34)" : "rgba(239, 68, 68, 0.34)",
            bottomColor: "rgba(4, 10, 7, 0.0)",
            lineWidth: 2,
          })
        : chart.addSeries(CandlestickSeries, {
            upColor: "#22c55e",
            downColor: "#ef4444",
            borderUpColor: "#22c55e",
            borderDownColor: "#ef4444",
            wickUpColor: "#22c55e",
            wickDownColor: "#ef4444",
          });

    mainSeries.setData(
      chartType === "line" ? unique.map((u) => ({ time: u.time, value: u.close })) : unique
    );

    if (unique.some((u) => u.volume > 0)) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volSeries.setData(
        unique.map((u) => ({
          time: u.time,
          value: u.volume,
          color: u.close >= u.open ? "rgba(34, 197, 94, 0.28)" : "rgba(239, 68, 68, 0.28)",
        }))
      );
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!setHoverIdx) return;
      if (!param || !param.time) {
        setHoverIdx(-1);
        return;
      }
      setHoverIdx(unique.findIndex((u) => u.time === param.time));
    });

    const onResize = () => { if (el) chart.applyOptions({ width: el.clientWidth }); };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
    };
  }, [bars, chartType, up, setHoverIdx]);

  if (!Array.isArray(bars) || bars.length === 0) {
    return (
      <div className="h-[290px] flex flex-col items-center justify-center text-center px-4 text-[11px] text-emerald-300/75">
        <p className="font-bold">Waiting for on-chain OHLCV trade bars...</p>
        <p className="text-[10px] text-emerald-200/50 mt-1">Brand-new mints display live candles automatically as soon as trades execute.</p>
      </div>
    );
  }

  return <div ref={containerRef} className="w-full h-[290px]" />;
}
