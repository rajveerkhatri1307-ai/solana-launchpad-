"use client";

import React, { useEffect, useRef } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle } from "lightweight-charts";
import { formatExactPrice } from "./chartHelpers";
import { cleanCandles, ema } from "./analyzerMath";
import { useTheme, chartTheme } from "./theme";

// Compact real-candle chart (candles or line, volume, EMA 9/21) for the Pro Hub grid.
// Draws only the candles it is given; nothing is interpolated.
const UP = "#0ecb81";
const DOWN = "#f6465d";

export default function MiniCandleChart({ candles, height = 220, mode = "candles", showEma = true }) {
  const el = useRef(null);
  const chart = useRef(null);
  const s = useRef({});
  const theme = useTheme();

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      width: el.current.clientWidth || 400,
      height,
      layout: { background: { type: ColorType.Solid, color: "#030806" }, textColor: "#a7f3d0", fontSize: 10, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", attributionLogo: false },
      grid: { vertLines: { color: "rgba(16,185,129,0.05)" }, horzLines: { color: "rgba(16,185,129,0.05)" } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "rgba(167,243,208,0.35)", style: LineStyle.Dashed }, horzLine: { color: "rgba(167,243,208,0.35)", style: LineStyle.Dashed } },
      rightPriceScale: { borderColor: "rgba(16,185,129,0.2)", scaleMargins: { top: 0.08, bottom: 0.22 } },
      timeScale: { borderColor: "rgba(16,185,129,0.2)", timeVisible: true, secondsVisible: false, rightOffset: 3 },
      localization: { priceFormatter: (p) => (p < 0 ? "" : formatExactPrice(p)) },
      handleScroll: { mouseWheel: false, pressedMouseMove: true },
      handleScale: { mouseWheel: false, pinch: true },
    });
    s.current.candle = c.addCandlestickSeries({ upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false, priceLineVisible: true });
    s.current.line = c.addAreaSeries({ lineColor: UP, topColor: "rgba(14,203,129,0.25)", bottomColor: "rgba(14,203,129,0)", lineWidth: 2, priceLineVisible: true });
    s.current.vol = c.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    s.current.e9 = c.addLineSeries({ color: "#38bdf8", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    s.current.e21 = c.addLineSeries({ color: "#f59e0b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    chart.current = c;
    c.applyOptions(chartTheme(document.documentElement.classList.contains("light")));
    const ro = new ResizeObserver(() => el.current && c.applyOptions({ width: el.current.clientWidth }));
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.remove();
      chart.current = null;
    };
  }, [height]);

  useEffect(() => {
    chart.current?.applyOptions(chartTheme(theme === "light"));
  }, [theme]);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const rows = cleanCandles(candles || []);
    const closes = rows.map((r) => r.close);
    const times = rows.map((r) => r.time);
    const up = rows.length > 1 ? rows.at(-1).close >= rows[0].open : true;
    s.current.candle.setData(mode === "candles" ? rows : []);
    s.current.line.applyOptions({
      lineColor: up ? UP : DOWN,
      topColor: up ? "rgba(14,203,129,0.25)" : "rgba(246,70,93,0.25)",
      bottomColor: up ? "rgba(14,203,129,0)" : "rgba(246,70,93,0)",
    });
    s.current.line.setData(mode === "line" ? rows.map((r) => ({ time: r.time, value: r.close })) : []);
    s.current.vol.setData(rows.map((r) => ({ time: r.time, value: r.volume || 0, color: r.close >= r.open ? "rgba(14,203,129,0.35)" : "rgba(246,70,93,0.35)" })));
    const line = (vals) => times.map((t, i) => (vals[i] == null || !Number.isFinite(vals[i]) ? { time: t } : { time: t, value: vals[i] }));
    s.current.e9.setData(showEma && rows.length >= 9 ? line(ema(closes, 9)) : []);
    s.current.e21.setData(showEma && rows.length >= 21 ? line(ema(closes, 21)) : []);
    if (rows.length) c.timeScale().fitContent();
  }, [candles, mode, showEma]);

  return <div ref={el} style={{ height }} className="w-full" />;
}
