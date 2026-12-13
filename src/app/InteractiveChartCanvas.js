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

function calcVwap(bars) {
  let cumPv = 0;
  let cumVol = 0;
  return bars.map((b) => {
    const typical = (b.high + b.low + b.close) / 3;
    const v = b.volume > 0 ? b.volume : 1;
    cumPv += typical * v;
    cumVol += v;
    return cumPv / cumVol;
  });
}

export default function InteractiveChartCanvas({ bars, chartType, up, setHoverIdx, isMcap = false }) {
  const containerRef = useRef(null);
  const chartApiRef = useRef(null);
  const countRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !Array.isArray(bars) || bars.length === 0) return;

    const fmtAxis = (val) => {
      if (isMcap) {
        if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
        if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
        if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
        return "$" + val.toFixed(0);
      }
      return formatExactPrice(val);
    };

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: 310,
      layout: {
        background: { type: ColorType.Solid, color: "#040a07" },
        textColor: "rgba(167, 243, 208, 0.8)",
        fontSize: 10,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(16, 185, 129, 0.05)" },
        horzLines: { color: "rgba(16, 185, 129, 0.05)" },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 185, 129, 0.22)",
        scaleMargins: { top: 0.12, bottom: 0.24 },
      },
      timeScale: {
        borderColor: "rgba(16, 185, 129, 0.22)",
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 6.5,
        minBarSpacing: 3,
        rightOffset: 5,
      },
      crosshair: {
        vertLine: { color: "rgba(52, 211, 153, 0.45)", labelBackgroundColor: "#064e3b" },
        horzLine: { color: "rgba(52, 211, 153, 0.45)", labelBackgroundColor: "#064e3b" },
      },
      localization: {
        priceFormatter: fmtAxis,
      },
    });

    chartApiRef.current = chart;

    // Real bars only: drop rows without a valid timestamp/price instead of inventing them
    const byTime = new Map();
    bars.forEach((b) => {
      const t = b.t > 1e12 ? Math.floor(b.t / 1000) : Math.floor(Number(b.t || 0));
      const o = Number(b.o), h = Number(b.h), l = Number(b.l), c = Number(b.c);
      if (!(t > 1e9) || !(o > 0) || !(h > 0) || !(l > 0) || !(c > 0)) return;
      byTime.set(t, {
        time: t,
        open: o,
        high: Math.max(o, h, l, c),
        low: Math.min(o, h, l, c),
        close: c,
        volume: Number(b.v || 0),
      });
    });
    const unique = Array.from(byTime.values()).sort((a, b) => a.time - b.time);

    countRef.current = unique.length;

    const samplePrice = unique.at(-1)?.close || 1;
    const minMove = isMcap
      ? 1
      : samplePrice >= 1
      ? 0.0001
      : samplePrice >= 0.0001
      ? 0.000001
      : 0.000000001;
    const precision = isMcap ? 0 : samplePrice >= 1 ? 4 : samplePrice >= 0.0001 ? 6 : 9;

    const lineColor = up ? "#10b981" : "#f43f5e";
    const mainSeries =
      chartType === "line"
        ? chart.addAreaSeries({
            lineColor,
            topColor: up ? "rgba(16, 185, 129, 0.32)" : "rgba(244, 63, 94, 0.32)",
            bottomColor: "rgba(4, 10, 7, 0.0)",
            lineWidth: 2,
            priceFormat: { type: "price", precision, minMove },
          })
        : chart.addCandlestickSeries({
            upColor: "#10b981",
            downColor: "#f43f5e",
            borderUpColor: "#34d399",
            borderDownColor: "#fb7185",
            wickUpColor: "#34d399",
            wickDownColor: "#fb7185",
            priceFormat: { type: "price", precision, minMove },
          });

    mainSeries.setData(
      chartType === "line" ? unique.map((u) => ({ time: u.time, value: u.close })) : unique
    );

    const periodHigh = Math.max(...unique.map((u) => u.high));
    const periodLow = Math.min(...unique.map((u) => u.low));
    mainSeries.createPriceLine({
      price: periodHigh,
      color: "rgba(52, 211, 153, 0.45)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "HIGH",
    });
    mainSeries.createPriceLine({
      price: periodLow,
      color: "rgba(251, 113, 133, 0.45)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "LOW",
    });

    if (unique.length >= 12) {
      const closes = unique.map((u) => u.close);
      const ema9 = calcEma(closes, 9);
      const ema21 = calcEma(closes, 21);
      const vwap = calcVwap(unique);

      const s9 = chart.addLineSeries({
        color: "rgba(250, 204, 21, 0.85)",
        lineWidth: 1.2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      const s21 = chart.addLineSeries({
        color: "rgba(56, 189, 248, 0.85)",
        lineWidth: 1.2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      const sVwap = chart.addLineSeries({
        color: "rgba(192, 132, 252, 0.9)",
        lineWidth: 1.3,
        lineStyle: LineStyle.Dotted,
        priceLineVisible: false,
        lastValueVisible: false,
      });

      s9.setData(unique.map((u, idx) => ({ time: u.time, value: ema9[idx] })));
      s21.setData(unique.map((u, idx) => ({ time: u.time, value: ema21[idx] })));
      sVwap.setData(unique.map((u, idx) => ({ time: u.time, value: vwap[idx] })));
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

    if (unique.length > 85) {
      chart.timeScale().setVisibleLogicalRange({
        from: unique.length - 85,
        to: unique.length + 4,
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

    const onResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
      chartApiRef.current = null;
    };
  }, [bars, chartType, up, setHoverIdx, isMcap]);

  const resetZoom = () => {
    const chart = chartApiRef.current;
    const total = countRef.current;
    if (!chart || !total) return;
    if (total > 85) {
      chart.timeScale().setVisibleLogicalRange({ from: total - 85, to: total + 4 });
    } else {
      chart.timeScale().fitContent();
    }
  };

  if (!Array.isArray(bars) || bars.length === 0) {
    return (
      <div className="h-[310px] flex items-center justify-center text-[11px] text-emerald-300/75">
        No historical pool candles indexed yet for this pair.
      </div>
    );
  }

  return (
    <div className="relative w-full h-[310px]" onDoubleClick={resetZoom}>
      {/* Compact Indicator Legend + 1-Tap Zoom Reset */}
      <div className="absolute top-1.5 left-2 z-10 flex items-center gap-2 text-[9px] font-bold pointer-events-auto">
        <span className="text-yellow-400">● EMA 9</span>
        <span className="text-sky-400">● EMA 21</span>
        <span className="text-purple-400">● VWAP</span>
        <button
          type="button"
          onClick={resetZoom}
          className="px-1.5 py-0.5 rounded bg-[#08130e]/90 border border-emerald-800/70 text-emerald-300 hover:text-white transition"
        >
          Reset Zoom
        </button>
      </div>
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
