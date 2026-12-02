"use client";

import React, { useEffect, useRef } from "react";
import { createChart, ColorType, CrosshairMode } from "lightweight-charts";

export default function InteractiveChartCanvas({ bars, chartType, up, setHoverIdx }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !Array.isArray(bars) || bars.length === 0) return;

    const samplePrice = Number(bars.at(-1)?.c || 1);
    const precision = samplePrice >= 100 ? 2 : samplePrice >= 1 ? 4 : samplePrice >= 0.001 ? 6 : 8;
    const minMove = Number((1 / Math.pow(10, precision)).toFixed(precision));

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 300,
      layout: {
        background: { type: ColorType.Solid, color: "#040a07" },
        textColor: "#a7f3d0",
        fontFamily: "monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.08)" },
        horzLines: { color: "rgba(16, 185, 129, 0.08)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.25)",
        autoScale: true,
      },
      timeScale: {
        borderColor: "rgba(16, 185, 129, 0.25)",
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        priceFormatter: (p) => "$" + Number(p).toFixed(precision),
      },
    });

    const uniqueMap = new Map();
    bars.forEach((b, idx) => {
      const ts = Number(b.t) > 1000000000 ? Number(b.t) : Math.floor(Date.now() / 1000) - (bars.length - idx) * 900;
      uniqueMap.set(ts, { ...b, time: ts });
    });
    const sorted = Array.from(uniqueMap.values()).sort((a, b) => a.time - b.time);

    let mainSeries;
    if (chartType === "line") {
      mainSeries = chart.addAreaSeries({
        lineColor: up ? "#10b981" : "#f43f5e",
        topColor: up ? "rgba(16, 185, 129, 0.35)" : "rgba(244, 63, 94, 0.35)",
        bottomColor: "rgba(4, 10, 7, 0.0)",
        lineWidth: 2,
        priceFormat: { type: "price", precision, minMove },
      });
      mainSeries.setData(sorted.map((b) => ({ time: b.time, value: b.c })));
    } else {
      mainSeries = chart.addCandlestickSeries({
        upColor: "#10b981",
        downColor: "#f43f5e",
        borderUpColor: "#10b981",
        borderDownColor: "#f43f5e",
        wickUpColor: "#10b981",
        wickDownColor: "#f43f5e",
        priceFormat: { type: "price", precision, minMove },
      });
      mainSeries.setData(sorted.map((b) => ({ time: b.time, open: b.o, high: b.h, low: b.l, close: b.c })));
    }

    const volSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volSeries.setData(
      sorted.map((b) => ({
        time: b.time,
        value: Number(b.v || 0),
        color: b.c >= b.o ? "rgba(16, 185, 129, 0.32)" : "rgba(244, 63, 94, 0.32)",
      }))
    );

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!setHoverIdx) return;
      if (!param || !param.time) {
        setHoverIdx(-1);
        return;
      }
      const found = bars.findIndex((b) => Number(b.t) === Number(param.time));
      setHoverIdx(found);
    });

    const onResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
    };
  }, [bars, chartType, up, setHoverIdx]);

  if (!Array.isArray(bars) || bars.length === 0) {
    return <div className="h-[300px] flex items-center justify-center text-emerald-300/60 text-xs">Loading live candlesticks...</div>;
  }

  return <div ref={containerRef} className="w-full h-[300px] rounded-lg overflow-hidden" />;
}
