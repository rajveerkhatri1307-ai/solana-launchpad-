"use client";

// One chart of the Pro Hub's wall: real candles at the coin page's fixed spacing (few candles sit at the right edge,
// never stretched). A live price touches only the last candle; the crosshair can move on every chart of the wall at
// the same moment (`bus`); scrolling and zooming stay the visitor's.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle, PriceScaleMode } from "lightweight-charts";
import { smartPrice, localTick, localTime, priceFormatFor } from "../AnalyzerChart";
import { ema, bollinger, vwap, rsi, heikinAshi } from "../analyzerMath";
import { useTheme, chartTheme } from "../theme";
import { fmtPct } from "../pctFormat";
import { compact } from "../vizKit";
import { cv, cs } from "../currency";

const UP = "#0ecb81";
const DOWN = "#f6465d";
const SPACING = 7;

/** A wall's shared crosshair: one time for every chart. */
export function makeBus() {
  const subs = new Set();
  return { on: (f) => (subs.add(f), () => subs.delete(f)), emit: (from, time) => subs.forEach((f) => f(from, time)) };
}

export default function GridChart({ candles, height, type = "candles", show = {}, scale = "auto", bus = null }) {
  const el = useRef(null);
  const chart = useRef(null);
  const S = useRef({});
  const rowsRef = useRef([]);
  const drawn = useRef({ first: 0, n: 0, last: 0, look: "" });
  const low = useRef(0);
  const digits = useRef(2); // decimals this market really quotes ($61.20, not $61.2000)
  const me = useRef({});
  const theme = useTheme();
  const [at, setAt] = useState(null); // the candle under the crosshair
  const busRef = useRef(bus);
  busRef.current = bus;

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, fontSize: 10, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", attributionLogo: false },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { style: LineStyle.Dashed, labelVisible: true }, horzLine: { style: LineStyle.Dashed } },
      rightPriceScale: { scaleMargins: { top: 0.1, bottom: 0.2 } },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 3, barSpacing: SPACING, minBarSpacing: 1, tickMarkFormatter: localTick },
      localization: { priceFormatter: (p) => (p < 0 || p < low.current ? "" : cv(p) >= 1 && cv(p) < 1000 ? `${cs()}${cv(p).toFixed(digits.current)}` : smartPrice(p)), timeFormatter: localTime },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: true },
    });
    c.applyOptions(chartTheme(document.documentElement.classList.contains("light")));
    const thin = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, lineWidth: 1 };
    const s = S.current;
    s.main = c.addCandlestickSeries({ upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false, priceLineStyle: LineStyle.Dotted });
    s.line = c.addAreaSeries({ lineWidth: 2, priceLineStyle: LineStyle.Dotted });
    s.vol = c.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    s.e1 = c.addLineSeries({ ...thin, color: "#38bdf8" });
    s.e2 = c.addLineSeries({ ...thin, color: "#f59e0b" });
    s.e3 = c.addLineSeries({ ...thin, color: "#a78bfa" });
    s.bu = c.addLineSeries({ ...thin, color: "rgba(148,163,184,0.7)" });
    s.bl = c.addLineSeries({ ...thin, color: "rgba(148,163,184,0.7)" });
    s.vw = c.addLineSeries({ ...thin, color: "#e879f9" });
    s.rsi = c.addLineSeries({ ...thin, color: "#fbbf24", priceScaleId: "rsi", lastValueVisible: false });
    chart.current = c;
    const byTime = (t) => {
      const r = rowsRef.current;
      let a = 0;
      let b = r.length - 1;
      while (a < b) {
        const m = (a + b + 1) >> 1;
        if (r[m].time <= t) a = m;
        else b = m - 1;
      }
      return r[a] || null;
    };
    c.subscribeCrosshairMove((p) => {
      if (me.current.quiet) return;
      const row = p.time ? byTime(p.time) : null;
      setAt(row);
      busRef.current?.emit(me.current, p.time || null);
    });
    const off = busRef.current?.on((from, time) => {
      if (from === me.current || !chart.current) return;
      me.current.quiet = true;
      const row = time ? byTime(time) : null;
      const r = rowsRef.current;
      // a chart that has no candle at that moment shows none
      if (row && r.length && time >= r[0].time && time <= r[r.length - 1].time + 86400 * 2) {
        chart.current.setCrosshairPosition(row.close, row.time, s.shown || s.main);
        setAt(row);
      } else {
        chart.current.clearCrosshairPosition();
        setAt(null);
      }
      me.current.quiet = false;
    });
    return () => {
      off?.();
      c.remove();
      chart.current = null;
      drawn.current = { first: 0, n: 0, last: 0, look: "" };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bus]);

  useEffect(() => {
    chart.current?.applyOptions(chartTheme(theme === "light"));
  }, [theme]);
  useEffect(() => {
    const mode = scale === "log" ? PriceScaleMode.Logarithmic : scale === "pct" ? PriceScaleMode.Percentage : PriceScaleMode.Normal;
    chart.current?.priceScale("right").applyOptions({ mode });
  }, [scale, bus]);

  const look = `${type}:${Object.entries(show).filter((x) => x[1]).map((x) => x[0]).join(",")}`;
  useEffect(() => {
    const c = chart.current;
    const s = S.current;
    const rows = candles || [];
    rowsRef.current = rows;
    if (!c) return;
    const n = rows.length;
    const d = drawn.current;
    const last = rows[n - 1];
    const candle = type === "candles" || type === "heikin";
    s.shown = candle ? s.main : s.line;
    const volBar = (r) => ({ time: r.time, value: r.volume || 0, color: r.close >= r.open ? "rgba(14,203,129,0.3)" : "rgba(246,70,93,0.3)" });
    // the same chart with a newer price: only its last candle moves
    if (n && d.look === look && d.first === rows[0].time && d.n && n >= d.n && n - d.n <= 1 && type !== "heikin") {
      const from = Math.max(0, d.n - 1);
      for (let i = from; i < n; i++) {
        if (candle) s.main.update(rows[i]);
        else s.line.update({ time: rows[i].time, value: rows[i].close });
        if (show.volume) s.vol.update(volBar(rows[i]));
      }
      d.n = n;
      return;
    }
    const shown = type === "heikin" ? heikinAshi(rows) : rows;
    const closes = rows.map((r) => r.close);
    const ser = (v) => rows.map((r, i) => (v[i] == null || !Number.isFinite(v[i]) ? { time: r.time } : { time: r.time, value: v[i] }));
    s.main.setData(candle ? shown : []);
    const up = n > 1 ? last.close >= rows[0].open : true;
    const col = up ? UP : DOWN;
    s.line.applyOptions({ lineColor: col, topColor: type === "area" ? (up ? "rgba(14,203,129,0.22)" : "rgba(246,70,93,0.22)") : "transparent", bottomColor: "transparent" });
    s.line.setData(candle ? [] : rows.map((r) => ({ time: r.time, value: r.close })));
    s.vol.setData(show.volume ? rows.map(volBar) : []);
    s.e1.setData(show.ema && n >= 9 ? ser(ema(closes, 9)) : []);
    s.e2.setData(show.ema && n >= 21 ? ser(ema(closes, 21)) : []);
    s.e3.setData(show.ema && n >= 50 ? ser(ema(closes, 50)) : []);
    const bb = show.bands && n >= 20 ? bollinger(closes) : null;
    s.bu.setData(bb ? ser(bb.upper) : []);
    s.bl.setData(bb ? ser(bb.lower) : []);
    s.vw.setData(show.vwap && n > 1 ? ser(vwap(rows)) : []);
    s.rsi.setData(show.rsi && n >= 15 ? ser(rsi(closes)) : []);
    c.priceScale("rsi").applyOptions({ scaleMargins: { top: 0.8, bottom: 0.02 }, visible: false });
    c.priceScale("right").applyOptions({ scaleMargins: { top: 0.1, bottom: show.rsi ? 0.26 : show.volume ? 0.2 : 0.08 } });
    if (n) {
      const pf = priceFormatFor(last.close);
      digits.current = Math.min(4, Math.max(2, ...rows.slice(-60).map((r) => (String(r.close).split(".")[1] || "").length)));
      s.main.applyOptions({ priceFormat: pf });
      s.line.applyOptions({ priceFormat: pf });
      low.current = Math.min(...rows.slice(-400).map((r) => r.low)) * 0.9;
      if (d.first !== rows[0].time || d.look.split(":")[0] !== type || !d.n) {
        const span = Math.max(20, Math.floor(((el.current?.clientWidth || 400) - 62) / SPACING));
        c.timeScale().setVisibleLogicalRange({ from: n + 2 - span, to: n + 2 });
      }
    }
    drawn.current = { first: n ? rows[0].time : 0, n, look };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, look, bus]);

  const row = at || (candles?.length ? candles[candles.length - 1] : null);
  const move = row && row.open > 0 ? (row.close / row.open - 1) * 100 : null;
  const rsiNow = useMemo(() => (show.rsi && candles?.length >= 15 ? rsi(candles.map((c) => c.close)).at(-1) : null), [candles, show.rsi]);
  return (
    <div className="relative w-full" style={{ height }}>
      <div ref={el} className="absolute inset-0" />
      {row && (
        <div className="pointer-events-none absolute left-1.5 top-1 z-10 flex flex-wrap gap-x-2 text-[10.5px] font-mono text-emerald-100/75 tabular-nums">
          <span>O {smartPrice(row.open)}</span>
          <span>H {smartPrice(row.high)}</span>
          <span>L {smartPrice(row.low)}</span>
          <span>C {smartPrice(row.close)}</span>
          <span className={move >= 0 ? "text-emerald-400" : "text-red-400"}>{fmtPct(move)}</span>
          {show.volume && row.volume > 0 && <span>Vol ${compact(row.volume)}</span>}
          {rsiNow != null && <span>RSI {rsiNow.toFixed(0)}</span>}
        </div>
      )}
    </div>
  );
}
