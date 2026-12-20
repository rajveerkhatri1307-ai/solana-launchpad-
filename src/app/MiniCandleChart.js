"use client";

import React, { useEffect, useRef } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle } from "lightweight-charts";
import { smartPrice, localTick, localTime, priceFormatFor } from "./AnalyzerChart";
import { cleanCandles, ema } from "./analyzerMath";
import { useTheme, chartTheme } from "./theme";

// Compact real-candle chart (candles or line, volume, EMA 9/21) for the Pro Hub grid.
// Draws only the candles it is given; nothing is interpolated. Like the coin page's chart, candles
// keep a fixed ~8px spacing: a coin with few candles shows them at the right edge, never stretched.
const SPACING = 8;
const UP = "#0ecb81";
const DOWN = "#f6465d";

// `lines`: optional price lines [{ price, color, title, style }] (e.g. the AI Analyst's zones), kept in view
export default function MiniCandleChart({ candles, height = 220, mode = "candles", showEma = true, lines = null, spacing = SPACING }) {
  const el = useRef(null);
  const chart = useRef(null);
  const s = useRef({});
  const low = useRef(0); // no price labels under the lowest real price (the volume area)
  const plines = useRef([]);
  const extra = useRef(null); // price range the lines need, so the scale keeps them on screen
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
      timeScale: { borderColor: "rgba(16,185,129,0.2)", timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: SPACING, minBarSpacing: 2, tickMarkFormatter: localTick },
      localization: { priceFormatter: (p) => (p < 0 || p < low.current ? "" : smartPrice(p)), timeFormatter: localTime },
      handleScroll: { mouseWheel: false, pressedMouseMove: true },
      handleScale: { mouseWheel: false, pinch: true },
    });
    s.current.candle = c.addCandlestickSeries({ upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false, priceLineVisible: true, priceLineStyle: LineStyle.Dotted });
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
    if (rows.length) {
      const pf = priceFormatFor(rows.at(-1).close);
      s.current.candle.applyOptions({ priceFormat: pf });
      s.current.line.applyOptions({ priceFormat: pf });
      const lp = (lines || []).map((l) => Number(l.price)).filter((x) => Number.isFinite(x) && x > 0);
      low.current = Math.min(...rows.map((r) => r.low), ...lp) * 0.97;
      extra.current = lp.length ? { min: Math.min(...lp), max: Math.max(...lp) } : null;
      const keep = (orig) => {
        const r = orig();
        if (!r || !extra.current) return r;
        return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, extra.current.min), maxValue: Math.max(r.priceRange.maxValue, extra.current.max) } };
      };
      s.current.candle.applyOptions({ autoscaleInfoProvider: keep });
      s.current.line.applyOptions({ autoscaleInfoProvider: keep });
      for (const { ser, pl } of plines.current) {
        try {
          ser.removePriceLine(pl);
        } catch {}
      }
      const ser = mode === "line" ? s.current.line : s.current.candle;
      plines.current = (lines || [])
        .filter((l) => Number.isFinite(Number(l.price)) && l.price > 0)
        .map((l) => ({ ser, pl: ser.createPriceLine({ price: Number(l.price), color: l.color || "#a7f3d0", lineWidth: 1, lineStyle: l.style ?? LineStyle.Dashed, axisLabelVisible: true, title: l.title || "" }) }));
      // the latest candles at a fixed spacing, anchored to the right edge
      const n = rows.length;
      const w = el.current?.clientWidth || 400;
      const span = Math.max(20, Math.floor((w - 70) / spacing));
      c.timeScale().applyOptions({ barSpacing: spacing });
      c.timeScale().setVisibleLogicalRange({ from: n + 3 - span, to: n + 3 });
    }
  }, [candles, mode, showEma, lines, spacing]);

  return <div ref={el} style={{ height }} className="w-full" />;
}
