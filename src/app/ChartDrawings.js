"use client";

// Drawing tools for the Coin Analyzer chart (trend line, ray, horizontal and vertical lines,
// rectangle, Fibonacci retracement, price-range measure, brush, text), drawn on an SVG layer
// over lightweight-charts. Points are stored as real (time, price) pairs, so drawings stay on
// the same candles when the chart is scrolled, zoomed, switched to market-cap view or to
// another timeframe. Saved per coin in this browser. Drawings are the visitor's own notes:
// they never change the chart's real data.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MousePointer2, Slash, MoveUpRight, Minus, SeparatorVertical, Square, Ruler, Pencil, Type,
  Magnet, Eraser, Undo2, Trash2, Eye, EyeOff, ListOrdered, TrendingUp, TrendingDown, Rows2, Bell,
  Copy, Lock, Unlock, MoveHorizontal, Layers, X, MoveRight, Circle,
} from "lucide-react";
import { useTheme } from "./theme";

export const DRAW_TOOLS = [
  { id: "cursor", label: "Cursor", icon: MousePointer2 },
  { id: "trend", label: "Trend line", icon: Slash },
  { id: "ray", label: "Ray", icon: MoveUpRight },
  { id: "arrow", label: "Arrow", icon: MoveRight },
  { id: "hline", label: "Horizontal line", icon: Minus },
  { id: "vline", label: "Vertical line", icon: SeparatorVertical },
  { id: "rect", label: "Rectangle", icon: Square },
  { id: "ellipse", label: "Circle", icon: Circle },
  { id: "channel", label: "Parallel channel", icon: Rows2 },
  { id: "fib", label: "Fib retracement", icon: ListOrdered },
  { id: "long", label: "Long position (risk/reward)", icon: TrendingUp },
  { id: "short", label: "Short position (risk/reward)", icon: TrendingDown },
  { id: "measure", label: "Price range (measure)", icon: Ruler },
  { id: "brush", label: "Brush", icon: Pencil },
  { id: "text", label: "Text", icon: Type },
];

const TWO_POINT = new Set(["trend", "ray", "arrow", "rect", "ellipse", "fib", "measure", "channel", "long", "short"]);
// drawings that can carry a few words of the visitor's own
const LABELLED = new Set(["trend", "ray", "arrow", "hline", "vline", "rect", "ellipse", "channel"]);
const NAMES = Object.fromEntries(DRAW_TOOLS.map((t) => [t.id, t.label]));
const COLORS = ["#38bdf8", "#f59e0b", "#0ecb81", "#f6465d", "#c084fc", "#f472b6", "#e5e7eb"];
const DEFAULT_COLOR = { arrow: "#f59e0b", ellipse: "#f59e0b", trend: "#38bdf8", ray: "#38bdf8", hline: "#f59e0b", vline: "#c084fc", rect: "#38bdf8", fib: "#f59e0b", measure: "#0ecb81", brush: "#f472b6", text: "#e5e7eb", channel: "#38bdf8", long: "#0ecb81", short: "#f6465d" };
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const STORE = "pr_draw_v1:";
const MAX_DRAWINGS = 200;

export const uid = () => Math.random().toString(36).slice(2, 10);

function span(sec) {
  const s = Math.abs(Math.round(sec));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d${h ? ` ${h}h` : ""}`;
  if (h) return `${h}h${m ? ` ${m}m` : ""}`;
  if (m) return `${m}m`;
  return `${s}s`;
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Long/short: [entry, target, stop] (target and stop share the right edge). Channel: [a, b, c], where
// c sits at a's time and its price offset from a is the channel width.
export function shape(d) {
  if (d.pts.length !== 2) return d;
  const [a, b] = d.pts;
  if (d.type === "long" || d.type === "short") {
    const dist = Math.abs(b.p - a.p) || Math.abs(a.p) * 0.03;
    const up = d.type === "long" ? 1 : -1;
    return { ...d, pts: [a, { t: b.t, p: a.p + up * dist }, { t: b.t, p: a.p - up * dist }] };
  }
  if (d.type === "channel") {
    const off = b.p !== a.p ? -(b.p - a.p) * 0.5 : Math.abs(a.p) * 0.03;
    return { ...d, pts: [a, b, { t: a.t, p: a.p + off }] };
  }
  return d;
}

// Chart Lab drawings ("lab:" keys) last for this visit only: a page refresh starts every lab chart clean.
const VISIT = new Map();
const visitOnly = (key) => String(key).startsWith("lab:");
if (typeof window !== "undefined") {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORE + "lab:")) localStorage.removeItem(k); // drawings saved by older versions
    }
  } catch {}
}

function load(key) {
  if (!key || typeof window === "undefined") return [];
  if (visitOnly(key)) return VISIT.get(key) || [];
  try {
    const v = JSON.parse(localStorage.getItem(STORE + key) || "[]");
    return Array.isArray(v) ? v.filter((d) => d && d.type && Array.isArray(d.pts)) : [];
  } catch {
    return [];
  }
}

// The vertical tool strip shown beside the chart.
export function DrawToolbar({ tool, setTool, magnet, setMagnet, hidden, setHidden, onUndo, canUndo, onClear, count, maxH = 420 }) {
  const b = (active) =>
    `w-8 h-8 flex items-center justify-center rounded-lg transition ${active ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/60" : "text-gray-400 hover:text-white hover:bg-emerald-950/70"}`;
  return (
    <div className="flex flex-col items-center gap-0.5 p-0.5 bg-[#08130e] border border-emerald-900/60 rounded-xl select-none shrink-0 overflow-y-auto" style={{ maxHeight: maxH }}>
      {DRAW_TOOLS.map((t) => {
        const Icon = t.icon;
        return (
          <button key={t.id} type="button" title={t.label} aria-label={t.label} aria-pressed={tool === t.id} onClick={() => setTool(t.id)} className={b(tool === t.id)}>
            <Icon className="w-4 h-4" />
          </button>
        );
      })}
      <div className="w-6 h-px bg-emerald-900/70 my-0.5" />
      <button type="button" title="Magnet: snap to open, high, low or close" aria-pressed={magnet} onClick={() => setMagnet(!magnet)} className={b(magnet)}>
        <Magnet className="w-4 h-4" />
      </button>
      <button type="button" title="Eraser: tap a drawing to delete it" aria-pressed={tool === "eraser"} onClick={() => setTool(tool === "eraser" ? "cursor" : "eraser")} className={b(tool === "eraser")}>
        <Eraser className="w-4 h-4" />
      </button>
      <button type="button" title="Undo" disabled={!canUndo} onClick={onUndo} className={`${b(false)} disabled:opacity-30`}>
        <Undo2 className="w-4 h-4" />
      </button>
      <button type="button" title={hidden ? "Show drawings" : "Hide drawings"} onClick={() => setHidden(!hidden)} className={b(hidden)}>
        {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
      <button
        type="button"
        title="Delete all drawings"
        disabled={!count}
        onClick={() => {
          if (window.confirm("Delete all drawings on this coin?")) onClear();
        }}
        className={`${b(false)} disabled:opacity-30 hover:!text-red-400`}
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
}

// Drawings state for one coin: the list, undo history and saving.
export function useDrawings(storageKey) {
  const [drawings, setDrawingsRaw] = useState([]);
  const history = useRef([]);
  const [, bump] = useState(0);

  useEffect(() => {
    setDrawingsRaw(load(storageKey));
    history.current = [];
    bump((n) => n + 1);
  }, [storageKey]);

  const save = useCallback(
    (list) => {
      if (!storageKey) return;
      if (visitOnly(storageKey)) {
        if (list.length) VISIT.set(storageKey, list.slice(-MAX_DRAWINGS));
        else VISIT.delete(storageKey);
        return;
      }
      try {
        if (list.length) localStorage.setItem(STORE + storageKey, JSON.stringify(list.slice(-MAX_DRAWINGS)));
        else localStorage.removeItem(STORE + storageKey);
      } catch {}
    },
    [storageKey]
  );

  // record: push the current list on the undo stack first (false while dragging)
  const setDrawings = useCallback(
    (next, record = true) => {
      setDrawingsRaw((prev) => {
        const list = typeof next === "function" ? next(prev) : next;
        if (record && list !== prev) {
          history.current.push(prev);
          if (history.current.length > 60) history.current.shift();
        }
        save(list);
        return list;
      });
      if (record) bump((n) => n + 1);
    },
    [save]
  );

  const undo = useCallback(() => {
    const prev = history.current.pop();
    if (!prev) return;
    setDrawingsRaw(prev);
    save(prev);
    bump((n) => n + 1);
  }, [save]);

  const pushHistory = useCallback((list) => {
    history.current.push(list);
    if (history.current.length > 60) history.current.shift();
    bump((n) => n + 1);
  }, []);

  return { drawings, setDrawings, undo, canUndo: history.current.length > 0, pushHistory };
}


// Automatic drawings (Chart Lab, lab/layers.js): computed from real candles, drawn under the visitor's own and never
// saved. Words sit on a small plate in the text colour, with a mark in the drawing's colour beside them.
function autoEls(list, { tx, py, W, H, light }) {
  const ink = light ? "#0f172a" : "#e7f5ee";
  const plate = light ? "rgba(255,255,255,0.9)" : "rgba(3,8,6,0.84)";
  const dashOf = (d) => (d === "dash" ? "7 5" : d === "dot" ? "2 4" : undefined);
  const wide = (t, size = 10.5) => t.length * size * 0.56 + 13;
  const under = [];
  const lines = [];
  const words = [];
  const right = []; // labels at the right edge, moved apart below
  const boxes = []; // words already placed on the chart
  const word = (key, x, y, text, color, size = 10.5) => {
    const w = wide(text, size);
    return (
      <g key={key}>
        <rect x={x} y={y - 8} width={w} height={16} rx={4} fill={plate} />
        <rect x={x + 3} y={y - 4} width={3} height={8} rx={1.5} fill={color} />
        <text x={x + 9} y={y + 3.6} fontSize={size} fontWeight="600" fill={ink}>{text}</text>
      </g>
    );
  };
  const place = (key, cx, cy, text, color, above, size) => {
    const w = wide(text, size);
    if (cx < -w || cx > W + w) return;
    const x = Math.max(2, Math.min(W - w - 2, cx - w / 2));
    for (let k = 0; k < 5; k++) {
      const y = cy + (above ? -1 : 1) * (13 + k * 17);
      if (y < 9 || y > H - 9) break;
      if (boxes.some((b) => x < b.x + b.w && x + w > b.x && Math.abs(y - b.y) < 16)) continue;
      boxes.push({ x, w, y });
      words.push(word(key, x, y, text, color, size));
      return;
    }
  };
  const path = (pts) => pts.map((q) => ({ x: tx(q.t), y: py(q.p) })).filter((q) => q.x != null && q.y != null);
  list.forEach((s, i) => {
    const key = `a${i}`;
    if (s.k === "seg") {
      const [a, b] = [path([s.a])[0], path([s.b])[0]];
      if (!a || !b) return;
      let x2 = b.x;
      let y2 = b.y;
      if (s.ext === "r" && b.x > a.x && W > b.x) {
        x2 = W;
        y2 = a.y + ((b.y - a.y) * (W - a.x)) / (b.x - a.x);
      }
      if (Math.max(a.x, x2) < 0 || Math.min(a.x, x2) > W) return;
      lines.push(<line key={key} x1={a.x} y1={a.y} x2={x2} y2={y2} stroke={s.color} strokeWidth={s.width || 1.5} strokeDasharray={dashOf(s.dash)} strokeLinecap="round" />);
      if (s.label && x2 > 40) right.push({ key: `${key}t`, x: Math.min(W - 4, x2), y: a.x === x2 ? y2 : a.y + ((y2 - a.y) * (Math.min(W - 4, x2) - a.x)) / (x2 - a.x), text: s.label, color: s.color });
      if (s.midLabel) place(`${key}m`, (Math.max(0, a.x) + Math.min(W, x2)) / 2, (a.y + y2) / 2, s.midLabel, s.color, true, 10);
    } else if (s.k === "hl") {
      const y = py(s.p);
      const x1 = Math.max(0, tx(s.t0) ?? 0);
      if (y == null || y < -4 || y > H + 4 || x1 > W) return;
      lines.push(<line key={key} x1={x1} y1={y} x2={W} y2={y} stroke={s.color} strokeWidth={s.width || 1.3} strokeDasharray={dashOf(s.dash)} />);
      if (s.label) right.push({ key: `${key}t`, x: W - 4, y, text: s.label, color: s.color });
    } else if (s.k === "zone") {
      const x1 = tx(s.t0);
      const x2 = s.t1 ? tx(s.t1) : W;
      const y1 = py(s.hi);
      const y2 = py(s.lo);
      if (x1 == null || x2 == null || y1 == null || y2 == null || x2 < 0 || x1 > W) return;
      under.push(<rect key={key} x={x1} y={y1} width={Math.max(1, x2 - x1)} height={Math.max(2, y2 - y1)} rx={2} fill={s.color} fillOpacity={s.fill || 0.12} stroke={s.color} strokeOpacity={0.45} strokeWidth={1} />);
      if (s.label && y2 > 0 && y1 < H) right.push({ key: `${key}t`, x: W - 4, y: (Math.max(0, y1) + Math.min(H, y2)) / 2, text: s.label, color: s.color });
      if (s.topLabel && x2 - x1 > 26) place(`${key}t`, (x1 + x2) / 2, y1, s.topLabel, s.color, true, 10);
    } else if (s.k === "span") {
      const x1 = tx(s.t0);
      const x2 = tx(s.t1);
      if (x1 == null || x2 == null || x2 < 0 || x1 > W) return;
      under.push(<rect key={key} x={x1} y={0} width={Math.max(1, x2 - x1)} height={H} fill={s.color} fillOpacity={s.fill || 0.08} />);
      if (s.topLabel) place(`${key}t`, (Math.max(0, x1) + Math.min(W, x2)) / 2, 0, s.topLabel, s.color, false, 10);
    } else if (s.k === "poly") {
      const q = path(s.pts);
      if (q.length < 2) return;
      lines.push(<polyline key={key} points={q.map((z) => `${z.x.toFixed(1)},${z.y.toFixed(1)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={s.width || 1.6} strokeOpacity={s.opacity || 1} strokeDasharray={dashOf(s.dash)} strokeLinejoin="round" strokeLinecap="round" />);
      if (s.dots) q.forEach((z, k) => lines.push(<circle key={`${key}d${k}`} cx={z.x} cy={z.y} r={3.5} fill={s.color} stroke={light ? "#fff" : "#030806"} strokeWidth={1.5} />));
      const e = q.at(-1);
      if (s.label && e.x > 30) right.push({ key: `${key}t`, x: Math.min(W - 4, e.x), y: e.y, text: s.label, color: s.color });
    } else if (s.k === "band") {
      const up = path(s.pts.map((z) => ({ t: z.t, p: z.hi })));
      const lo = path(s.pts.map((z) => ({ t: z.t, p: z.lo })));
      if (up.length < 2 || lo.length < 2) return;
      under.push(<polygon key={key} points={[...up, ...lo.reverse()].map((z) => `${z.x.toFixed(1)},${z.y.toFixed(1)}`).join(" ")} fill={s.color} fillOpacity={s.fill || 0.1} />);
    } else if (s.k === "tag") {
      const x = tx(s.t);
      const y = py(s.p);
      if (x != null && y != null) place(key, x, y, s.text, s.color, s.above, s.big ? 11.5 : 10.5);
    } else if (s.k === "profile") {
      const room = Math.min(190, W * 0.24);
      for (const [k, r] of s.rows.entries()) {
        const y1 = py(r.hi);
        const y2 = py(r.lo);
        if (y1 == null || y2 == null || y2 < 0 || y1 > H || !(r.v > 0)) continue;
        const w = (r.v / s.max) * room;
        const b = (r.buy / r.v) * w;
        const h = Math.max(1, y2 - y1 - 1);
        const o = r.core ? 0.42 : 0.2;
        under.push(<rect key={`${key}g${k}`} x={0} y={y1} width={b} height={h} fill="#0ecb81" fillOpacity={o} />);
        under.push(<rect key={`${key}r${k}`} x={b} y={y1} width={Math.max(0, w - b)} height={h} fill="#f6465d" fillOpacity={o} />);
      }
    }
  });
  // labels at the right edge never sit on each other; one that can't stay beside its line is left out, so a name never
  // stands at a price it doesn't belong to
  for (const r of right) {
    if (r.y < -12 || r.y > H + 12) continue;
    const w = wide(r.text);
    const x = r.x - w;
    const y = [0, -9, 9, -17, 17].map((d) => Math.max(9, Math.min(H - 9, r.y + d))).find((v) => !boxes.some((b) => x < b.x + b.w && x + w > b.x && Math.abs(v - b.y) < 16));
    if (y == null) continue;
    boxes.push({ x, w, y });
    words.push(word(r.key, x, y, r.text, r.color));
  }
  return [...under, ...lines, ...words];
}

// The SVG layer over the main chart. chartRef/seriesRef point at the lightweight-charts objects.
export function DrawingLayer({ chartRef, getSeries, ready, candles, intervalSec, mult = 1, fmt, tool, setTool, magnet, hidden, state, height, styleKey = "", onAlertAt, auto = null }) {
  const light = useTheme() === "light";
  const { drawings, setDrawings, pushHistory } = state;
  const wrap = useRef(null);
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState(null);
  const [sel, setSel] = useState(null);
  const draftRef = useRef(null);
  draftRef.current = draft;
  const candlesRef = useRef(candles);
  candlesRef.current = candles;
  const ivRef = useRef(intervalSec);
  ivRef.current = intervalSec || 60;
  const multRef = useRef(mult);
  multRef.current = mult || 1;
  const magnetRef = useRef(magnet);
  magnetRef.current = magnet;
  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;
  const downAt = useRef(null);
  const drag = useRef(null);
  const [alertMsg, setAlertMsg] = useState("");
  const [listOpen, setListOpen] = useState(false);

  // Chart type or price scale changed: positions move, so redraw on the next frame
  useEffect(() => {
    const id = requestAnimationFrame(() => setTick((t) => t + 1));
    return () => cancelAnimationFrame(id);
  }, [styleKey]);

  // Redraw when the chart scrolls, zooms, resizes or its price scale moves
  useEffect(() => {
    const chart = chartRef.current?.main;
    if (!ready || !chart) return;
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setTick((t) => t + 1);
      });
    };
    let lastKey = "";
    const checkScale = () => {
      const ser = getSeries();
      const c = candlesRef.current;
      if (!ser || !c.length) return;
      const key = `${ser.priceToCoordinate(c[c.length - 1].close)}|${ser.priceToCoordinate(c[0].close)}`;
      if (key !== lastKey) {
        lastKey = key;
        schedule();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(schedule);
    chart.subscribeCrosshairMove(checkScale);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    if (wrap.current) ro?.observe(wrap.current);
    const iv = setInterval(checkScale, 1000);
    return () => {
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(schedule);
      chart.unsubscribeCrosshairMove(checkScale);
      ro?.disconnect();
      clearInterval(iv);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ready, chartRef, getSeries]);

  // time <-> x through the chart's logical (bar index) scale, so points past the last candle work
  const timeToX = useCallback(
    (t) => {
      const chart = chartRef.current?.main;
      const c = candlesRef.current;
      const n = c.length;
      if (!chart || !n || !Number.isFinite(t)) return null;
      const iv = ivRef.current;
      let logical;
      if (t <= c[0].time) logical = (t - c[0].time) / iv;
      else if (t >= c[n - 1].time) logical = n - 1 + (t - c[n - 1].time) / iv;
      else {
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (c[mid].time <= t) lo = mid;
          else hi = mid;
        }
        logical = lo + (t - c[lo].time) / (c[hi].time - c[lo].time || 1);
      }
      return chart.timeScale().logicalToCoordinate(logical);
    },
    [chartRef]
  );

  const toPoint = useCallback(
    (x, y) => {
      const chart = chartRef.current?.main;
      const ser = getSeries();
      const c = candlesRef.current;
      const n = c.length;
      if (!chart || !ser || !n) return null;
      const logical = chart.timeScale().coordinateToLogical(x);
      const price = ser.coordinateToPrice(y);
      if (logical == null || price == null) return null;
      const iv = ivRef.current;
      const m = multRef.current;
      if (magnetRef.current) {
        const i = Math.max(0, Math.min(n - 1, Math.round(logical)));
        const bar = c[i];
        const best = [bar.open, bar.high, bar.low, bar.close].reduce((a, v) => (Math.abs(v - price) < Math.abs(a - price) ? v : a), bar.close);
        const t = Math.round(logical) > n - 1 ? c[n - 1].time + (Math.round(logical) - (n - 1)) * iv : bar.time;
        return { t, p: best / m };
      }
      let t;
      if (logical <= 0) t = c[0].time + logical * iv;
      else if (logical >= n - 1) t = c[n - 1].time + (logical - (n - 1)) * iv;
      else {
        const lo = Math.floor(logical);
        t = c[lo].time + (logical - lo) * (c[lo + 1].time - c[lo].time);
      }
      return { t, p: price / m };
    },
    [chartRef, getSeries]
  );

  const xy = useCallback(
    (pt) => {
      const ser = getSeries();
      if (!ser || !pt) return null;
      const x = timeToX(pt.t);
      const y = ser.priceToCoordinate(pt.p * multRef.current);
      return x == null || y == null ? null : { x, y };
    },
    [getSeries, timeToX]
  );

  // Width of the plot area (without the price axis). timeScale().width() reads 0 while the
  // main pane's time axis is hidden (an indicator panel is open below), so use paneSize first.
  const plotW = (() => {
    const ch = ready && chartRef.current?.main;
    if (!ch) return 0;
    try {
      const w = ch.paneSize?.().width || ch.timeScale().width();
      if (w) return w;
    } catch {}
    const box = wrap.current?.clientWidth || 0;
    return Math.max(0, box - (ch.priceScale("right").width() || 0));
  })();

  const hitTest = useCallback(
    (x, y) => {
      const list = drawingsRef.current;
      for (let k = list.length - 1; k >= 0; k--) {
        const d = list[k];
        if (d.hidden) continue;
        const ps = d.pts.map(xy);
        if (ps.some((p) => !p)) continue;
        const [a, b] = ps;
        let dist = Infinity;
        if (d.type === "hline") dist = Math.abs(y - a.y);
        else if (d.type === "vline") dist = Math.abs(x - a.x);
        else if (d.type === "trend" && d.extend) {
          const k2 = 4000 / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
          dist = distToSeg(x, y, a.x - (b.x - a.x) * k2, a.y - (b.y - a.y) * k2, a.x + (b.x - a.x) * k2, a.y + (b.y - a.y) * k2);
        } else if (d.type === "trend" || d.type === "arrow") dist = distToSeg(x, y, a.x, a.y, b.x, b.y);
        else if (d.type === "ellipse") {
          const rx = Math.max(4, Math.abs(b.x - a.x) / 2), ry = Math.max(4, Math.abs(b.y - a.y) / 2);
          const k2 = Math.hypot((x - (a.x + b.x) / 2) / rx, (y - (a.y + b.y) / 2) / ry);
          dist = Math.abs(k2 - 1) * Math.min(rx, ry);
        }
        else if (d.type === "ray") {
          const k2 = 4000 / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
          dist = distToSeg(x, y, a.x, a.y, a.x + (b.x - a.x) * k2, a.y + (b.y - a.y) * k2);
        } else if (d.type === "rect" || d.type === "measure") {
          const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
          const inside = x >= x1 - 6 && x <= x2 + 6 && y >= y1 - 6 && y <= y2 + 6;
          const edge = Math.min(Math.abs(x - x1), Math.abs(x - x2), Math.abs(y - y1), Math.abs(y - y2));
          dist = inside ? (d.type === "measure" ? 0 : edge) : Infinity;
        } else if (d.type === "fib") {
          const x1 = Math.min(a.x, b.x) - 6, x2 = Math.max(a.x, b.x, plotW) + 6;
          if (x >= x1 && x <= x2) for (const L of FIB) dist = Math.min(dist, Math.abs(y - (b.y + (a.y - b.y) * L)));
        } else if (d.type === "long" || d.type === "short") {
          const c = ps[2];
          const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(b.y, c.y), y2 = Math.max(b.y, c.y);
          dist = x >= x1 - 6 && x <= x2 + 6 && y >= y1 - 6 && y <= y2 + 6 ? 0 : Infinity;
        } else if (d.type === "channel") {
          const off = d.pts[2].p - d.pts[0].p;
          const a2 = xy({ t: d.pts[0].t, p: d.pts[0].p + off }), b2 = xy({ t: d.pts[1].t, p: d.pts[1].p + off });
          dist = distToSeg(x, y, a.x, a.y, b.x, b.y);
          if (a2 && b2) dist = Math.min(dist, distToSeg(x, y, a2.x, a2.y, b2.x, b2.y));
        } else if (d.type === "brush") {
          for (let i = 1; i < ps.length; i++) dist = Math.min(dist, distToSeg(x, y, ps[i - 1].x, ps[i - 1].y, ps[i].x, ps[i].y));
        } else if (d.type === "text") {
          const w = Math.max(30, (d.text || "").length * 7.5);
          dist = x >= a.x - 4 && x <= a.x + w + 8 && y >= a.y - 18 && y <= a.y + 6 ? 0 : Infinity;
        }
        if (dist <= 8) return d.id;
      }
      return null;
    },
    [xy, plotW]
  );

  const commit = useCallback(
    (d) => {
      const id = uid();
      setDrawings((prev) => [...prev, shape({ id, color: DEFAULT_COLOR[d.type] || COLORS[0], ...d })].slice(-MAX_DRAWINGS));
      setDraft(null);
      setSel(id);
      setTool("cursor");
    },
    [setDrawings, setTool]
  );

  const local = (e) => {
    const r = wrap.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // Drawing mode: the layer takes the pointer
  const onDown = (e) => {
    if (tool === "cursor") return;
    e.preventDefault();
    const { x, y } = local(e);
    if (tool === "eraser") {
      const id = hitTest(x, y);
      if (id) setDrawings((prev) => prev.filter((d) => d.id !== id));
      return;
    }
    const pt = toPoint(x, y);
    if (!pt) return;
    if (tool === "hline" || tool === "vline") return commit({ type: tool, pts: [pt] });
    if (tool === "text") {
      const text = (window.prompt("Text for the chart") || "").trim().slice(0, 80);
      if (text) commit({ type: "text", pts: [pt], text });
      else setTool("cursor");
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (tool === "brush") {
      setDraft({ type: "brush", pts: [pt], lx: x, ly: y });
      return;
    }
    if (TWO_POINT.has(tool)) {
      const cur = draftRef.current;
      if (cur && cur.type === tool && cur.placing) return commit({ type: tool, pts: [cur.pts[0], pt] });
      downAt.current = { x, y };
      setDraft({ type: tool, pts: [pt, pt] });
    }
  };

  const onMove = (e) => {
    const cur = draftRef.current;
    if (!cur) return;
    const { x, y } = local(e);
    const pt = toPoint(x, y);
    if (!pt) return;
    if (cur.type === "brush") {
      if (Math.hypot(x - cur.lx, y - cur.ly) < 3) return;
      setDraft({ ...cur, pts: [...cur.pts, pt], lx: x, ly: y });
    } else setDraft({ ...cur, pts: [cur.pts[0], pt] });
  };

  const onUp = (e) => {
    const cur = draftRef.current;
    if (!cur) return;
    const { x, y } = local(e);
    if (cur.type === "brush") {
      if (cur.pts.length > 1) commit({ type: "brush", pts: cur.pts });
      else setDraft(null);
      return;
    }
    if (cur.placing) return;
    const d0 = downAt.current;
    if (d0 && Math.hypot(x - d0.x, y - d0.y) > 6) {
      const pt = toPoint(x, y) || cur.pts[1];
      commit({ type: cur.type, pts: [cur.pts[0], pt] });
    } else setDraft({ ...cur, placing: true }); // tap-tap: wait for the second point
  };

  // Cursor mode: grab a drawing (or one of its handles) to move it; otherwise the chart gets the pointer
  const onDownCapture = (e) => {
    if (tool !== "cursor" || hidden || e.button > 0) return;
    if (!wrap.current || e.target?.closest?.("[data-draw-ui]")) return;
    const { x, y } = local(e);
    if (x > plotW) return;
    let handle = -1;
    let id = null;
    const selD = drawingsRef.current.find((d) => d.id === sel);
    if (selD && selD.type !== "brush") {
      selD.pts.forEach((p, i) => {
        const q = xy(p);
        if (q && Math.hypot(q.x - x, q.y - y) <= 11) handle = i;
      });
      if (handle >= 0) id = sel;
    }
    if (!id) id = hitTest(x, y);
    if (!id) {
      if (sel) setSel(null);
      return;
    }
    setSel(id);
    if (drawingsRef.current.find((d) => d.id === id)?.locked) return;
    const chart = chartRef.current?.main;
    chart?.applyOptions({ handleScroll: false, handleScale: false });
    const start = toPoint(x, y);
    const orig = drawingsRef.current.find((d) => d.id === id);
    if (!start || !orig) return;
    drag.current = { id, handle, start, orig, before: drawingsRef.current, moved: false };
    const move = (ev) => {
      const g = drag.current;
      if (!g || !wrap.current) return;
      ev.preventDefault?.();
      const l = local(ev);
      const now = toPoint(l.x, l.y);
      if (!now) return;
      g.moved = true;
      const dt = now.t - g.start.t, dp = now.p - g.start.p;
      let pts;
      const o = g.orig.pts;
      if (g.handle < 0) pts = o.map((p) => ({ t: p.t + dt, p: p.p + dp }));
      else if ((g.orig.type === "long" || g.orig.type === "short") && g.handle > 0) pts = [o[0], { t: now.t, p: g.handle === 1 ? now.p : o[1].p }, { t: now.t, p: g.handle === 2 ? now.p : o[2].p }];
      else if (g.orig.type === "channel" && g.handle === 2) pts = [o[0], o[1], { t: o[0].t, p: now.p }];
      else if (g.orig.type === "channel" && g.handle === 0) pts = [now, o[1], { t: now.t, p: now.p + (o[2].p - o[0].p) }];
      else pts = o.map((p, i) => (i === g.handle ? now : p));
      setDrawings((prev) => prev.map((d) => (d.id === g.id ? { ...d, pts } : d)), false);
    };
    const up = () => {
      const g = drag.current;
      if (g?.moved) pushHistory(g.before);
      drag.current = null;
      chart?.applyOptions({ handleScroll: true, handleScale: true });
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // The chart's own canvas sits beside this layer, so listen on the shared parent in the capture
  // phase: a press on a drawing is taken before the chart starts panning.
  const downCaptureRef = useRef(onDownCapture);
  downCaptureRef.current = onDownCapture;
  useEffect(() => {
    const host = wrap.current?.parentElement;
    if (!host) return;
    const fn = (e) => downCaptureRef.current(e);
    host.addEventListener("pointerdown", fn, true);
    return () => host.removeEventListener("pointerdown", fn, true);
  }, []);

  // Keyboard: Delete removes the selected drawing, Escape cancels
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        setDrawings((prev) => prev.filter((d) => d.id !== sel));
        setSel(null);
      } else if (e.key === "Escape") {
        setDraft(null);
        setSel(null);
        setTool("cursor");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, setDrawings, setTool]);

  useEffect(() => {
    if (tool !== "cursor") setSel(null);
    if (!TWO_POINT.has(tool) && tool !== "brush") setDraft(null);
  }, [tool]);

  const f = (p) => fmt(p * multRef.current);

  const shapes = useMemo(() => {
    if (!ready || hidden) return null;
    const list = draft ? [...drawings, shape({ id: "__draft", color: DEFAULT_COLOR[draft.type], ...draft })] : drawings;
    const H = height;
    return list.map((d) => {
      if (d.hidden) return null;
      const ps = d.pts.map(xy);
      if (ps.some((p) => !p)) return null;
      const [a, b] = ps;
      const c = d.color || "#38bdf8";
      const isSel = d.id === sel;
      const sw = (d.width || 1.6) + (isSel ? 0.6 : 0);
      const dashOf = (def) => (d.dash === "dash" ? "7 5" : d.dash === "dot" ? "1.5 4" : d.dash === "solid" ? undefined : def);
      const handles = isSel && d.type !== "brush" ? ps.map((p, i) => <circle key={"h" + i} cx={p.x} cy={p.y} r={5} fill="#030806" stroke={c} strokeWidth={2} />) : null;
      let body = null;
      if (d.type === "trend" && d.extend) {
        const k = 4000 / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        body = <line x1={a.x - (b.x - a.x) * k} y1={a.y - (b.y - a.y) * k} x2={a.x + (b.x - a.x) * k} y2={a.y + (b.y - a.y) * k} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} strokeLinecap="round" />;
      } else if (d.type === "trend") body = <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} strokeLinecap="round" />;
      else if (d.type === "arrow") {
        const g = Math.atan2(b.y - a.y, b.x - a.x), s = 9 + sw * 1.5;
        const wing = (z) => `${b.x - s * Math.cos(g + z)},${b.y - s * Math.sin(g + z)}`;
        body = (
          <>
            <line x1={a.x} y1={a.y} x2={b.x - s * 0.7 * Math.cos(g)} y2={b.y - s * 0.7 * Math.sin(g)} stroke={c} strokeWidth={sw + 0.4} strokeDasharray={dashOf()} strokeLinecap="round" />
            <polygon points={`${b.x},${b.y} ${wing(0.45)} ${wing(-0.45)}`} fill={c} />
          </>
        );
      } else if (d.type === "ellipse") {
        body = <ellipse cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} rx={Math.abs(b.x - a.x) / 2} ry={Math.abs(b.y - a.y) / 2} fill={c} fillOpacity={d.fill ?? 0.1} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} />;
      } else if (d.type === "ray") {
        const k = 4000 / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        body = <line x1={a.x} y1={a.y} x2={a.x + (b.x - a.x) * k} y2={a.y + (b.y - a.y) * k} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} strokeLinecap="round" />;
      } else if (d.type === "hline") {
        const label = f(d.pts[0].p);
        const w = label.length * 6.6 + 10;
        body = (
          <>
            <line x1={0} y1={a.y} x2={plotW} y2={a.y} stroke={c} strokeWidth={sw} strokeDasharray={dashOf("6 4")} />
            <rect x={plotW - w - 2} y={a.y - 9} width={w} height={18} rx={4} fill={c} />
            <text x={plotW - 7} y={a.y + 4} textAnchor="end" fontSize="10.5" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#030806">{label}</text>
          </>
        );
      } else if (d.type === "vline") body = <line x1={a.x} y1={0} x2={a.x} y2={H} stroke={c} strokeWidth={sw} strokeDasharray={dashOf("6 4")} />;
      else if (d.type === "rect") {
        body = <rect x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)} width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)} fill={c} fillOpacity={d.fill ?? 0.12} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} />;
      } else if (d.type === "fib") {
        const x1 = Math.min(a.x, b.x);
        const fibCols = ["#9ca3af", "#f6465d", "#f59e0b", "#0ecb81", "#38bdf8", "#c084fc", "#9ca3af"];
        body = (
          <>
            {FIB.slice(0, -1).map((L, i) => {
              const y1 = b.y + (a.y - b.y) * L, y2 = b.y + (a.y - b.y) * FIB[i + 1];
              return <rect key={"f" + L} x={x1} y={Math.min(y1, y2)} width={Math.max(0, plotW - x1)} height={Math.abs(y2 - y1)} fill={fibCols[i + 1]} fillOpacity={0.06} />;
            })}
            {FIB.map((L, i) => {
              const yy = b.y + (a.y - b.y) * L;
              const price = d.pts[1].p + (d.pts[0].p - d.pts[1].p) * L;
              return (
                <g key={"l" + L}>
                  <line x1={x1} y1={yy} x2={plotW} y2={yy} stroke={fibCols[i]} strokeWidth={isSel ? 1.6 : 1.1} />
                  <text x={x1 + 4} y={yy - 3} fontSize="10" fontFamily="ui-monospace, monospace" fill={fibCols[i]}>{`${L} (${f(price)})`}</text>
                </g>
              );
            })}
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c} strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
          </>
        );
      } else if (d.type === "measure") {
        const [p1, p2] = d.pts;
        const up = p2.p >= p1.p;
        const col = up ? "#0ecb81" : "#f6465d";
        const pct = p1.p ? ((p2.p - p1.p) / p1.p) * 100 : 0;
        const chart = chartRef.current?.main;
        const l1 = chart?.timeScale().coordinateToLogical(a.x), l2 = chart?.timeScale().coordinateToLogical(b.x);
        const bars = l1 != null && l2 != null ? Math.round(l2 - l1) : 0;
        const lines = [`${up ? "+" : ""}${f(p2.p - p1.p).replace("$-", "-$")} (${up ? "+" : ""}${pct.toFixed(2)}%)`, `${bars} bars, ${span(p2.t - p1.t)}`];
        const bw = Math.max(...lines.map((s) => s.length)) * 6.4 + 14;
        const bx = (a.x + b.x) / 2 - bw / 2;
        const by = up ? Math.min(a.y, b.y) - 40 : Math.max(a.y, b.y) + 6;
        const midX = (a.x + b.x) / 2;
        body = (
          <>
            <rect x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)} width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)} fill={col} fillOpacity={0.14} />
            <line x1={midX} y1={a.y} x2={midX} y2={b.y} stroke={col} strokeWidth={1.4} />
            <line x1={a.x} y1={(a.y + b.y) / 2} x2={b.x} y2={(a.y + b.y) / 2} stroke={col} strokeWidth={1} strokeDasharray="3 3" />
            <rect x={bx} y={by} width={bw} height={34} rx={6} fill={col} />
            {lines.map((s, i) => (
              <text key={i} x={midX} y={by + 14 + i * 13} textAnchor="middle" fontSize="10.5" fontWeight={i ? 500 : 800} fontFamily="ui-monospace, monospace" fill="#030806">{s}</text>
            ))}
          </>
        );
      } else if (d.type === "long" || d.type === "short") {
        const [e, tg, sp] = d.pts;
        const c2 = ps[2];
        const x1 = Math.min(a.x, b.x), w = Math.max(2, Math.abs(b.x - a.x));
        const gain = e.p ? ((tg.p - e.p) / e.p) * 100 : 0, loss = e.p ? ((sp.p - e.p) / e.p) * 100 : 0;
        const rr = Math.abs(e.p - sp.p) ? Math.abs(tg.p - e.p) / Math.abs(e.p - sp.p) : 0;
        const lbl = (txt, y, col) => {
          const lw = txt.length * 6.3 + 12;
          return (
            <g>
              <rect x={x1 + w / 2 - lw / 2} y={y - 9} width={lw} height={18} rx={4} fill={col} />
              <text x={x1 + w / 2} y={y + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#030806">{txt}</text>
            </g>
          );
        };
        const tUp = b.y < a.y;
        body = (
          <>
            <rect x={x1} y={Math.min(a.y, b.y)} width={w} height={Math.abs(b.y - a.y)} fill="#0ecb81" fillOpacity={0.16} />
            <rect x={x1} y={Math.min(a.y, c2.y)} width={w} height={Math.abs(c2.y - a.y)} fill="#f6465d" fillOpacity={0.16} />
            <line x1={x1} y1={a.y} x2={x1 + w} y2={a.y} stroke="#e5e7eb" strokeWidth={1.2} />
            {lbl(`Target ${f(tg.p)} (${gain >= 0 ? "+" : ""}${gain.toFixed(2)}%)`, tUp ? b.y - 12 : b.y + 12, "#0ecb81")}
            {lbl(`Stop ${f(sp.p)} (${loss >= 0 ? "+" : ""}${loss.toFixed(2)}%)`, tUp ? c2.y + 12 : c2.y - 12, "#f6465d")}
            {lbl(`${d.type === "long" ? "Long" : "Short"} ${f(e.p)} · R:R ${rr.toFixed(2)}`, a.y + (tUp ? 12 : -12), "#e5e7eb")}
          </>
        );
      } else if (d.type === "channel") {
        const off = d.pts[2].p - d.pts[0].p;
        const a2 = xy({ t: d.pts[0].t, p: d.pts[0].p + off }), b2 = xy({ t: d.pts[1].t, p: d.pts[1].p + off });
        const am = xy({ t: d.pts[0].t, p: d.pts[0].p + off / 2 }), bm = xy({ t: d.pts[1].t, p: d.pts[1].p + off / 2 });
        body = a2 && b2 ? (
          <>
            <polygon points={`${a.x},${a.y} ${b.x},${b.y} ${b2.x},${b2.y} ${a2.x},${a2.y}`} fill={c} fillOpacity={0.1} />
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} />
            <line x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} stroke={c} strokeWidth={sw} strokeDasharray={dashOf()} />
            {am && bm && <line x1={am.x} y1={am.y} x2={bm.x} y2={bm.y} stroke={c} strokeWidth={1} strokeDasharray="4 4" opacity={0.6} />}
          </>
        ) : null;
      } else if (d.type === "brush") {
        body = <polyline points={ps.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={c} strokeWidth={(d.width || 2.2) + (isSel ? 0.8 : 0)} strokeDasharray={dashOf()} strokeLinecap="round" strokeLinejoin="round" />;
      } else if (d.type === "text") {
        const w = Math.max(30, (d.text || "").length * 7.5 * ((d.size || 12.5) / 12.5)) + 8;
        body = (
          <>
            <rect x={a.x - 4} y={a.y - 16} width={w} height={21} rx={5} fill="#030806" fillOpacity={0.75} stroke={isSel ? c : "none"} />
            <text x={a.x} y={a.y} fontSize={d.size || 12.5} fontWeight="700" fill={c}>{d.text}</text>
          </>
        );
      }
      let words = null;
      if (d.text && LABELLED.has(d.type)) {
        const w = d.text.length * 6.1 + 8;
        const right = d.type === "ray" ? { x: plotW, y: b.x > a.x ? a.y + ((b.y - a.y) * (plotW - a.x)) / (b.x - a.x) : b.y } : d.type === "hline" ? { x: plotW - (f(d.pts[0].p).length * 6.6 + 16), y: a.y } : null;
        const x = right ? right.x - w - 4 : d.type === "vline" ? a.x + 5 : (Math.min(a.x, b.x) + Math.max(a.x, b.x)) / 2 - w / 2;
        const y = right ? right.y - 6 : d.type === "vline" ? 24 : d.type === "rect" || d.type === "ellipse" ? Math.min(a.y, b.y) - 6 : (a.y + b.y) / 2 - 8;
        words = (
          <g>
            <rect x={x} y={y - 11} width={w} height={15} rx={4} fill={light ? "rgba(255,255,255,0.88)" : "rgba(3,8,6,0.8)"} />
            <text x={x + 4} y={y} fontSize="10.5" fontWeight="600" fill={light ? "#0f172a" : "#e7f5ee"}>{d.text}</text>
          </g>
        );
      }
      return (
        <g key={d.id} opacity={d.id === "__draft" ? 0.85 : 1}>
          {body}
          {words}
          {handles}
        </g>
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawings, draft, sel, tick, ready, hidden, plotW, height, mult, fmt, xy, styleKey, light]);

  const autoShapes = useMemo(() => {
    const ser = ready && getSeries();
    if (!ser || !auto?.length || !plotW) return null;
    return autoEls(auto, { tx: timeToX, py: (p) => ser.priceToCoordinate(p * multRef.current), W: plotW, H: height, light });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, tick, ready, plotW, height, mult, timeToX, getSeries, styleKey, light, candles]);

  const selD = drawings.find((d) => d.id === sel);
  const drawing = tool !== "cursor";
  const edit = (patch, record = true) => setDrawings((prev) => prev.map((d) => (d.id === sel ? { ...d, ...patch } : d)), record);
  const duplicate = () => {
    const src = drawingsRef.current.find((d) => d.id === sel);
    if (!src) return;
    const dt = ivRef.current * 5;
    // A horizontal line copy moves up 1% (a time shift wouldn't show); everything else moves 5 candles right.
    const pts = src.type === "hline" ? src.pts.map((p) => ({ t: p.t, p: p.p * 1.01 })) : src.pts.map((p) => ({ t: p.t + dt, p: p.p }));
    const copy = { ...src, id: uid(), locked: false, hidden: false, pts };
    setDrawings((prev) => [...prev, copy].slice(-MAX_DRAWINGS));
    setSel(copy.id);
  };

  return (
    <div ref={wrap} className="absolute inset-0 z-[5]" style={{ pointerEvents: "none" }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        data-drawings="1"
        width={plotW || "100%"}
        height={height}
        className="absolute left-0 top-0 overflow-hidden"
        style={{ pointerEvents: drawing ? "auto" : "none", cursor: tool === "eraser" ? "not-allowed" : drawing ? "crosshair" : "default", touchAction: drawing ? "none" : "auto" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      >
        {autoShapes}
        {shapes}
      </svg>
      {selD && !drawing && (
        <div data-draw-ui className="absolute left-14 top-2 z-10 max-w-[calc(100%-4rem)] flex flex-wrap items-center gap-1 px-1.5 py-1 rounded-lg bg-[#06100b]/95 border border-emerald-900/70 shadow-lg" style={{ pointerEvents: "auto" }}>
          <span className="text-[10px] font-bold text-emerald-200/80 px-1">{NAMES[selD.type]}{selD.locked ? " · locked" : ""}</span>
          {selD.type === "hline" && onAlertAt && (
            <button
              type="button"
              title="Alert me when the price reaches this line"
              onClick={() => {
                onAlertAt(selD.pts[0].p);
                setAlertMsg("Alert set");
                setTimeout(() => setAlertMsg(""), 1800);
              }}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/50 text-amber-200 text-[10px] font-bold"
            >
              <Bell className="w-3 h-3" /> {alertMsg || "Alert"}
            </button>
          )}
          {!["measure", "long", "short"].includes(selD.type) &&
            COLORS.map((col) => (
              <button
                key={col}
                type="button"
                title="Colour"
                onClick={() => edit({ color: col })}
                className={`w-4 h-4 rounded-full border ${selD.color === col ? "border-white" : "border-transparent"}`}
                style={{ background: col }}
              />
            ))}
          {!["measure", "long", "short", "fib", "text"].includes(selD.type) && (
            <>
              <span className="w-px h-4 bg-emerald-900/80 mx-0.5" />
              {[1, 2, 3, 4].map((w) => (
                <button key={w} type="button" title={`Thickness ${w}`} onClick={() => edit({ width: w + 0.2 })} className={`w-5 h-5 grid place-items-center rounded ${Math.round(selD.width || (selD.type === "brush" ? 2 : 1.6)) === w ? "bg-emerald-500/25" : ""}`}>
                  <span className="block w-3.5 rounded-full bg-gray-200" style={{ height: w }} />
                </button>
              ))}
              <span className="w-px h-4 bg-emerald-900/80 mx-0.5" />
              {[
                ["solid", "Solid", "0"],
                ["dash", "Dashed", "4 3"],
                ["dot", "Dotted", "1 3"],
              ].map(([k, label, da]) => (
                <button key={k} type="button" title={label} onClick={() => edit({ dash: k })} className={`w-6 h-5 grid place-items-center rounded ${(selD.dash || (["hline", "vline"].includes(selD.type) ? "dash" : "solid")) === k ? "bg-emerald-500/25" : ""}`}>
                  <svg width="16" height="4"><line x1="1" y1="2" x2="15" y2="2" stroke="#e5e7eb" strokeWidth="2" strokeDasharray={da} strokeLinecap="round" /></svg>
                </button>
              ))}
            </>
          )}
          {LABELLED.has(selD.type) && (
            <input
              value={selD.text || ""}
              onChange={(e) => edit({ text: e.target.value.slice(0, 60) }, false)}
              onBlur={() => pushHistory(drawingsRef.current)}
              placeholder="Label…"
              className="w-24 bg-black/50 border border-emerald-900/70 rounded px-1.5 py-0.5 text-[11px] text-white outline-none"
              aria-label="Words on this drawing"
            />
          )}
          {(selD.type === "rect" || selD.type === "ellipse") && (
            <button type="button" title="Fill" onClick={() => edit({ fill: (selD.fill ?? 0.12) >= 0.3 ? 0 : (selD.fill ?? 0.12) >= 0.12 ? 0.3 : 0.12 })} className="px-1.5 py-0.5 rounded text-[10px] font-bold text-emerald-200 border border-emerald-900/70">
              Fill {(selD.fill ?? 0.12) === 0 ? "off" : (selD.fill ?? 0.12) >= 0.3 ? "strong" : "light"}
            </button>
          )}
          {selD.type === "trend" && (
            <button type="button" title="Extend the line both ways" onClick={() => edit({ extend: !selD.extend })} className={`p-1 rounded ${selD.extend ? "bg-emerald-500/25 text-white" : "text-gray-300"}`}>
              <MoveHorizontal className="w-3.5 h-3.5" />
            </button>
          )}
          {selD.type === "text" && (
            <>
              <input
                value={selD.text || ""}
                onChange={(e) => edit({ text: e.target.value.slice(0, 80) }, false)}
                onBlur={() => pushHistory(drawingsRef.current)}
                className="w-28 bg-black/50 border border-emerald-900/70 rounded px-1 py-0.5 text-[11px] text-white outline-none"
                aria-label="Edit text"
              />
              {[11, 14, 18].map((z) => (
                <button key={z} type="button" title={`Size ${z}`} onClick={() => edit({ size: z })} className={`px-1 rounded text-gray-200 font-bold ${(selD.size || 12.5) === z || (!selD.size && z === 11) ? "" : ""} ${Math.abs((selD.size || 12.5) - z) < 1.6 ? "bg-emerald-500/25" : ""}`} style={{ fontSize: z * 0.75 }}>
                  A
                </button>
              ))}
            </>
          )}
          <span className="w-px h-4 bg-emerald-900/80 mx-0.5" />
          <button type="button" title="Duplicate" onClick={duplicate} className="p-1 rounded text-gray-300 hover:text-white">
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button type="button" title={selD.locked ? "Unlock" : "Lock (stops it moving)"} onClick={() => edit({ locked: !selD.locked })} className={`p-1 rounded ${selD.locked ? "text-amber-300" : "text-gray-300 hover:text-white"}`}>
            {selD.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button type="button" title="Hide" onClick={() => { edit({ hidden: true }); setSel(null); }} className="p-1 rounded text-gray-300 hover:text-white">
            <EyeOff className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Delete drawing"
            onClick={() => {
              setDrawings((prev) => prev.filter((d) => d.id !== sel));
              setSel(null);
            }}
            className="p-1 rounded text-gray-300 hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Every drawing on this chart: select, show/hide, lock, delete */}
      {drawings.length > 0 && !hidden && (
        <div data-draw-ui className="absolute right-2 bottom-2 z-10 flex flex-col items-end gap-1" style={{ pointerEvents: "auto" }}>
          {listOpen && (
            <div className="w-56 max-h-56 overflow-y-auto rounded-lg bg-[#06100b]/95 border border-emerald-900/70 shadow-lg p-1">
              <div className="flex items-center justify-between px-1 pb-1 text-[10px] font-black text-emerald-200/70">
                Drawings ({drawings.length})
                <button type="button" onClick={() => setListOpen(false)} className="text-gray-400 hover:text-white" aria-label="Close list"><X className="w-3 h-3" /></button>
              </div>
              {[...drawings].reverse().map((d) => (
                <div key={d.id} className={`flex items-center gap-1 px-1 py-0.5 rounded ${d.id === sel ? "bg-emerald-500/15" : "hover:bg-white/5"}`}>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.color || "#38bdf8" }} />
                  <button type="button" onClick={() => { setTool("cursor"); setSel(d.id); if (d.hidden) setDrawings((prev) => prev.map((x) => (x.id === d.id ? { ...x, hidden: false } : x))); }} className={`flex-1 min-w-0 text-left text-[10px] truncate ${d.hidden ? "text-gray-500 line-through" : "text-gray-200"}`}>
                    {NAMES[d.type]}{d.text ? `: ${d.text}` : d.type === "hline" ? ` ${f(d.pts[0].p)}` : ""}
                  </button>
                  <button type="button" title={d.hidden ? "Show" : "Hide"} onClick={() => setDrawings((prev) => prev.map((x) => (x.id === d.id ? { ...x, hidden: !x.hidden } : x)))} className="p-0.5 text-gray-400 hover:text-white">
                    {d.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                  <button type="button" title={d.locked ? "Unlock" : "Lock"} onClick={() => setDrawings((prev) => prev.map((x) => (x.id === d.id ? { ...x, locked: !x.locked } : x)))} className={`p-0.5 ${d.locked ? "text-amber-300" : "text-gray-400 hover:text-white"}`}>
                    {d.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button type="button" title="Delete" onClick={() => { setDrawings((prev) => prev.filter((x) => x.id !== d.id)); if (sel === d.id) setSel(null); }} className="p-0.5 text-gray-400 hover:text-red-400">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <button type="button" onClick={() => setListOpen((v) => !v)} title="List of drawings" className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#06100b]/90 border border-emerald-900/70 text-[10px] font-bold text-emerald-200 hover:text-white">
            <Layers className="w-3 h-3" /> {drawings.length}
          </button>
        </div>
      )}
      {draft?.placing && (
        <div className="absolute left-1/2 -translate-x-1/2 top-2 z-10 px-2 py-1 rounded-md bg-[#06100b]/95 border border-emerald-900/70 text-[10px] font-bold text-emerald-200">
          Tap the second point
        </div>
      )}
    </div>
  );
}
