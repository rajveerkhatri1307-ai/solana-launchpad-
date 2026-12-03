"use client";

import React, { useEffect, useRef } from "react";
import { createChart, CandlestickSeries, AreaSeries, ColorType } from "lightweight-charts";
import { formatExactPrice } from "./chartHelpers";

export default function InteractiveChartCanvas({ bars, chartType, up, setHoverIdx }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !Array.isArray(bars) || bars.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: 270,
      layout: {
        background: { type: ColorType.Solid, color: "#040a07" },
        textColor: "rgba(167, 243, 208, 0.75)",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.08)" },
        horzLines: { color: "rgba(16, 185, 129, 0.08)" },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.25)",
        scaleMargins: { top: 0.12, bottom: 0.12 },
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

    const formatted = bars.map((b, i) => ({
      time: b.t > 1e12 ? Math.floor(b.t / 1000) : b.t > 1e9 ? Math.floor(b.t) : 1700000000 + i * 900,
      open: Number(b.o),
      high: Number(b.h),
      low: Number(b.l),
      close: Number(b.c),
    }));

    // Ensure strictly ascending unique timestamps for lightweight-charts
    const unique = [];
    let lastT = 0;
    formatted.forEach((item) => {
      const t = item.time <= lastT ? lastT + 60 : item.time;
      lastT = t;
      unique.push({ ...item, time: t });
    });

    const lineColor = up ? "#22c55e" : "#ef4444";
    const series =
      chartType === "line"
        ? chart.addSeries(AreaSeries, {
            lineColor,
            topColor: up ? "rgba(34, 197, 94, 0.32)" : "rgba(239, 68, 68, 0.32)",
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

    series.setData(
      chartType === "line"
        ? unique.map((u) => ({ time: u.time, value: u.close }))
        : unique
    );
    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!setHoverIdx) return;
      if (!param || !param.time) {
        setHoverIdx(-1);
        return;
      }
      const idx = unique.findIndex((u) => u.time === param.time);
      setHoverIdx(idx);
    });

    const handleResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
    };
  }, [bars, chartType, up, setHoverIdx]);

  if (!Array.isArray(bars) || bars.length === 0) {
    return (
      <div className="h-[270px] flex items-center justify-center text-[11px] text-emerald-300/70">
        Loading live candlesticks...
      </div>
    );
  }

  return <div ref={containerRef} className="w-full h-[270px]" />;
}
