"use client";

import React, { useEffect, useRef } from "react";
import { createChart, ColorType, LineStyle } from "lightweight-charts";
import { formatExactPrice } from "./chartHelpers";

function calcEma(values, period) {
  const k = 2 / (period + 1);
  const out = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export default function InteractiveChartCanvas({ bars, chartType, up, setHoverIdx }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !Array.isArray(bars) || bars.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: 310,
      layout: {
        background: { type: ColorType.Solid, color: "#040a07" },
        textColor: "rgba(167, 243, 208, 0.78)",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.05)" },
        horzLines: { color: "rgba(16, 185, 129, 0.05)" },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.22)",
        scaleMargins: { top: 0.1, bottom: 0.24 },
      },
      timeScale: {
        borderColor: "rgba(16, 185, 129, 0.22)",
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 6,
        minBarSpacing: 3,
        rightOffset: 4,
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
      const rawT = b.t > 1e12 ? Math.floor(b.t / 1000) : b.t > 1e9 ? Math.floor(b.t) : 1700000000 + i * 60;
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

    const lineColor = up ? "#10b981" : "#f43f5e";
    const mainSeries =
      chartType === "line"
        ? chart.addAreaSeries({
            lineColor,
            topColor: up ? "rgba(16, 185, 129, 0.32)" : "rgba(244, 63, 94, 0.32)",
            bottomColor: "rgba(4, 10, 7, 0.0)",
            lineWidth: 2,
          })
        : chart.addCandlestickSeries({
            upColor: "#10b981",
            downColor: "#f43f5e",
            borderUpColor: "#34d399",
            borderDownColor: "#fb7185",
            wickUpColor: "#34d399",
            wickDownColor: "#fb7185",
          });

    mainSeries.setData(
      chartType === "line" ? unique.map((u) => ({ time: u.time, value: u.close })) : unique
    );

    const periodHigh = Math.max(...unique.map((u) => u.high));
    const periodLow = Math.min(...unique.map((u) => u.low));
    mainSeries.createPriceLine({
      price: periodHigh,
      color: "rgba(52, 211, 153, 0.4)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "HIGH",
    });
    mainSeries.createPriceLine({
      price: periodLow,
      color: "rgba(251, 113, 133, 0.4)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "LOW",
    });

    if (unique.length >= 12) {
      const closes = unique.map((u) => u.close);
      const ema9 = calcEma(closes, 9);
      const ema21 = calcEma(closes, 21);

      const s9 = chart.addLineSeries({ color: "rgba(250, 204, 21, 0.85)", lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });
      const s21 = chart.addLineSeries({ color: "rgba(56, 189, 248, 0.85)", lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });

      s9.setData(unique.map((u, idx) => ({ time: u.time, value: ema9[idx] })));
      s21.setData(unique.map((u, idx) => ({ time: u.time, value: ema21[idx] })));
    }

    if (unique.some((u) => u.volume > 0)) {
      const volSeries = chart.addHistogramSeries({
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volSeries.setData(
        unique.map((u) => ({
          time: u.time,
          value: u.volume,
          color: u.close >= u.open ? "rgba(16, 185, 129, 0.25)" : "rgba(244, 63, 94, 0.25)",
        }))
      );
    }

    // Show the latest ~85 sleek intraday candlesticks on initial zoom (or fitContent if fewer)
    if (unique.length > 85) {
      chart.timeScale().setVisibleLogicalRange({
        from: unique.length - 85,
        to: unique.length + 3,
      });
    } else {
      chart.timeScale().fitContent();
    }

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
      <div className="h-[310px] flex items-center justify-center text-[11px] text-emerald-300/75">
        Syncing live on-chain candlesticks...
      </div>
    );
  }

  return <div ref={containerRef} className="w-full h-[310px]" />;
}
