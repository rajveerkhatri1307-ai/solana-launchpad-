"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle } from "lightweight-charts";
import { RefreshCw, RotateCcw, PencilRuler } from "lucide-react";
import { DrawToolbar, DrawingLayer, useDrawings } from "./ChartDrawings";
import { formatExactPrice } from "./chartHelpers";
import { cleanCandles, ema, bollinger, vwap, rsi, macd, keyLevels } from "./analyzerMath";
import { useTheme, chartTheme } from "./theme";

// Pro chart for the Coin Analyzer: real candles with volume, EMA 9/21/50, Bollinger Bands,
// VWAP, support/resistance from real swing points, and synced RSI and MACD panes.

const UP = "#0ecb81";
const DOWN = "#f6465d";
const SCALE_W = 92;

function compact(v) {
  const n = Number(v || 0);
  if (!n) return "$0";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(0);
}

function priceFormatFor(sample, isMcap) {
  if (isMcap) return { type: "price", precision: 0, minMove: 1 };
  const v = Math.abs(Number(sample) || 0);
  let precision = 2;
  if (v > 0 && v < 1) precision = Math.min(12, Math.max(4, Math.ceil(-Math.log10(v)) + 3));
  else if (v < 10) precision = 4;
  return { type: "price", precision, minMove: Number((1 / Math.pow(10, precision)).toFixed(precision)) };
}

const baseOptions = (el, height, fmt) => ({
  width: el.clientWidth || 800,
  height,
  layout: {
    background: { type: ColorType.Solid, color: "#030806" },
    textColor: "#a7f3d0",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSize: 11,
  },
  grid: { vertLines: { color: "rgba(16,185,129,0.06)" }, horzLines: { color: "rgba(16,185,129,0.06)" } },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: "rgba(167,243,208,0.4)", width: 1, style: LineStyle.Dashed },
    horzLine: { color: "rgba(167,243,208,0.4)", width: 1, style: LineStyle.Dashed },
  },
  rightPriceScale: { borderColor: "rgba(16,185,129,0.22)", minimumWidth: SCALE_W },
  timeScale: { borderColor: "rgba(16,185,129,0.22)", timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 9, minBarSpacing: 2 },
  localization: fmt ? { priceFormatter: fmt } : undefined,
});

const toLine = (times, vals) => times.map((t, i) => (vals[i] == null || !Number.isFinite(vals[i]) ? { time: t } : { time: t, value: vals[i] }));

const OVERLAYS = [
  { id: "ema9", label: "EMA 9", color: "#38bdf8" },
  { id: "ema21", label: "EMA 21", color: "#f59e0b" },
  { id: "ema50", label: "EMA 50", color: "#c084fc" },
  { id: "bb", label: "Bollinger", color: "#94a3b8" },
  { id: "vwap", label: "VWAP", color: "#f472b6" },
  { id: "levels", label: "S/R levels", color: "#facc15" },
  { id: "vol", label: "Volume", color: "#34d399" },
];

export default function AnalyzerChart({ candles: rawCandles, loading, supplyMultiplier = 0, intervalSec = 60, showPanes = false, emptyText = "", storageKey = "" }) {
  const [style, setStyle] = useState("candles");
  const [mcapMode, setMcapMode] = useState(false);
  const [on, setOn] = useState({ ema9: false, ema21: false, ema50: false, bb: false, vwap: false, levels: false, vol: true });
  const [indOpen, setIndOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [tool, setTool] = useState("cursor");
  const [magnet, setMagnet] = useState(false);
  const [hideDrawings, setHideDrawings] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  useEffect(() => {
    if (window.innerWidth >= 768) setDrawOpen(true);
  }, []);
  const drawState = useDrawings(storageKey);
  const styleRef = useRef("candles");
  const [panes, setPanes] = useState({ rsi: showPanes, macd: showPanes });
  const [readout, setReadout] = useState(null);

  styleRef.current = style;
  const mult = mcapMode && supplyMultiplier > 0 ? supplyMultiplier : 1;
  const fmtVal = (v) => (mult !== 1 ? compact(v) : formatExactPrice(v));
  const fmtRef = useRef(fmtVal);
  fmtRef.current = fmtVal;

  const candles = useMemo(
    () => cleanCandles(rawCandles).map((c) => ({ ...c, open: c.open * mult, high: c.high * mult, low: c.low * mult, close: c.close * mult })),
    [rawCandles, mult]
  );
  const byTime = useMemo(() => new Map(candles.map((c) => [c.time, c])), [candles]);
  const byTimeRef = useRef(byTime);
  byTimeRef.current = byTime;

  const mainEl = useRef(null), rsiEl = useRef(null), macdEl = useRef(null);
  const charts = useRef({});
  const theme = useTheme();
  const s = useRef({});
  const levelLines = useRef([]);
  const fitted = useRef(0); // bar count when the view was last fitted (0 = never)

  const mainH = 420;

  // Create charts once
  useEffect(() => {
    const fmt = (p) => (p < 0 ? "" : fmtRef.current(p)); // space kept for volume bars sits below $0
    const main = createChart(mainEl.current, { ...baseOptions(mainEl.current, mainH, fmt), rightPriceScale: { borderColor: "rgba(16,185,129,0.22)", minimumWidth: SCALE_W, scaleMargins: { top: 0.08, bottom: 0.2 } } });
    const r = createChart(rsiEl.current, baseOptions(rsiEl.current, 110));
    const m = createChart(macdEl.current, baseOptions(macdEl.current, 120));
    charts.current = { main, rsi: r, macd: m };
    {
      const t = chartTheme(document.documentElement.classList.contains("light"));
      [main, r, m].forEach((c) => c.applyOptions({ ...t, rightPriceScale: { ...t.rightPriceScale }, timeScale: { ...t.timeScale } }));
    }

    s.current.candle = main.addCandlestickSeries({ upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, priceLineStyle: LineStyle.Dotted });
    s.current.area = main.addAreaSeries({ lineColor: UP, topColor: "rgba(14,203,129,0.28)", bottomColor: "rgba(14,203,129,0.01)", lineWidth: 2, visible: false });
    s.current.vol = main.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    main.priceScale("vol").applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
    const line = (color, extra = {}) => main.addLineSeries({ color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra });
    s.current.ema9 = line("#38bdf8");
    s.current.ema21 = line("#f59e0b");
    s.current.ema50 = line("#c084fc");
    s.current.bbU = line("rgba(148,163,184,0.7)", { lineWidth: 1 });
    s.current.bbM = line("rgba(148,163,184,0.45)", { lineWidth: 1, lineStyle: LineStyle.Dashed });
    s.current.bbL = line("rgba(148,163,184,0.7)", { lineWidth: 1 });
    s.current.vwap = line("#f472b6", { lineWidth: 2, lineStyle: LineStyle.Dotted });

    s.current.rsi = r.addLineSeries({ color: "#a78bfa", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: "price", precision: 1, minMove: 0.1 } });
    s.current.rsi.createPriceLine({ price: 70, color: "rgba(246,70,93,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    s.current.rsi.createPriceLine({ price: 30, color: "rgba(14,203,129,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    r.priceScale("right").applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

    s.current.hist = m.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
    s.current.macd = m.addLineSeries({ color: "#38bdf8", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
    s.current.sig = m.addLineSeries({ color: "#f59e0b", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });

    // Keep the three panes scrolled and zoomed together
    const all = [main, r, m];
    let syncing = false;
    all.forEach((c) =>
      c.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (syncing || !range) return;
        syncing = true;
        all.forEach((o) => o !== c && o.timeScale().setVisibleLogicalRange(range));
        syncing = false;
      })
    );
    const onMove = (param) => {
      if (!param?.time) return setReadout(null);
      const bar = byTimeRef.current.get(param.time);
      if (bar) setReadout(bar);
    };
    all.forEach((c) => c.subscribeCrosshairMove(onMove));
    setReady(true);

    const resize = () => {
      const w = mainEl.current?.clientWidth;
      if (w) all.forEach((c) => c.applyOptions({ width: w }));
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(mainEl.current);
    window.addEventListener("resize", resize);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", resize);
      all.forEach((c) => c.remove());
      charts.current = {};
      s.current = {};
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = chartTheme(theme === "light");
    Object.values(charts.current).forEach((c) => c?.applyOptions?.(t));
  }, [theme]);

  useEffect(() => {
    charts.current.main?.applyOptions({ height: mainH });
  }, [mainH]);

  useEffect(() => {
    charts.current.main?.applyOptions({ localization: { priceFormatter: (p) => (p < 0 ? "" : fmtRef.current(p)) } });
  }, [mult]);

  // Only the bottom pane shows the time axis
  useEffect(() => {
    const { main, rsi: r, macd: m } = charts.current;
    if (!main) return;
    const tv = { timeVisible: intervalSec < 86400, secondsVisible: intervalSec < 60 };
    main.applyOptions({ timeScale: { ...tv, visible: !panes.rsi && !panes.macd } });
    r.applyOptions({ timeScale: { ...tv, visible: panes.rsi && !panes.macd } });
    m.applyOptions({ timeScale: { ...tv, visible: panes.macd } });
  }, [panes, intervalSec]);

  useEffect(() => {
    const x = s.current;
    if (!x.candle) return;
    x.candle.applyOptions({ visible: style === "candles" });
    x.area.applyOptions({ visible: style === "line" });
    x.vol.applyOptions({ visible: on.vol });
    x.ema9.applyOptions({ visible: on.ema9 });
    x.ema21.applyOptions({ visible: on.ema21 });
    x.ema50.applyOptions({ visible: on.ema50 });
    [x.bbU, x.bbM, x.bbL].forEach((l) => l.applyOptions({ visible: on.bb }));
    x.vwap.applyOptions({ visible: on.vwap });
  }, [style, on]);

  // Data
  useEffect(() => {
    const x = s.current;
    if (!x.candle) return;
    levelLines.current.forEach((l) => x.candle.removePriceLine(l));
    levelLines.current = [];
    if (!candles.length) {
      Object.values(x).forEach((ser) => ser.setData([]));
      fitted.current = 0;
      return;
    }
    const times = candles.map((c) => c.time);
    const closes = candles.map((c) => c.close);
    const fmt = priceFormatFor(closes.at(-1), mult !== 1);
    [x.candle, x.area, x.ema9, x.ema21, x.ema50, x.bbU, x.bbM, x.bbL, x.vwap].forEach((ser) => ser.applyOptions({ priceFormat: fmt }));

    x.candle.setData(candles);
    x.area.setData(candles.map((c) => ({ time: c.time, value: c.close })));
    const hasVol = candles.some((c) => c.volume > 0);
    x.vol.setData(!hasVol ? times.map((t) => ({ time: t })) : candles.map((c) => ({ time: c.time, value: c.volume, color: c.close >= c.open ? "rgba(14,203,129,0.35)" : "rgba(246,70,93,0.35)" })));
    x.ema9.setData(toLine(times, ema(closes, 9)));
    x.ema21.setData(toLine(times, ema(closes, 21)));
    x.ema50.setData(toLine(times, ema(closes, 50)));
    const bb = bollinger(closes);
    x.bbU.setData(toLine(times, bb.upper));
    x.bbM.setData(toLine(times, bb.mid));
    x.bbL.setData(toLine(times, bb.lower));
    x.vwap.setData(hasVol ? toLine(times, vwap(candles)) : times.map((t) => ({ time: t })));

    x.rsi.setData(toLine(times, rsi(closes)));
    const md = macd(closes);
    const histFmt = { type: "price", precision: fmt.precision + 1, minMove: fmt.minMove / 10 };
    [x.hist, x.macd, x.sig].forEach((ser) => ser.applyOptions({ priceFormat: histFmt }));
    x.hist.setData(times.map((t, i) => (md.hist[i] == null ? { time: t } : { time: t, value: md.hist[i], color: md.hist[i] >= 0 ? "rgba(14,203,129,0.55)" : "rgba(246,70,93,0.55)" })));
    x.macd.setData(toLine(times, md.line));
    x.sig.setData(toLine(times, md.signal));

    if (on.levels) {
      const lv = keyLevels(candles);
      lv.resistance.forEach((l) => levelLines.current.push(x.candle.createPriceLine({ price: l.price, color: "rgba(246,70,93,0.55)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.touches > 1 ? `R ×${l.touches}` : "R" })));
      lv.support.forEach((l) => levelLines.current.push(x.candle.createPriceLine({ price: l.price, color: "rgba(14,203,129,0.55)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.touches > 1 ? `S ×${l.touches}` : "S" })));
    }

    // Fit on first data, and again when history arrives after a few live bars
    const n = candles.length;
    if (!fitted.current || (fitted.current < 60 && n > fitted.current + 20)) {
      const range = n > 120 ? { from: n - 120, to: n + 4 } : null;
      Object.values(charts.current).forEach((c) => (range ? c.timeScale().setVisibleLogicalRange(range) : c.timeScale().fitContent()));
      fitted.current = n;
    }
  }, [candles, mult, on.levels]);

  const last = candles.at(-1);
  const r = readout || last;
  const prev = r ? candles[candles.findIndex((c) => c.time === r.time) - 1] : null;
  const chg = r && prev ? ((r.close - prev.close) / prev.close) * 100 : null;

  const getSeries = useCallback(() => (styleRef.current === "line" ? s.current.area : s.current.candle), []);

  const btn = (active) => `px-2 py-1 rounded-lg text-[10px] font-bold border transition ${active ? "bg-emerald-500/15 border-emerald-400/60 text-emerald-200" : "bg-[#08130e] border-emerald-900/60 text-gray-400 hover:text-white"}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex bg-[#08130e] border border-emerald-900/60 rounded-lg p-0.5 text-[10px] font-bold">
          {["candles", "line"].map((k) => (
            <button key={k} type="button" onClick={() => setStyle(k)} className={`px-2 py-0.5 rounded capitalize ${style === k ? "bg-emerald-500 text-black" : "text-gray-400"}`}>
              {k}
            </button>
          ))}
        </div>
        <div className="relative">
          <button type="button" onClick={() => setIndOpen((v) => !v)} aria-expanded={indOpen} className={btn(indOpen || OVERLAYS.some((o) => o.id !== "vol" && on[o.id]) || panes.rsi || panes.macd)}>
            Indicators{(() => { const n = OVERLAYS.filter((o) => o.id !== "vol" && on[o.id]).length + (panes.rsi ? 1 : 0) + (panes.macd ? 1 : 0); return n ? ` · ${n}` : ""; })()}
          </button>
          {indOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setIndOpen(false)} />
              <div className="absolute left-0 mt-1 w-44 z-30 bg-[#06100b] border border-emerald-500/40 rounded-xl shadow-2xl py-1">
                {[...OVERLAYS.map((o) => ({ id: o.id, label: o.label, color: o.color, active: on[o.id], toggle: () => setOn((v) => ({ ...v, [o.id]: !v[o.id] })) })),
                  { id: "rsi", label: "RSI 14", color: "#a78bfa", active: panes.rsi, toggle: () => setPanes((p) => ({ ...p, rsi: !p.rsi })) },
                  { id: "macd", label: "MACD", color: "#38bdf8", active: panes.macd, toggle: () => setPanes((p) => ({ ...p, macd: !p.macd })) }].map((o) => (
                  <button key={o.id} type="button" onClick={o.toggle} className={`w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold ${o.active ? "text-white" : "text-gray-400 hover:text-white"}`}>
                    <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: o.color, opacity: o.active ? 1 : 0.35 }} />{o.label}</span>
                    <span className={`w-3.5 h-3.5 rounded border ${o.active ? "bg-emerald-500 border-emerald-400" : "border-emerald-900"}`} />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {supplyMultiplier > 0 && (
          <button type="button" onClick={() => setMcapMode((v) => !v)} className={btn(mcapMode)}>
            {mcapMode ? "View: MCap" : "View: Price"}
          </button>
        )}
        <button type="button" title="Drawing tools" onClick={() => { setDrawOpen((v) => !v); setTool("cursor"); }} className={btn(drawOpen)}>
          <PencilRuler className="w-3 h-3 inline mr-0.5" /> Draw{drawState.drawings.length ? ` · ${drawState.drawings.length}` : ""}
        </button>
        <button type="button" title="Fit chart" onClick={() => Object.values(charts.current).forEach((c) => c.timeScale().fitContent())} className={btn(false)}>
          <RotateCcw className="w-3 h-3 inline mr-0.5" /> Fit
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-emerald-200/80 min-h-[18px]">
        {r ? (
          <>
            <span className="text-emerald-200/50">{new Date(r.time * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: intervalSec < 60 ? "2-digit" : undefined })}</span>
            <span>O <b className="text-white">{fmtVal(r.open)}</b></span>
            <span>H <b className="text-emerald-400">{fmtVal(r.high)}</b></span>
            <span>L <b className="text-red-400">{fmtVal(r.low)}</b></span>
            <span>C <b className="text-white">{fmtVal(r.close)}</b></span>
            {chg != null && <b className={chg >= 0 ? "text-emerald-400" : "text-red-400"}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</b>}
            {r.volume > 0 && <span>Vol <b className="text-white">{compact(r.volume)}</b></span>}
          </>
        ) : (
          <span className="text-emerald-200/50">Real candles only · hover the chart for exact values</span>
        )}
      </div>

      <div className="flex gap-1.5 items-start">
      {drawOpen && (
        <DrawToolbar
          tool={tool}
          setTool={setTool}
          magnet={magnet}
          setMagnet={setMagnet}
          hidden={hideDrawings}
          setHidden={setHideDrawings}
          onUndo={drawState.undo}
          canUndo={drawState.canUndo}
          onClear={() => drawState.setDrawings([])}
          count={drawState.drawings.length}
        />
      )}
      <div className="relative flex-1 min-w-0 bg-[#030806] rounded-xl border border-emerald-950/80 overflow-hidden">
        {loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-xs text-emerald-300/75 bg-[#030806]/85">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading real candles…</span>
          </div>
        )}
        {!loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-emerald-300/60 pointer-events-none text-center px-4">
            {emptyText || "No real trade history yet. Candles appear as soon as this coin trades."}
          </div>
        )}
        <div className="relative">
          <div ref={mainEl} className="w-full" style={{ height: mainH }} />
          {candles.length > 0 && (
            <DrawingLayer
              chartRef={charts}
              getSeries={getSeries}
              ready={ready}
              candles={candles}
              intervalSec={intervalSec}
              mult={mult}
              fmt={fmtVal}
              tool={tool}
              setTool={setTool}
              magnet={magnet}
              hidden={hideDrawings}
              state={drawState}
              height={mainH}
            />
          )}
        </div>
        <div className={panes.rsi ? "border-t border-emerald-950/80" : "hidden"}>
          <div className="px-2 pt-1 text-[9px] font-mono text-violet-300/80">RSI 14 · 70 / 30</div>
          <div ref={rsiEl} className="w-full" style={{ height: 110 }} />
        </div>
        <div className={panes.macd ? "border-t border-emerald-950/80" : "hidden"}>
          <div className="px-2 pt-1 text-[9px] font-mono text-sky-300/80">MACD 12, 26, 9</div>
          <div ref={macdEl} className="w-full" style={{ height: 120 }} />
        </div>
      </div>
      </div>
    </div>
  );
}
