"use client";

import { markChart } from "./speedWatch";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createChart, ColorType, CrosshairMode, LineStyle } from "lightweight-charts";
import { RotateCcw, PencilRuler, ChevronDown, Camera, Maximize2, Minimize2, ChevronsRight, Check } from "lucide-react";
import { DrawToolbar, DrawingLayer, useDrawings } from "./ChartDrawings";
import { formatExactPrice, exact } from "./chartHelpers";
import { cv, cs, curCode, curRate, shortNum } from "./currency";
import { cleanCandles, ema, sma, bollinger, vwap, rsi, macd, keyLevels, stochastic, heikinAshi, supertrend, donchian, keltner, psar, ichimoku, adx, obv, cci, mfi, williamsR, pivots, atr } from "./analyzerMath";
import { useTheme, chartTheme } from "./theme";
import { strayBounds } from "./strayScale";

// Pro chart for the Coin Analyzer: real candles drawn as candles, hollow candles, Heikin Ashi, bars,
// line, area or baseline; auto, log or percent price scale; EMA/SMA, Bollinger, VWAP, volume MA,
// support/resistance from real swing points; synced RSI, MACD and Stochastic panes; drawing tools,
// fullscreen, PNG snapshot and a countdown to the next candle.

const UP = "#0ecb81";
const DOWN = "#f6465d";
const SCALE_W = 92;

// `v` already in the currency of `sym` (the chart draws in the visitor's currency: see `fx` below)
function compact(v, sym = "$", code = "USD") {
  const n = Number(v || 0);
  if (!n) return sym + "0";
  if (code === "INR" && n >= 1e5) return sym + shortNum(n);
  if (n >= 1e12) return sym + (n / 1e12).toFixed(2) + "T";
  if (n >= 1e9) return sym + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return sym + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return sym + (n / 1e3).toFixed(1) + "K";
  return sym + n.toFixed(0);
}

const SUB = "₀₁₂₃₄₅₆₇₈₉";
// Exact price with 4 significant digits; 4+ zeros after the point are written as a small count
// ($0.0₅3926 = $0.000003926), the way DexScreener and pump.fun show tiny prices
// With `sym`, `v` is already in that currency; without it `v` is dollars, written in the visitor's currency (currency.js).
export function smartPrice(v, sym, code) {
  let n = Number(v);
  if (sym == null) {
    n = cv(n);
    sym = cs();
    code = curCode();
  }
  if (!Number.isFinite(n) || n <= 0) return n === 0 ? `${sym}0` : "";
  if (n >= 1) return exact(n, sym, code || "USD");
  let zeros = Math.floor(-Math.log10(n));
  let sig = Math.round(n * Math.pow(10, zeros + 4));
  if (sig >= 10000) { zeros -= 1; sig = Math.round(sig / 10); } // 0.000099999 rounds up to 0.0001
  const digits = String(sig).slice(0, 4).replace(/0+$/, "") || "0";
  if (zeros < 0) return exact(n, sym, code || "USD"); // 0.99996 rounds up to 1
  if (zeros < 4) return sym + "0." + "0".repeat(zeros) + digits;
  return sym + "0.0" + String(zeros).split("").map((d) => SUB[d]).join("") + digits;
}

// Local time (the visitor's clock, e.g. IST in India) on the time axis and crosshair;
// lightweight-charts shows UTC unless told otherwise
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n) => String(n).padStart(2, "0");
// Intraday charts: the library puts its day marks at 00:00 UTC (05:30 in India), so a mark that only said "17 Dec" read as
// midnight. Each day mark also carries its clock time ("17 Dec 05:30"); hour marks stay "14:00".
export function clockTick(time, tickType) {
  if (tickType !== 2) return localTick(time, tickType);
  const d = new Date(Number(time) * 1000);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function localTick(time, tickType) {
  const d = new Date(Number(time) * 1000);
  if (tickType === 0) return String(d.getFullYear());
  if (tickType === 1) return MONTHS[d.getMonth()];
  if (tickType === 2) return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return tickType === 4 ? `${hm}:${pad2(d.getSeconds())}` : hm;
}
// Daily and longer candles are one calendar day (Binance, Lighter and GeckoTerminal open them at 00:00 UTC):
// they show only that day's date, read in UTC, never a clock time like "05:30" or the previous day west of UTC
export function dayTick(time, tickType) {
  const d = new Date(Number(time) * 1000);
  if (tickType === 0) return String(d.getUTCFullYear());
  if (tickType === 1) return MONTHS[d.getUTCMonth()];
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
export function dayTime(time) {
  const d = new Date(Number(time) * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}`;
}
export function localTime(time) {
  const d = new Date(Number(time) * 1000);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} '${String(d.getFullYear()).slice(2)}  ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function priceFormatFor(sample, isMcap) {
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
    attributionLogo: false, // credited in the site footer instead of a logo link on every chart
  },
  grid: { vertLines: { color: "rgba(16,185,129,0.035)" }, horzLines: { color: "rgba(16,185,129,0.06)" } },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: "rgba(167,243,208,0.45)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#0b3b2a" },
    horzLine: { color: "rgba(167,243,208,0.45)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#0b3b2a" },
  },
  rightPriceScale: { borderColor: "rgba(16,185,129,0.22)", minimumWidth: SCALE_W },
  timeScale: { borderColor: "rgba(16,185,129,0.22)", timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 9, minBarSpacing: 2, tickMarkFormatter: localTick },
  localization: fmt ? { priceFormatter: fmt, timeFormatter: localTime } : { timeFormatter: localTime },
});

const toLine = (times, vals) => times.map((t, i) => (vals[i] == null || !Number.isFinite(vals[i]) ? { time: t } : { time: t, value: vals[i] }));

const OVERLAYS = [
  { id: "ema9", label: "EMA 9", color: "#38bdf8" },
  { id: "ema21", label: "EMA 21", color: "#f59e0b" },
  { id: "ema50", label: "EMA 50", color: "#c084fc" },
  { id: "sma20", label: "SMA 20", color: "#22d3ee" },
  { id: "sma50", label: "SMA 50", color: "#a3e635" },
  { id: "sma200", label: "SMA 200", color: "#fb7185" },
  { id: "bb", label: "Bollinger", color: "#94a3b8" },
  { id: "vwap", label: "VWAP", color: "#f472b6" },
  { id: "st", label: "Supertrend 10, 3", color: "#16c784" },
  { id: "ich", label: "Ichimoku cloud", color: "#60a5fa" },
  { id: "dc", label: "Donchian 20", color: "#fb923c" },
  { id: "kc", label: "Keltner 20, 2", color: "#2dd4bf" },
  { id: "psar", label: "Parabolic SAR", color: "#e879f9" },
  { id: "pivots", label: "Pivot points", color: "#eab308" },
  { id: "levels", label: "S/R levels", color: "#facc15" },
  { id: "vol", label: "Volume", color: "#34d399" },
  { id: "volma", label: "Volume MA 20", color: "#fbbf24" },
];
const PANES = [
  { id: "rsi", label: "RSI 14", color: "#a78bfa" },
  { id: "macd", label: "MACD", color: "#38bdf8" },
  { id: "stoch", label: "Stochastic", color: "#22d3ee" },
];
const TYPES = [
  { id: "candles", label: "Candles" },
  { id: "hollow", label: "Hollow candles" },
  { id: "heikin", label: "Heikin Ashi" },
  { id: "bars", label: "Bars (OHLC)" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "baseline", label: "Baseline" },
];
const SCALES = [
  { id: 0, label: "Auto" },
  { id: 1, label: "Log" },
  { id: 2, label: "%" },
];
// more oscillators, one at a time in one more panel
const OSC = [
  { id: "adx", label: "ADX / DMI 14", color: "#f472b6", note: "ADX 14 · +DI green · −DI red · 25 = a trend" },
  { id: "obv", label: "OBV", color: "#60a5fa", note: "On-balance volume" },
  { id: "cci", label: "CCI 20", color: "#facc15", note: "CCI 20 · +100 / −100" },
  { id: "mfi", label: "MFI 14", color: "#34d399", note: "Money Flow Index 14 · 80 / 20" },
  { id: "willr", label: "Williams %R 14", color: "#a78bfa", note: "Williams %R 14 · −20 / −80" },
  { id: "atr", label: "ATR 14", color: "#fb923c", note: "Average true range 14 (how far a candle moves)" },
];
const OSC_IDS = OSC.map((o) => o.id);
const PANE_H = { rsi: 110, macd: 120, stoch: 110, osc: 110 };

// Time left until the current candle closes (own component so the page doesn't re-render each second)
function Countdown({ lastTime, intervalSec }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!lastTime || !intervalSec) return null;
  const left = Math.round(lastTime + intervalSec - now / 1000);
  if (left <= 0 || left > intervalSec) return null;
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), sec = left % 60;
  const txt = h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  return <span title="Time until this candle closes" className="text-emerald-200/50">Next candle in <b className="text-emerald-200">{txt}</b></span>;
}

// While the candles load: the coin's real 24h price line the table already has, drawn at once (real prices
// at their real times, straight lines between them; no candles are drawn until real ones arrive)
function PreviewLine({ pts }) {
  const W = 1000, H = 400;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  let lo = Infinity, hi = -Infinity;
  for (const [, p] of pts) {
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  if (!(t1 > t0) || !(hi > 0)) return null;
  const span = hi - lo || hi * 0.02;
  const x = (t) => ((t - t0) / (t1 - t0)) * W;
  const y = (p) => H - 40 - ((p - lo) / span) * (H - 90);
  const d = pts.map(([t, p], i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(p).toFixed(1)}`).join("");
  const up = pts[pts.length - 1][1] >= pts[0][1];
  const color = up ? "#16c784" : "#ea3943";
  return (
    <svg data-preview={pts.length} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-label="Real price line of the last 24 hours">
      <path d={`${d}L${W} ${H}L0 ${H}Z`} fill={color} opacity="0.07" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export default function AnalyzerChart({ usdOnly = false, candles: rawCandles, loading, supplyMultiplier = 0, intervalSec = 60, showPanes = false, emptyText = "", storageKey = "", title = "", onAlertAt, onPriceMenu = null, height = 420, visibleBars = 0, visibleSecs = 0, onNeedOlder, overlayLines = null, overlayMarkers = null, previewLine = null, autoShapes = null, control = null, onCandle = null, room = 0, strayScale = false }) {
  const [style, setStyle] = useState("candles");
  const [typeOpen, setTypeOpen] = useState(false);
  const [scaleMode, setScaleMode] = useState(0);
  const [mcapMode, setMcapMode] = useState(false);
  const [on, setOn] = useState({ ema9: false, ema21: false, ema50: false, sma20: false, sma50: false, sma200: false, bb: false, vwap: false, st: false, ich: false, dc: false, kc: false, psar: false, pivots: false, levels: false, vol: true, volma: false });
  const [indOpen, setIndOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [tool, setTool] = useState("cursor");
  const [magnet, setMagnet] = useState(false);
  const [hideDrawings, setHideDrawings] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false); // phones: the toolbar folds behind one button so the chart comes first
  const [full, setFull] = useState(false);
  const [vh, setVh] = useState(800);
  const [awayFromNow, setAwayFromNow] = useState(false);
  const [snapMsg, setSnapMsg] = useState("");
  // Trade from the chart: right-click (long-press on a phone) a price → buy / sell at it, or an alert
  const [pmenu, setPmenu] = useState(null);
  const pressRef = useRef(null);
  useEffect(() => {
    if (window.innerWidth >= 768) setDrawOpen(true);
  }, []);
  const drawState = useDrawings(storageKey);
  const styleRef = useRef("candles");
  const [panes, setPanes] = useState({ rsi: showPanes, macd: showPanes, stoch: false, adx: false, obv: false, cci: false, mfi: false, willr: false, atr: false });
  const oscId = OSC_IDS.find((k) => panes[k]) || "";
  // one extra oscillator at a time: turning one on turns the others off
  const pickPanes = useCallback((next) => {
    setPanes((v) => {
      const on1 = OSC_IDS.find((k) => next[k] && !v[k]);
      return { ...v, ...next, ...(on1 ? Object.fromEntries(OSC_IDS.filter((k) => k !== on1).map((k) => [k, false])) : {}) };
    });
  }, []);
  const [readout, setReadout] = useState(null);

  styleRef.current = style;
  // The chart draws in the visitor's currency (currency.js) at today's rate, so its price axis has round numbers in it; Futures
  // (quoted in USDC) keep dollars (`usdOnly`). Candles, drawings and lines from the page are dollars underneath: everything
  // drawn is multiplied by `mult` and divided back (drawings, alert lines), like the market-cap view.
  const fx = usdOnly ? 1 : curRate();
  const sym = usdOnly ? "$" : cs();
  const code = usdOnly ? "USD" : curCode();
  const isMcap = mcapMode && supplyMultiplier > 0;
  const mult = (isMcap ? supplyMultiplier : 1) * fx;
  const fmtVal = useCallback((v) => (isMcap ? compact(v, sym, code) : smartPrice(v, sym, code)), [isMcap, sym, code]);
  const fmtRef = useRef(fmtVal);
  fmtRef.current = fmtVal;

  const candles = useMemo(
    () => cleanCandles(rawCandles).map((c) => ({ ...c, open: c.open * mult, high: c.high * mult, low: c.low * mult, close: c.close * mult })),
    [rawCandles, mult]
  );
  const byTime = useMemo(() => new Map(candles.map((c) => [c.time, c])), [candles]);
  const byTimeRef = useRef(byTime);
  byTimeRef.current = byTime;
  const countRef = useRef(0);
  countRef.current = candles.length;
  // older real history on demand: asked for when the view nears the oldest candle (infinite scroll back)
  const olderRef = useRef(onNeedOlder);
  olderRef.current = onNeedOlder;
  const firstTimeRef = useRef(null);
  const spacingRef = useRef(0); // average seconds between candles, to notice a change of candle size
  const candlesRef = useRef(candles);
  candlesRef.current = candles;
  // Futures: a lone trade far outside every other candle in view doesn't stretch the price scale (strayScale.js); the candle
  // stays drawn as it traded and the high/low label names its price
  const strayRef = useRef(strayScale);
  strayRef.current = strayScale;
  const strayMemo = useRef({ key: "", b: null });
  const strayFit = useCallback((orig) => {
    const r = orig();
    if (!strayRef.current || !r || !r.priceRange) return r;
    const list = candlesRef.current;
    const range = charts.current.main?.timeScale().getVisibleLogicalRange();
    if (!range || list.length < 12) return r;
    const n = list[list.length - 1];
    const key = `${Math.floor(range.from)}:${Math.ceil(range.to)}:${list.length}:${n.time}:${n.high}:${n.low}:${list[0].time}`;
    if (strayMemo.current.key !== key) strayMemo.current = { key, b: strayBounds(list, range.from, range.to) };
    const b = strayMemo.current.b;
    if (!b) return r;
    const lo = Math.max(r.priceRange.minValue, b.lo), hi = Math.min(r.priceRange.maxValue, b.hi);
    return hi > lo ? { ...r, priceRange: { minValue: lo, maxValue: hi } } : r;
  }, []);
  // Price-scale labels far below every real price (the space kept for volume bars) stay blank
  const lowRef = useRef(0);
  lowRef.current = candles.length ? Math.min(...candles.slice(-1000).map((c) => c.low)) * 0.01 : 0;

  const mainEl = useRef(null), rsiEl = useRef(null), macdEl = useRef(null), stochEl = useRef(null), oscEl = useRef(null);
  const oscLines = useRef([]);
  const boxRef = useRef(null);
  const charts = useRef({});
  const theme = useTheme();
  const s = useRef({});
  const levelLines = useRef([]);
  const fitted = useRef(0); // bar count when the view was last fitted (0 = never)

  // Fullscreen fills the window (works on phones too, where the browser can't fullscreen a page part)
  useEffect(() => {
    if (!full) return;
    const onResize = () => setVh(window.innerHeight);
    onResize();
    const onKey = (e) => e.key === "Escape" && setFull(false);
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [full]);
  const paneTotal = PANES.reduce((sum, p) => sum + (panes[p.id] ? PANE_H[p.id] + 18 : 0), 0) + (oscId ? PANE_H.osc + 18 : 0);
  const mainH = full ? Math.max(260, vh - 150 - paneTotal) : height;
  const mainHRef = useRef(mainH);
  mainHRef.current = mainH;
  useEffect(() => {
    markHighLow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainH]);

  const candleRef = useRef(onCandle);
  candleRef.current = onCandle;
  const hasBars = candles.length > 2;
  useEffect(() => {
    if (hasBars) markChart(); // for the speed guard: how long the visitor waited for real candles
  }, [hasBars]);

  // Create charts once
  useEffect(() => {
    const fmt = (p) => (p < 0 || p < lowRef.current ? "" : fmtRef.current(p)); // space kept for volume bars sits below $0
    const main = createChart(mainEl.current, { ...baseOptions(mainEl.current, mainH, fmt), rightPriceScale: { borderColor: "rgba(16,185,129,0.22)", minimumWidth: SCALE_W, scaleMargins: { top: 0.08, bottom: 0.2 } } });
    const r = createChart(rsiEl.current, baseOptions(rsiEl.current, PANE_H.rsi));
    const m = createChart(macdEl.current, baseOptions(macdEl.current, PANE_H.macd));
    const st = createChart(stochEl.current, baseOptions(stochEl.current, PANE_H.stoch));
    const ox = createChart(oscEl.current, baseOptions(oscEl.current, PANE_H.osc));
    charts.current = { main, rsi: r, macd: m, stoch: st, osc: ox };
    {
      const t = chartTheme(document.documentElement.classList.contains("light"));
      [main, r, m, st, ox].forEach((c) => c.applyOptions({ ...t, rightPriceScale: { ...t.rightPriceScale }, timeScale: { ...t.timeScale } }));
    }

    const hidden = { visible: false, priceLineStyle: LineStyle.Dotted, autoscaleInfoProvider: strayFit };
    s.current.candle = main.addCandlestickSeries({ autoscaleInfoProvider: strayFit, upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, priceLineStyle: LineStyle.Dotted });
    s.current.bars = main.addBarSeries({ upColor: UP, downColor: DOWN, thinBars: false, ...hidden });
    s.current.line = main.addLineSeries({ color: UP, lineWidth: 2, ...hidden });
    s.current.area = main.addAreaSeries({ lineColor: UP, topColor: "rgba(14,203,129,0.28)", bottomColor: "rgba(14,203,129,0.01)", lineWidth: 2, ...hidden });
    s.current.baseline = main.addBaselineSeries({ topLineColor: UP, topFillColor1: "rgba(14,203,129,0.25)", topFillColor2: "rgba(14,203,129,0.03)", bottomLineColor: DOWN, bottomFillColor1: "rgba(246,70,93,0.03)", bottomFillColor2: "rgba(246,70,93,0.25)", lineWidth: 2, ...hidden });
    s.current.vol = main.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    s.current.volma = main.addLineSeries({ priceScaleId: "vol", color: "#fbbf24", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: false });
    main.priceScale("vol").applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
    const line = (color, extra = {}) => main.addLineSeries({ color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra });
    OVERLAYS.filter((o) => /^(ema|sma)/.test(o.id)).forEach((o) => (s.current[o.id] = line(o.color)));
    s.current.bbU = line("rgba(148,163,184,0.7)", { lineWidth: 1 });
    s.current.bbM = line("rgba(148,163,184,0.45)", { lineWidth: 1, lineStyle: LineStyle.Dashed });
    s.current.bbL = line("rgba(148,163,184,0.7)", { lineWidth: 1 });
    s.current.vwap = line("#f472b6", { lineWidth: 2, lineStyle: LineStyle.Dotted });
    // one line, coloured per point (this chart library joins a line across empty points instead of breaking it)
    s.current.st = line(UP, { lineWidth: 2, visible: false });
    s.current.ichT = line("#60a5fa", { lineWidth: 1, visible: false });
    s.current.ichK = line("#f87171", { lineWidth: 1, visible: false });
    s.current.ichA = line("rgba(52,211,153,0.8)", { lineWidth: 1, visible: false });
    s.current.ichB = line("rgba(248,113,113,0.8)", { lineWidth: 1, visible: false });
    s.current.dcU = line("#fb923c", { lineWidth: 1, visible: false });
    s.current.dcM = line("rgba(251,146,60,0.55)", { lineWidth: 1, lineStyle: LineStyle.Dashed, visible: false });
    s.current.dcL = line("#fb923c", { lineWidth: 1, visible: false });
    s.current.kcU = line("#2dd4bf", { lineWidth: 1, visible: false });
    s.current.kcM = line("rgba(45,212,191,0.55)", { lineWidth: 1, lineStyle: LineStyle.Dashed, visible: false });
    s.current.kcL = line("#2dd4bf", { lineWidth: 1, visible: false });
    s.current.psar = main.addLineSeries({ color: "#e879f9", lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.6, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: false });

    s.current.oxA = ox.addLineSeries({ color: "#f472b6", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true });
    s.current.oxB = ox.addLineSeries({ color: UP, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    s.current.oxC = ox.addLineSeries({ color: DOWN, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    ox.priceScale("right").applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

    s.current.rsi = r.addLineSeries({ color: "#a78bfa", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: "price", precision: 1, minMove: 0.1 } });
    s.current.rsi.createPriceLine({ price: 70, color: "rgba(246,70,93,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    s.current.rsi.createPriceLine({ price: 30, color: "rgba(14,203,129,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    r.priceScale("right").applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

    s.current.hist = m.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
    s.current.macd = m.addLineSeries({ color: "#38bdf8", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
    s.current.sig = m.addLineSeries({ color: "#f59e0b", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });

    const pct = { type: "price", precision: 1, minMove: 0.1 };
    s.current.stK = st.addLineSeries({ color: "#22d3ee", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true, priceFormat: pct });
    s.current.stD = st.addLineSeries({ color: "#f59e0b", lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false, priceFormat: pct });
    s.current.stK.createPriceLine({ price: 80, color: "rgba(246,70,93,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    s.current.stK.createPriceLine({ price: 20, color: "rgba(14,203,129,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    st.priceScale("right").applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

    // Keep the panes scrolled and zoomed together
    const all = [main, r, m, st, ox];
    let syncing = false;
    all.forEach((c) =>
      c.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (syncing || !range) return;
        syncing = true;
        all.forEach((o) => o !== c && o.timeScale().setVisibleLogicalRange(range));
        syncing = false;
      })
    );
    main.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range) setAwayFromNow(range.to < countRef.current - 3);
      if (range && range.from < 30 && countRef.current > 0 && olderRef.current) olderRef.current();
      markHighLow();
    });
    const onMove = (param) => {
      if (!param?.time) return setReadout(null);
      const bar = byTimeRef.current.get(param.time);
      if (bar) setReadout(bar);
    };
    all.forEach((c) => c.subscribeCrosshairMove(onMove));
    main.subscribeClick((param) => param?.time && candleRef.current?.(Number(param.time)));
    setReady(true);

    const resize = () => {
      const w = mainEl.current?.clientWidth;
      if (w) all.forEach((c) => c.applyOptions({ width: w }));
      markHighLow();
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
    charts.current.main?.applyOptions({ localization: { priceFormatter: (p) => (p < 0 || p < lowRef.current ? "" : fmtRef.current(p)) } });
  }, [mult]);

  useEffect(() => {
    charts.current.main?.priceScale("right").applyOptions({ mode: scaleMode });
  }, [scaleMode]);

  // Only the bottom pane shows the time axis
  useEffect(() => {
    const { main } = charts.current;
    if (!main) return;
    const daily = intervalSec >= 86400;
    const tv = { timeVisible: !daily, secondsVisible: intervalSec < 60, tickMarkFormatter: daily ? dayTick : clockTick, tickMarkMaxCharacterLength: daily ? 8 : 12 };
    const bottom = oscId ? "osc" : [...PANES].reverse().find((p) => panes[p.id])?.id || "main";
    ["main", ...PANES.map((p) => p.id), "osc"].forEach((id) => charts.current[id]?.applyOptions({ timeScale: { ...tv, visible: id === bottom }, localization: { timeFormatter: daily ? dayTime : localTime } }));
  }, [panes, intervalSec]);

  useEffect(() => {
    const x = s.current;
    if (!x.candle) return;
    const candleLike = style === "candles" || style === "hollow" || style === "heikin";
    x.candle.applyOptions({ visible: candleLike, upColor: style === "hollow" ? "rgba(0,0,0,0)" : UP });
    x.bars.applyOptions({ visible: style === "bars" });
    x.line.applyOptions({ visible: style === "line" });
    x.area.applyOptions({ visible: style === "area" });
    x.baseline.applyOptions({ visible: style === "baseline" });
    x.vol.applyOptions({ visible: on.vol });
    x.volma.applyOptions({ visible: on.volma });
    OVERLAYS.filter((o) => /^(ema|sma)/.test(o.id)).forEach((o) => x[o.id].applyOptions({ visible: on[o.id] }));
    [x.bbU, x.bbM, x.bbL].forEach((l) => l.applyOptions({ visible: on.bb }));
    x.vwap.applyOptions({ visible: on.vwap });
    x.st.applyOptions({ visible: on.st });
    [x.ichT, x.ichK, x.ichA, x.ichB].forEach((l) => l.applyOptions({ visible: on.ich }));
    [x.dcU, x.dcM, x.dcL].forEach((l) => l.applyOptions({ visible: on.dc }));
    [x.kcU, x.kcM, x.kcL].forEach((l) => l.applyOptions({ visible: on.kc }));
    x.psar.applyOptions({ visible: on.psar });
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
      firstTimeRef.current = null;
      spacingRef.current = 0;
      return;
    }
    const times = candles.map((c) => c.time);
    const closes = candles.map((c) => c.close);
    const fmt = priceFormatFor(closes.at(-1), isMcap);
    [x.candle, x.bars, x.line, x.area, x.baseline, x.bbU, x.bbM, x.bbL, x.vwap, x.st, x.ichT, x.ichK, x.ichA, x.ichB, x.dcU, x.dcM, x.dcL, x.kcU, x.kcM, x.kcL, x.psar, ...OVERLAYS.filter((o) => /^(ema|sma)/.test(o.id)).map((o) => x[o.id])].forEach((ser) => ser.applyOptions({ priceFormat: fmt }));

    // Another candle size (4h -> 1d) is a new series: the view is fitted again. Without this, a series that starts
    // earlier looked like "older candles added in front", and the chart was left scrolled past its last candle.
    const spacing = times.length > 2 ? (times.at(-1) - times[0]) / (times.length - 1) : 0;
    if (spacing > 0 && spacingRef.current > 0 && (spacing / spacingRef.current > 1.8 || spacing / spacingRef.current < 0.55)) {
      fitted.current = 0;
      firstTimeRef.current = null;
    }
    if (spacing > 0) spacingRef.current = spacing;
    // older candles added in front: keep the same candles on screen (logical indexes shift by the number added)
    let shift = 0, keepRange = null;
    const oldFirst = firstTimeRef.current;
    if (oldFirst != null && fitted.current && candles[0].time < oldFirst) {
      shift = candles.findIndex((c) => c.time >= oldFirst);
      try { keepRange = charts.current.main.timeScale().getVisibleLogicalRange(); } catch {}
    }
    firstTimeRef.current = candles[0].time;
    x.candle.setData(style === "heikin" ? heikinAshi(candles) : candles);
    x.bars.setData(candles);
    const closeLine = candles.map((c) => ({ time: c.time, value: c.close }));
    x.line.setData(closeLine);
    x.area.setData(closeLine);
    x.baseline.applyOptions({ baseValue: { type: "price", price: candles[0].close } });
    x.baseline.setData(closeLine);
    const hasVol = candles.some((c) => c.volume > 0);
    x.vol.setData(!hasVol ? times.map((t) => ({ time: t })) : candles.map((c) => ({ time: c.time, value: c.volume, color: c.close >= c.open ? "rgba(14,203,129,0.35)" : "rgba(246,70,93,0.35)" })));
    x.volma.setData(hasVol ? toLine(times, sma(candles.map((c) => c.volume || 0), 20)) : times.map((t) => ({ time: t })));
    x.ema9.setData(toLine(times, ema(closes, 9)));
    x.ema21.setData(toLine(times, ema(closes, 21)));
    x.ema50.setData(toLine(times, ema(closes, 50)));
    x.sma20.setData(toLine(times, sma(closes, 20)));
    x.sma50.setData(toLine(times, sma(closes, 50)));
    x.sma200.setData(toLine(times, sma(closes, 200)));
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
    const sto = stochastic(candles);
    x.stK.setData(toLine(times, sto.k));
    x.stD.setData(toLine(times, sto.d));

    // more overlays, all from the candles shown (Ichimoku's cloud has its own effect: it reaches ahead of the last candle)
    // a point's colour paints the segment that starts at it: the segment into a flip (the line jumps to the other side
    // of the price) is left invisible, so each side reads as its own line like on other charting sites
    const stv = supertrend(candles);
    x.st.setData(
      times.map((t, i) => {
        const v = stv.line[i];
        if (v == null) return { time: t };
        const flipNext = stv.line[i + 1] != null && stv.up[i + 1] !== stv.up[i];
        return { time: t, value: v, color: flipNext ? "rgba(0,0,0,0)" : stv.up[i] ? UP : DOWN };
      })
    );
    const dcv = donchian(candles);
    x.dcU.setData(toLine(times, dcv.upper));
    x.dcM.setData(toLine(times, dcv.mid));
    x.dcL.setData(toLine(times, dcv.lower));
    const kcv = keltner(candles);
    x.kcU.setData(toLine(times, kcv.upper));
    x.kcM.setData(toLine(times, kcv.mid));
    x.kcL.setData(toLine(times, kcv.lower));
    x.psar.setData(toLine(times, psar(candles)));
    if (on.pivots) {
      const pv = pivots(candles);
      if (pv)
        [["P", pv.P, "rgba(234,179,8,0.85)"], ["R1", pv.R1, "rgba(246,70,93,0.6)"], ["R2", pv.R2, "rgba(246,70,93,0.45)"], ["S1", pv.S1, "rgba(14,203,129,0.6)"], ["S2", pv.S2, "rgba(14,203,129,0.45)"]].forEach(([t, price, color]) =>
          levelLines.current.push(x.candle.createPriceLine({ price, color, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: `${t} (last ${pv.span})` }))
        );
    }

    if (on.levels) {
      const lv = keyLevels(candles);
      lv.resistance.forEach((l) => levelLines.current.push(x.candle.createPriceLine({ price: l.price, color: "rgba(246,70,93,0.55)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.touches > 1 ? `R ×${l.touches}` : "R" })));
      lv.support.forEach((l) => levelLines.current.push(x.candle.createPriceLine({ price: l.price, color: "rgba(14,203,129,0.55)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.touches > 1 ? `S ×${l.touches}` : "S" })));
    }

    // Colours follow the real move: the last-price line takes the last candle's direction, line/area
    // charts the direction of the candles shown
    const lastC = candles.at(-1);
    const upNow = lastC.close >= lastC.open;
    x.candle.applyOptions({ priceLineColor: upNow ? UP : DOWN });
    x.bars.applyOptions({ priceLineColor: upNow ? UP : DOWN });
    const upAll = lastC.close >= candles[0].close;
    const lc = upAll ? UP : DOWN;
    const rgb = upAll ? "14,203,129" : "246,70,93";
    x.line.applyOptions({ color: lc, priceLineColor: lc });
    x.area.applyOptions({ lineColor: lc, topColor: `rgba(${rgb},0.32)`, bottomColor: `rgba(${rgb},0.01)`, priceLineColor: lc });

    // Fit on first data, and again when history arrives after a few live bars
    const n = candles.length;
    if (shift > 0 && keepRange) {
      const range = { from: keepRange.from + shift, to: keepRange.to + shift };
      Object.values(charts.current).forEach((c) => c.timeScale().setVisibleLogicalRange(range));
      fitted.current = n;
    } else if (!fitted.current || (fitted.current < 60 && n > fitted.current + 20)) {
      // Candles keep a professional width (~8px apart, like TradingView): a coin with only a few
      // real candles shows them at the right edge instead of stretching them across the chart
      const main = charts.current.main;
      let w = 0;
      try { w = main.paneSize?.().width || main.timeScale().width(); } catch {}
      // visibleSecs: a chosen period (the last 1 hour, 7 days…) fills the width with the candles of exactly that much time
      // (at least 20, so a quiet coin's few candles never turn fat); visibleBars: that many candles; otherwise ~8px per candle
      let span = visibleBars > 0 ? visibleBars : Math.max(40, Math.min(160, Math.floor((w || 800) / 8)));
      if (visibleSecs > 0) {
        const from = candles[n - 1].time - visibleSecs;
        let k = 0;
        for (let i = n - 1; i >= 0 && candles[i].time > from; i--) k++;
        span = Math.max(20, k) + 2;
      }
      const range = visibleSecs > 0 ? { from: n - span + 1.5, to: n + 1.5 } : { from: n + 4 - span, to: n + 4 };
      Object.values(charts.current).forEach((c) => c.timeScale().setVisibleLogicalRange(range));
      fitted.current = n;
    }
    markHighLow();
  }, [candles, mult, on.levels, on.pivots, style]);

  // Ichimoku: its two cloud lines sit 26 candles ahead of the candle they come from, so the chart gets room to the right
  // only while it is on
  useEffect(() => {
    const x = s.current;
    if (!x.ichA) return;
    if (!on.ich || candles.length < 60) {
      [x.ichT, x.ichK, x.ichA, x.ichB].forEach((l) => l.setData([]));
      return;
    }
    const times = candles.map((c) => c.time);
    const step = intervalSec > 0 ? intervalSec : times.at(-1) - times.at(-2);
    const ic = ichimoku(candles);
    const ahead = [...times, ...Array.from({ length: ic.shift }, (_, k) => times.at(-1) + (k + 1) * step)];
    x.ichT.setData(toLine(times, ic.tenkan));
    x.ichK.setData(toLine(times, ic.kijun));
    x.ichA.setData(toLine(ahead, ic.spanA));
    x.ichB.setData(toLine(ahead, ic.spanB));
  }, [candles, on.ich, intervalSec]);

  // The extra oscillator panel (one at a time)
  useEffect(() => {
    const x = s.current;
    if (!x.oxA) return;
    oscLines.current.forEach((l) => x.oxA.removePriceLine(l));
    oscLines.current = [];
    if (!oscId || !candles.length) {
      [x.oxA, x.oxB, x.oxC].forEach((l) => l.setData([]));
      return;
    }
    const times = candles.map((c) => c.time);
    const o = OSC.find((k) => k.id === oscId);
    const pct = { type: "price", precision: 1, minMove: 0.1 };
    x.oxA.applyOptions({ color: o.color, priceFormat: oscId === "obv" ? { type: "volume" } : oscId === "atr" ? priceFormatFor(candles.at(-1).close, isMcap) : pct });
    x.oxB.setData([]);
    x.oxC.setData([]);
    const level = (price, color) => oscLines.current.push(x.oxA.createPriceLine({ price, color, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false }));
    if (oscId === "adx") {
      const a = adx(candles);
      x.oxA.setData(toLine(times, a.adx));
      x.oxB.setData(toLine(times, a.plus));
      x.oxC.setData(toLine(times, a.minus));
      level(25, "rgba(148,163,184,0.5)");
    } else if (oscId === "obv") x.oxA.setData(candles.some((c) => c.volume > 0) ? toLine(times, obv(candles)) : []);
    else if (oscId === "cci") {
      x.oxA.setData(toLine(times, cci(candles)));
      level(100, "rgba(246,70,93,0.5)");
      level(-100, "rgba(14,203,129,0.5)");
    } else if (oscId === "mfi") {
      x.oxA.setData(candles.some((c) => c.volume > 0) ? toLine(times, mfi(candles)) : []);
      level(80, "rgba(246,70,93,0.5)");
      level(20, "rgba(14,203,129,0.5)");
    } else if (oscId === "willr") {
      x.oxA.setData(toLine(times, williamsR(candles)));
      level(-20, "rgba(246,70,93,0.5)");
      level(-80, "rgba(14,203,129,0.5)");
    } else if (oscId === "atr") x.oxA.setData(toLine(times, atr(candles)));
  }, [candles, oscId, isMcap]);

  // Faint coin and timeframe label behind the candles
  useEffect(() => {
    const main = charts.current.main;
    if (!main) return;
    const tfText = intervalSec < 60 ? `${intervalSec}s` : intervalSec < 3600 ? `${intervalSec / 60}m` : intervalSec < 86400 ? `${intervalSec / 3600}h` : `${Math.round(intervalSec / 86400)}D`;
    main.applyOptions({
      watermark: {
        visible: Boolean(title),
        text: title ? `${title} · ${tfText}` : "",
        fontSize: 40,
        fontStyle: "bold",
        color: theme === "light" ? "rgba(5,150,105,0.07)" : "rgba(16,185,129,0.07)",
        horzAlign: "center",
        vertAlign: "center",
      },
    });
  }, [title, intervalSec, theme, ready]);

  const last = candles.at(-1);
  const r = readout || last;
  const prev = r ? candles[candles.findIndex((c) => c.time === r.time) - 1] : null;
  const chg = r && prev ? ((r.close - prev.close) / prev.close) * 100 : null;

  // The highest high and lowest low of the candles on screen, marked with their exact prices
  // (like Binance). Read from the real candles shown; redrawn when the view moves.
  const hlFrame = useRef(0);
  const overlayRef = useRef(overlayMarkers);
  overlayRef.current = overlayMarkers;
  useEffect(() => {
    markHighLow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayMarkers]);
  // price lines from the page (Chart Lab: levels, risk plan, volume profile); redrawn when they or the chart style change
  const overlayLineRefs = useRef([]);
  useEffect(() => {
    const x = s.current;
    if (!x?.candle) return undefined;
    const st = styleRef.current;
    const target = st === "bars" ? x.bars : st === "line" ? x.line : st === "area" ? x.area : st === "baseline" ? x.baseline : x.candle;
    const made = (overlayLines || [])
      .filter((l) => Number.isFinite(l.price) && l.price > 0)
      .slice(0, 24)
      .map((l) => ({ target, line: target.createPriceLine({ price: l.price * mult, color: l.color || "#facc15", lineWidth: l.width || 1, lineStyle: l.solid ? LineStyle.Solid : LineStyle.Dashed, axisLabelVisible: true, title: l.title || "" }) }));
    overlayLineRefs.current = made;
    return () => {
      for (const m of made) {
        try {
          m.target.removePriceLine(m.line);
        } catch {}
      }
    };
  }, [overlayLines, style, ready, mult]);
  const lastMarkTarget = useRef(null);
  // the H / L price texts, drawn as labels kept inside the chart (the library centres marker text on the
  // candle, so a high or low near either edge was cut off: "84,878.10" without its "H $")
  const [hlLabels, setHlLabels] = useState([]);
  function markHighLow() {
    if (hlFrame.current) return;
    hlFrame.current = requestAnimationFrame(() => {
      hlFrame.current = 0;
      const x = s.current;
      const main = charts.current.main;
      const list = candlesRef.current;
      if (!main || !x.candle) return;
      const st = styleRef.current;
      const target = st === "bars" ? x.bars : st === "line" ? x.line : st === "area" ? x.area : st === "baseline" ? x.baseline : x.candle;
      if (lastMarkTarget.current && lastMarkTarget.current !== target) lastMarkTarget.current.setMarkers([]);
      lastMarkTarget.current = target;
      const range = main.timeScale().getVisibleLogicalRange();
      if (!range || list.length < 3) {
        setHlLabels([]);
        return target.setMarkers([]);
      }
      const from = Math.max(0, Math.floor(range.from));
      const to = Math.min(list.length - 1, Math.ceil(range.to));
      let hi = -1, lo = -1;
      for (let i = from; i <= to; i++) {
        if (hi < 0 || list[i].high > list[hi].high) hi = i;
        if (lo < 0 || list[i].low < list[lo].low) lo = i;
      }
      if (hi < 0 || lo < 0 || list[hi].high === list[lo].low) {
        setHlLabels([]);
        return target.setMarkers([]);
      }
      const lineLike = st === "line" || st === "area" || st === "baseline";
      const f = fmtRef.current;
      const hiP = lineLike ? list[hi].close : list[hi].high;
      const loP = lineLike ? list[lo].close : list[lo].low;
      // tool markers from the page (Chart Lab: trades, signals, patterns), only on candles that exist
      const times = new Set(list.map((c) => c.time));
      const extra = (overlayRef.current || []).filter((m) => times.has(m.time));
      const marks = [
        { time: list[hi].time, position: "aboveBar", color: "#9ca3af", shape: "arrowDown", size: 0.6 },
        { time: list[lo].time, position: "belowBar", color: "#9ca3af", shape: "arrowUp", size: 0.6 },
        ...extra,
      ].sort((a, b) => a.time - b.time);
      target.setMarkers(marks);
      const ts = main.timeScale();
      const paneW = ts.width();
      const H = mainHRef.current;
      const paneH = H - (ts.height ? ts.height() : 28); // the time axis sits under the candles
      const place = (i, price, label, above) => {
        const cx = ts.timeToCoordinate(list[i].time);
        const cy = target.priceToCoordinate(price);
        if (cx == null || cy == null) return null;
        // a stray trade the scale doesn't stretch to: the label sits at the edge and says so
        const text = cy < 0 ? `${label} ↑ off scale` : cy > paneH ? `${label} ↓ off scale` : label;
        const w = text.length * 6.7 + 6;
        let left = Math.max(2, Math.min(paneW - w - 2, cx - w / 2));
        const top = Math.max(0, Math.min(paneH - 18, above ? cy - 30 : cy + 16));
        if (top < 44 && left < 50) left = 50; // clear of the corner full-screen button
        return { text, left, top, key: above ? "h" : "l" };
      };
      setHlLabels([place(hi, hiP, `H ${f(hiP)}`, true), place(lo, loP, `L ${f(loP)}`, false)].filter(Boolean));
    });
  }
  useEffect(() => () => hlFrame.current && cancelAnimationFrame(hlFrame.current), []);

  const openPriceMenu = (cx, cy) => {
    const el = mainEl.current, ser = getSeries();
    if (!el || !ser) return;
    const r = el.getBoundingClientRect();
    const y = cy - r.top;
    if (y < 0 || y > r.height) return;
    const p = ser.coordinateToPrice(y);
    const lc = candles[candles.length - 1]?.close;
    if (!(p > 0) || !(lc > 0)) return;
    setPmenu({ x: Math.min(Math.max(cx - r.left, 4), r.width - 236), y: Math.min(y, r.height - 150), shown: p, usd: p / mult, above: p > lc, n: Date.now() });
  };
  const getSeries = useCallback(() => {
    const st = styleRef.current;
    const x = s.current;
    return st === "bars" ? x.bars : st === "line" ? x.line : st === "area" ? x.area : st === "baseline" ? x.baseline : x.candle;
  }, []);

  // PNG of the chart with the drawings on it
  const snapshot = async () => {
    const main = charts.current.main;
    if (!main || !candles.length) return;
    try {
      const base = main.takeScreenshot();
      const head = 34;
      const out = document.createElement("canvas");
      out.width = base.width;
      out.height = base.height + head;
      const ctx = out.getContext("2d");
      const light = document.documentElement.classList.contains("light");
      ctx.fillStyle = light ? "#ffffff" : "#030806";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(base, 0, head);
      const svg = boxRef.current?.querySelector("svg[data-drawings]");
      if (svg && !hideDrawings && svg.childElementCount) {
        const scale = base.width / (mainEl.current?.clientWidth || base.width);
        const w = Math.round(svg.getBoundingClientRect().width), h = Math.round(svg.getBoundingClientRect().height);
        const clone = svg.cloneNode(true);
        clone.setAttribute("width", String(w));
        clone.setAttribute("height", String(h));
        clone.setAttribute("viewBox", `0 0 ${w} ${h}`);
        clone.removeAttribute("class");
        clone.removeAttribute("style");
        const xml = new XMLSerializer().serializeToString(clone);
        const img = new Image(w, h);
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
          img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
        });
        if (img.complete && img.naturalWidth) ctx.drawImage(img, 0, head, w * scale, h * scale);
      }
      ctx.fillStyle = light ? "#065f46" : "#a7f3d0";
      ctx.font = `bold ${Math.round(14 * (base.width / (mainEl.current?.clientWidth || base.width)))}px ui-monospace, monospace`;
      const tfTxt = TF_LABEL[intervalSec] || `${intervalSec}s`;
      ctx.fillText(`${title || "Chart"} · ${tfTxt} · ${fmtVal(last.close)} · ${new Date().toLocaleString()} · CreateCrypto`, 12, Math.round(head * 0.68));
      const a = document.createElement("a");
      a.download = `${(title || "chart").replace(/[^\w$-]+/g, "_")}-${tfTxt}.png`;
      a.href = out.toDataURL("image/png");
      a.click();
      setSnapMsg("Saved");
    } catch {
      setSnapMsg("Couldn't save");
    }
    setTimeout(() => setSnapMsg(""), 1800);
  };

  // Empty candles kept on the right for what a page draws into the future (Chart Lab: the range ahead)
  useEffect(() => {
    const ts = charts.current.main?.timeScale();
    const r = hasBars && ts?.getVisibleLogicalRange();
    if (!r) return;
    const want = countRef.current + (room > 0 ? room + 3 : 4);
    if (room > 0 ? r.to < want : r.to > want + 2 && r.from < countRef.current) showRange({ from: r.from + (want - r.to), to: want });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, hasBars]);
  function showRange(range) {
    Object.values(charts.current).forEach((c) => c?.timeScale().setVisibleLogicalRange(range));
  }
  const fitAll = () => {
    const n = candles.length;
    const main = charts.current.main;
    let w = 0;
    try { w = main?.paneSize?.().width || 0; } catch {}
    const span = Math.max(n + 6, Math.max(40, Math.min(160, Math.floor((w || 800) / 8))));
    if (n > span) Object.values(charts.current).forEach((c) => c.timeScale().fitContent());
    else showRange({ from: n + 4 - span, to: n + 4 });
  };
  // The page's own hand on the chart (Chart Lab's editor): the same switches as the toolbar, and the visitor's drawings
  if (control)
    control.current = {
      look: () => ({ style, scale: scaleMode, on, panes }),
      setLook: (l) => {
        if (l.style) setStyle(l.style);
        if (l.scale != null) setScaleMode(l.scale);
        if (l.on) setOn((v) => ({ ...v, ...l.on }));
        if (l.panes) pickPanes(l.panes);
      },
      // the times on screen (within the candles)
      view: () => {
        const r = charts.current.main?.timeScale().getVisibleLogicalRange();
        const n = candles.length;
        if (!r || !n) return null;
        const i = (v) => candles[Math.max(0, Math.min(n - 1, Math.round(v)))].time;
        return { from: i(r.from), to: i(r.to) };
      },
      last: (k) => showRange({ from: candles.length - k, to: candles.length + Math.max(2, room + 2, Math.round(k * 0.03)) }),
      between: (t0, t1, exact) => {
        const idx = (t) => {
          let lo = 0, hi = candles.length - 1;
          while (lo < hi) {
            const m = (lo + hi + 1) >> 1;
            if (candles[m].time <= t) lo = m;
            else hi = m - 1;
          }
          return lo;
        };
        const a = idx(t0), b = idx(t1), pad = exact ? 0 : Math.max(3, Math.round((b - a) * 0.12));
        showRange({ from: a - pad, to: b + pad });
      },
      zoom: (k) => {
        const r = charts.current.main?.timeScale().getVisibleLogicalRange();
        if (r) showRange({ from: r.to - (r.to - r.from) * k, to: r.to });
      },
      all: fitAll,
      now: () => charts.current.main?.timeScale().scrollToRealTime(),
      drawings: () => drawState.drawings,
      setDrawings: drawState.setDrawings,
      undo: drawState.undo,
      picture: snapshot,
      setFull,
    };

  const btn = (active) => `px-2 py-1 rounded-lg text-[10px] font-bold border transition ${active ? "bg-emerald-500/15 border-emerald-400/60 text-emerald-200" : "bg-[#08130e] border-emerald-900/60 text-gray-400 hover:text-white"}`;
  const indCount = OVERLAYS.filter((o) => o.id !== "vol" && on[o.id]).length + PANES.filter((p) => panes[p.id]).length + (oscId ? 1 : 0);
  const menuItem = (active) => `w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold ${active ? "text-white" : "text-gray-400 hover:text-white"}`;

  return (
    <div className={full ? "fixed inset-0 z-[80] bg-[#020604] p-2 sm:p-3 space-y-2 overflow-y-auto" : "space-y-2"}>
      {!full && (
        <button
          type="button"
          onClick={() => setToolsOpen((v) => !v)}
          aria-expanded={toolsOpen}
          className={`sm:hidden ${btn(toolsOpen || indCount > 0 || drawOpen)}`}
        >
          Chart tools{indCount ? ` · ${indCount}` : ""} <ChevronDown className={`w-3 h-3 inline transition ${toolsOpen ? "rotate-180" : ""}`} />
        </button>
      )}
      <div className={`${toolsOpen || full ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-1.5`}>
        <div className="relative">
          <button type="button" onClick={() => setTypeOpen((v) => !v)} aria-expanded={typeOpen} className={btn(true)}>
            {TYPES.find((t) => t.id === style)?.label} <ChevronDown className="w-3 h-3 inline" />
          </button>
          {typeOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setTypeOpen(false)} />
              <div className="absolute left-0 mt-1 w-40 z-30 bg-[#06100b] border border-emerald-500/40 rounded-xl shadow-2xl py-1">
                {TYPES.map((t) => (
                  <button key={t.id} type="button" onClick={() => { setStyle(t.id); setTypeOpen(false); }} className={menuItem(style === t.id)}>
                    {t.label}
                    {style === t.id && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="relative">
          <button type="button" onClick={() => setIndOpen((v) => !v)} aria-expanded={indOpen} className={btn(indOpen || indCount > 0)}>
            Indicators{indCount ? ` · ${indCount}` : ""}
          </button>
          {indOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setIndOpen(false)} />
              <div className="absolute left-0 mt-1 w-48 z-30 bg-[#06100b] border border-emerald-500/40 rounded-xl shadow-2xl py-1 max-h-[60vh] overflow-y-auto">
                {[...OVERLAYS.map((o) => ({ ...o, active: on[o.id], toggle: () => setOn((v) => ({ ...v, [o.id]: !v[o.id] })) })),
                  ...PANES.map((p) => ({ ...p, active: panes[p.id], toggle: () => setPanes((v) => ({ ...v, [p.id]: !v[p.id] })) })),
                  ...OSC.map((p) => ({ ...p, active: panes[p.id], toggle: () => pickPanes({ [p.id]: !panes[p.id] }) }))].map((o, i) => (
                  <React.Fragment key={o.id}>
                    {i === OVERLAYS.length && <div className="px-3 pt-1.5 pb-0.5 text-[9px] uppercase tracking-wider text-emerald-200/40 font-bold border-t border-emerald-900/60 mt-1">Panels below the chart</div>}
                    {i === OVERLAYS.length + PANES.length && <div className="px-3 pt-1.5 pb-0.5 text-[9px] uppercase tracking-wider text-emerald-200/40 font-bold border-t border-emerald-900/60 mt-1">One more panel (pick one)</div>}
                    <button type="button" onClick={o.toggle} className={menuItem(o.active)}>
                      <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: o.color, opacity: o.active ? 1 : 0.35 }} />{o.label}</span>
                      <span className={`w-3.5 h-3.5 rounded border ${o.active ? "bg-emerald-500 border-emerald-400" : "border-emerald-900"}`} />
                    </button>
                  </React.Fragment>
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
        <div className="flex bg-[#08130e] border border-emerald-900/60 rounded-lg p-0.5 text-[10px] font-bold" title="Price scale">
          {SCALES.map((sc) => (
            <button key={sc.id} type="button" onClick={() => setScaleMode(sc.id)} className={`px-1.5 py-0.5 rounded ${scaleMode === sc.id ? "bg-emerald-500 text-black" : "text-gray-400 hover:text-white"}`}>
              {sc.label}
            </button>
          ))}
        </div>
        <button type="button" title="Drawing tools" onClick={() => { setDrawOpen((v) => !v); setTool("cursor"); }} className={btn(drawOpen)}>
          <PencilRuler className="w-3 h-3 inline mr-0.5" /> Draw{drawState.drawings.length ? ` · ${drawState.drawings.length}` : ""}
        </button>
        <button type="button" title="Fit chart" onClick={fitAll} className={btn(false)}>
          <RotateCcw className="w-3 h-3 inline" />
        </button>
        <button type="button" title="Save chart as picture" onClick={snapshot} className={btn(!!snapMsg)}>
          <Camera className="w-3 h-3 inline" />{snapMsg ? ` ${snapMsg}` : ""}
        </button>
        <button type="button" title={full ? "Exit full screen (Esc)" : "Full screen"} onClick={() => setFull((v) => !v)} className={btn(full)}>
          {full ? <Minimize2 className="w-3 h-3 inline mr-0.5" /> : <Maximize2 className="w-3 h-3 inline mr-0.5" />}
          {full ? "Exit" : "Full screen"}
        </button>
      </div>

      <div className={`${toolsOpen || full ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-emerald-200/80 min-h-[18px]`}>
        {r ? (
          <>
            <span className="text-emerald-200/50">{intervalSec >= 86400 ? `${dayTime(r.time)} (UTC day)` : new Date(r.time * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: intervalSec < 60 ? "2-digit" : undefined })}</span>
            <span>O <b className="text-white">{fmtVal(r.open)}</b></span>
            <span>H <b className="text-emerald-400">{fmtVal(r.high)}</b></span>
            <span>L <b className="text-red-400">{fmtVal(r.low)}</b></span>
            <span>C <b className="text-white">{fmtVal(r.close)}</b></span>
            {chg != null && <b className={chg >= 0 ? "text-emerald-400" : "text-red-400"}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</b>}
            {r.volume > 0 && <span>Vol <b className="text-white">{compact(r.volume, "", "USD")}</b></span>}
            {!readout && <Countdown lastTime={last?.time} intervalSec={intervalSec} />}
            {style === "heikin" && <span className="text-amber-300/70" title="Heikin Ashi candles are averaged; these are the real candle's values">real OHLC shown</span>}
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
          maxH={mainH}
        />
      )}
      <div ref={boxRef} className="relative flex-1 min-w-0 bg-[#030806] rounded-xl border border-emerald-950/80 overflow-hidden">
        <button
          type="button"
          onClick={() => setFull((v) => !v)}
          title={full ? "Exit full screen (Esc)" : "Full screen"}
          aria-label={full ? "Exit full screen" : "Full screen"}
          className="absolute top-2 left-2 z-20 w-8 h-8 flex items-center justify-center rounded-lg border border-emerald-500/40 bg-[#06110c]/85 text-emerald-300 hover:text-white hover:border-emerald-400 active:scale-95 transition"
        >
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        {loading && candles.length === 0 && (
          <div className="chart-load absolute inset-0 z-10 overflow-hidden flex items-center justify-center bg-[#030806]/90">
            {/* a faint grid and a soft light passing over it: no candles are drawn until real ones arrive */}
            <span aria-hidden="true" className="chart-load-grid absolute inset-0" />
            <span aria-hidden="true" className="chart-load-sweep absolute inset-y-0 left-0 w-1/4" />
            {previewLine?.length >= 2 && <PreviewLine pts={previewLine} />}
            <span className={`flex items-center gap-2 text-xs font-semibold text-emerald-200/80 ${previewLine?.length >= 2 ? "absolute bottom-3 left-3 rounded-md bg-black/50 px-2 py-1" : "relative"}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {previewLine?.length >= 6 ? "Real 24h prices · candles loading…" : previewLine?.length >= 2 ? "Real prices since launch · candles loading…" : "Loading real candles…"}
            </span>
          </div>
        )}
        {!loading && candles.length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-emerald-300/60 pointer-events-none text-center px-4">
            {emptyText || "No real trade history yet. Candles appear as soon as this coin trades."}
          </div>
        )}
        <div
          className="relative"
          onContextMenu={(e) => {
            if (!(onPriceMenu || onAlertAt) || tool !== "cursor" || !candles.length) return;
            e.preventDefault();
            openPriceMenu(e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            if (!(onPriceMenu || onAlertAt) || tool !== "cursor" || !candles.length || e.touches.length !== 1) return;
            const t = e.touches[0];
            clearTimeout(pressRef.current?.id);
            pressRef.current = { x: t.clientX, y: t.clientY, id: setTimeout(() => openPriceMenu(t.clientX, t.clientY), 600) };
          }}
          onTouchMove={(e) => {
            const p = pressRef.current, t = e.touches[0];
            if (p && t && Math.hypot(t.clientX - p.x, t.clientY - p.y) > 10) clearTimeout(p.id);
          }}
          onTouchEnd={() => clearTimeout(pressRef.current?.id)}
        >
          {pmenu && (
            <PriceMenu
              m={pmenu}
              fmt={fmtVal}
              onClose={() => setPmenu(null)}
              onPriceMenu={onPriceMenu}
              onAlertAt={onAlertAt}
            />
          )}
          <div
            ref={mainEl}
            className="w-full"
            style={{ height: mainH }}
            data-bars={candles.length}
            data-last-time={last?.time || 0}
            data-last-close={last ? last.close / mult : 0}
            onWheel={() => markHighLow()}
            onPointerUp={() => markHighLow()}
          />
          {candles.length > 0 &&
            hlLabels.map((l) => (
              <span key={l.key} className="absolute z-[5] pointer-events-none whitespace-nowrap font-mono text-[11px] leading-none text-gray-400" style={{ left: l.left, top: l.top }}>
                {l.text}
              </span>
            ))}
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
              styleKey={`${style}|${scaleMode}`}
              onAlertAt={onAlertAt ? (p) => onAlertAt(p) : null}
              auto={autoShapes}
            />
          )}
          {awayFromNow && candles.length > 0 && (
            <button
              type="button"
              title="Go to the latest candle"
              onClick={() => charts.current.main?.timeScale().scrollToRealTime()}
              className="absolute bottom-9 z-[6] w-7 h-7 flex items-center justify-center rounded-full bg-emerald-500 text-black shadow-lg hover:bg-emerald-400"
              style={{ right: SCALE_W + 8 }}
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          )}
        </div>
        {PANES.map((p) => (
          <div key={p.id} className={panes[p.id] ? "border-t border-emerald-950/80" : "hidden"}>
            <div className="px-2 pt-1 text-[9px] font-mono" style={{ color: p.color }}>
              {p.id === "rsi" ? "RSI 14 · 70 / 30" : p.id === "macd" ? "MACD 12, 26, 9" : "Stochastic 14, 3, 3 · 80 / 20"}
            </div>
            <div ref={p.id === "rsi" ? rsiEl : p.id === "macd" ? macdEl : stochEl} className="w-full" style={{ height: PANE_H[p.id] }} />
          </div>
        ))}
        <div className={oscId ? "border-t border-emerald-950/80" : "hidden"}>
          <div className="px-2 pt-1 text-[9px] font-mono" style={{ color: OSC.find((o) => o.id === oscId)?.color }}>
            {OSC.find((o) => o.id === oscId)?.note || ""}
          </div>
          <div ref={oscEl} className="w-full" style={{ height: PANE_H.osc }} />
        </div>
      </div>
      </div>
    </div>
  );
}

const TF_LABEL = { 1: "1s", 5: "5s", 15: "15s", 30: "30s", 60: "1m", 300: "5m", 900: "15m", 3600: "1h", 14400: "4h", 86400: "1d", 604800: "1w" };

// The menu a right-click (long-press) on the chart opens: trade or set an alert at that price. A buy is offered only
// below the price now and a sell only above it: a limit order on the other side would fill at once at the market price.
function PriceMenu({ m, fmt, onClose, onPriceMenu, onAlertAt }) {
  const ref = useRef(null);
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => e.key === "Escape" && onClose();
    const t = setTimeout(() => { document.addEventListener("pointerdown", away); document.addEventListener("keydown", key); }, 0);
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [onClose]);
  const px = fmt(m.shown);
  const items = [];
  if (onPriceMenu?.buy && !m.above) items.push(["buy", `Buy the dip at ${px}`, "Limit order: fills if the price comes down to it", "text-emerald-300"]);
  if (onPriceMenu?.sell && m.above) items.push(["sell", `Take profit: sell at ${px}`, "Limit order: fills if the price goes up to it", "text-red-300"]);
  if (onAlertAt) items.push(["alert", `Alert when ${m.above ? "above" : "below"} ${px}`, "A notification while the site is open", "text-amber-200"]);
  items.push(["copy", `Copy price ${px}`, "", "text-gray-300"]);
  const pick = (k) => {
    if (k === "buy" || k === "sell") onPriceMenu.go(k, m.usd);
    else if (k === "alert") onAlertAt(m.usd);
    else navigator.clipboard?.writeText(String(+m.usd.toPrecision(6))).catch(() => {});
    onClose();
  };
  return (
    <div ref={ref} role="menu" className="absolute z-30 w-[232px] rounded-xl border border-emerald-800/70 bg-[#06110c] shadow-2xl shadow-black/60 p-1 text-[12px]" style={{ left: m.x, top: m.y }}>
      {items.map(([k, label, note, cls]) => (
        <button key={k} type="button" role="menuitem" onClick={() => pick(k)} className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-emerald-950/80">
          <span className={`block font-bold ${cls}`}>{label}</span>
          {note && <span className="block text-[10px] text-gray-500">{note}</span>}
        </button>
      ))}
    </div>
  );
}
