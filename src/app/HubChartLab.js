"use client";

// Pro Hub "Chart Lab": any coin's real chart that does what you type or say (English, Hindi, Hinglish), draws its own
// levels, trend lines, patterns and zones, and has 26 tools that show what this coin really did after each of them.
// Everything is worked out from the real candles on the chart (lab/engine.js) or, for "why did it move", from that
// day's real headlines. The parts: lab/useLabChart.js (candles), lab/actions.js + apply.js (orders), lab/layers.js
// (automatic drawings), lab/LabAI.js (the box), lab/*Tools.js (the tools).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, ExternalLink, Eye, EyeOff, Info, Layers, Sparkles, Trash2, X } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import TokenLogo from "./TokenLogo";
import CoinPicker from "./hub/CoinPicker";
import { Btn, Move, Seg } from "./hub/ui";
import { atr } from "./analyzerMath";
import { binanceJson } from "./binance";
import { chainLabel, coinChain } from "./chains";
import { isDollarCoin } from "./coinQuality";
import { uid } from "./ChartDrawings";
import { TIMEFRAMES } from "./useChartHistory";
import { TF_SECONDS } from "./useLiveCandleStream";
import { keyOf } from "./useCoinSearch";
import { useLang } from "./analyst/ReportTools";
import { askPermission } from "./PriceAlerts";
import * as E from "./lab/engine";
import { chartRefs, cleanActions, coinWords, left, plain, pointOf, priceOf, readOrder, ruleText, saidPrices, SCALES } from "./lab/actions";
import { brief, editDrawings, realPrices, sayAction, toDrawing } from "./lab/apply";
import { drawLayer, LAYER_INFO, toDrawings } from "./lab/layers";
import { nowFacts, PATTERNS, scanPatterns } from "./lab/patterns";
import { SIGNALS, signalScan, volatilityStats } from "./lab/measure";
import { moment, momentLines } from "./lab/why";
import { fp, pc, when } from "./lab/parts";
import { useCalm, useLabChart } from "./lab/useLabChart";
import LabAI from "./lab/LabAI";
import { ReadTool, StoryTool } from "./lab/ReadTools";
import { CompareTool, MtfTool, SignalsTool, VolatilityTool, VolumeTool } from "./lab/ChartTools";
import { AlikeTool, CandlesTool, DivergeTool, MovesTool, ShapesTool, StructureTool } from "./lab/FindTools";
import { chartLevels, DaysTool, LevelsTool, SessionsTool, VwapTool, ZonesTool } from "./lab/LevelTools";
import { AheadTool, GuessTool, ReplayTool, runOn, SeasonTool, StrategyTool, useStrategy } from "./lab/TestTools";
import { LayoutsTool, NotesTool, RiskTool, saveCsv } from "./lab/PlanTools";
import { toUsd } from "./currency";

const GROUPS = [
  ["understand", "Understand", [["story", "The story"], ["read", "Quick read"], ["mtf", "Candle sizes"], ["volat", "How wild"], ["volume", "Busy prices"], ["compare", "Compare"]]],
  ["find", "Find", [["structure", "Highs & lows"], ["shapes", "Patterns"], ["candles", "Candles"], ["signals", "Signals"], ["diverge", "Divergence"], ["moves", "Big moves"], ["alike", "Look-alikes"]]],
  ["levels", "Levels", [["levels", "Support & resistance"], ["zones", "Zones & gaps"], ["days", "Day lines"], ["sessions", "Sessions"], ["vwap", "Average paid"]]],
  ["test", "Test", [["test", "Strategy"], ["replay", "Replay"], ["guess", "Guess"], ["ahead", "Range ahead"], ["season", "Best hours"]]],
  ["plan", "Plan", [["risk", "Risk"], ["notes", "Notes"], ["layouts", "Save & export"]]],
];
const GROUP_OF = Object.fromEntries(GROUPS.flatMap(([g, , t]) => t.map(([id]) => [id, g])));
const HELP = {
  story: "What happened on this chart and what matters now, in plain words.",
  read: "Trend, momentum and volume of the candles shown, and the main figures.",
  mtf: "The same read on longer candle sizes.",
  volat: "How big the moves are now against this coin's own past.",
  volume: "Which prices traded the most.",
  compare: "The coin against another one, from the same moment.",
  structure: "Higher highs and lows, and every time the trend broke or turned.",
  shapes: "Double tops, triangles, flags and more: where they are and how each one ended.",
  candles: "Hammers, engulfing candles and others, with what came after each one here.",
  signals: "Where the classic indicator signals fired, and how often they were right.",
  diverge: "Price goes further but the push behind it fades.",
  moves: "The biggest candles, and why they happened.",
  alike: "Has this shape happened before? On this chart, and on every big coin.",
  levels: "Prices where the chart turned before, Fibonacci and pivots.",
  zones: "Where big buyers and sellers stepped in, and prices a fast move jumped over.",
  days: "Yesterday's, last week's and last month's high, low and open.",
  sessions: "The trading day in four parts, and when this coin moves most.",
  vwap: "The average price everyone paid since a candle you choose. Above it, the average buyer is in profit.",
  test: "Build a strategy without code and see if it is real or luck.",
  replay: "Go back in time and practise trades. The later real candles come back one by one.",
  guess: "A real moment of this chart with its date hidden. Up or down?",
  ahead: "How far price usually gets from here, not which way.",
  season: "The hours and weekdays when this coin rose or fell.",
  risk: "How much to buy so a wrong call costs only what you decide.",
  notes: "Your private notes on this coin.",
  layouts: "Keep a chart set-up, or take the candles with you.",
};
// what an open tool draws by itself
const TOOL_LAYERS = { structure: ["structure"], shapes: ["shape"], diverge: ["diverge"], alike: ["alike"], levels: ["levels"], zones: ["zones", "gaps"], days: ["days"], sessions: ["sessions"], vwap: ["vwap"], ahead: ["ahead"], volume: ["volume"] };
const DRAWS = new Set([...Object.keys(TOOL_LAYERS), "volat", "candles", "signals", "test", "replay", "risk"]);
const PANES = ["rsi", "macd", "stoch", "adx", "obv", "cci", "mfi", "willr", "atr"];
const G = "rgba(14,203,129,0.9)";
const R = "rgba(246,70,93,0.9)";
const Y = "rgba(250,204,21,0.9)";
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
// a candle's moment as the visitor's clock shows it, in the form the AI answers in
const stamp = (t, step) => {
  const d = new Date(t * 1000);
  if (step >= 86400) return d.toISOString().slice(0, 10);
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
// the candle size that shows a stretch of time with neither a few fat candles nor thousands of thin ones
const fitTf = (sec) => ["1d", "4h", "1h", "15m", "5m"].find((v) => sec / TF_SECONDS[v] >= 60) || "1m";
// the host answers "server busy" (503) now and then: asked once more after a moment before giving up
const post = async (url, body, again = true) => {
  const retry = () => new Promise((f) => setTimeout(f, 1500)).then(() => post(url, body, false));
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return await r.json().catch(() => (again ? retry() : null));
    return again && r.status >= 500 ? retry() : null;
  } catch {
    return again ? retry() : null;
  }
};
const indexAt = (c, t) => {
  let lo = 0;
  let hi = c.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (c[m].time <= t) lo = m;
    else hi = m - 1;
  }
  return lo;
};

// The coin a coin page's "View on Chart Lab" sent (kept 15 s)
const sentToLab = () => {
  const w = typeof window !== "undefined" ? window.__prOpenLab : null;
  return w && w.coin && Date.now() - w.at < 15000 ? w : null;
};
const labTf = (tf) => (tf === "1s" || tf === "5s" ? "15s" : TIMEFRAMES.some((t) => t.id === tf) ? tf : "1h");

export default function HubChartLab({ coins = [], onChart, onAddAlert }) {
  const [coin, setCoin] = useState(() => sentToLab()?.coin || null);
  const [tf, setTf] = useState(() => labTf(sentToLab()?.tf));
  const [tool, setTool] = useState("story");
  const [layers, setLayers] = useState([]); // a clean chart: automatic drawings come on when the visitor asks
  const [layersOpen, setLayersOpen] = useState(false);
  const [onChartToo, setOnChartToo] = useState(true); // the open tool draws on the chart
  const [marks, setMarks] = useState([]); // "mark every candle where…"
  const [lit, setLit] = useState(null); // the stretch a tool points at: { t0, t1 }
  const [anchor, setAnchor] = useState(0);
  const [picking, setPicking] = useState(false);
  const [alike, setAlike] = useState({ len: 40, ahead: 20 });
  const [bench, setBench] = useState("BTC");
  const [sigPick, setSigPick] = useState("");
  const [strat, setStrat] = useStrategy();
  const [risk, setRisk] = useState({ acct: "1000", risk: "1", entry: "", stop: "", target: "" });
  const [answer, setAnswer] = useState(null);
  const [find, setFind] = useState(null);
  const [lang, setLang] = useLang();
  const hand = useRef(null); // the chart's own switches and drawings (AnalyzerChart `control`)
  const chartBox = useRef(null);
  // the chart and the box under it stay in view beside the tools only while both fit on the screen
  const leftBox = useRef(null);
  const [leftFits, setLeftFits] = useState(true);
  useEffect(() => {
    const el = leftBox.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setLeftFits(el.getBoundingClientRect().height <= window.innerHeight - 96);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => (ro.disconnect(), window.removeEventListener("resize", fit));
  }, [!coin]); // eslint-disable-line react-hooks/exhaustive-deps -- the box exists once a coin is there
  const group = GROUP_OF[tool];

  /* ---------- the coin and its candles ---------- */
  const quick = useMemo(() => {
    const seen = new Set();
    return coins
      .filter((c) => c?.baseToken?.address && Number(c.volume?.h24) > 0 && !isDollarCoin(c))
      .sort((a, b) => Number(b.volume.h24) - Number(a.volume.h24))
      .filter((c) => !seen.has(c.baseToken.symbol.toUpperCase()) && seen.add(c.baseToken.symbol.toUpperCase()))
      .slice(0, 12);
  }, [coins]);
  // starts on the most-traded coin, so the lab is never empty
  useEffect(() => {
    if (!coin && quick[0]) setCoin(quick[0]);
  }, [coin, quick]);
  // a coin page's "View on Chart Lab" while the lab is already open
  useEffect(() => {
    const take = () => {
      const w = sentToLab();
      if (!w) return;
      window.__prOpenLab = null;
      setCoin(w.coin);
      setTf(labTf(w.tf));
    };
    if (sentToLab()) window.__prOpenLab = null; // taken by the first draw
    window.addEventListener("pr:lab", take);
    return () => window.removeEventListener("pr:lab", take);
  }, []);
  const lab = useLabChart(coin, tf);
  const { addr, sym, step } = lab;
  const full = lab.candles;

  // Replay: the chart and every tool see only the candles up to one moment; the later real ones come back one by one
  const [replayNow, setReplay] = useState(null); // { key, t, playing, speed }
  const [paper, setPaper] = useState({ pos: null, trades: [] });
  const [backN, setBackN] = useState(100);
  const replay = replayNow?.key === lab.key && full.length > 20 ? replayNow : null; // never on another chart's candles
  const at = replay ? indexAt(full, replay.t) : -1;
  const c = useMemo(() => (replay ? full.slice(0, at + 1) : full), [full, replay, at]);
  const calm = useCalm(c, `${lab.key}:${lab.tf}:${replay ? "r" : ""}`);
  const cNow = useRef(c);
  cNow.current = c;
  const last = c.at(-1)?.close || 0;
  useEffect(() => {
    setReplay(null);
    setPaper({ pos: null, trades: [] });
    setLit(null);
    setAnchor(0);
    setPicking(false);
    setSigPick("");
  }, [lab.key]);
  useEffect(() => {
    if (sym) setBench((b) => (b === sym ? (sym === "BTC" ? "ETH" : "BTC") : b));
  }, [sym]);
  const startReplay = (n = backN) => {
    if (full.length < 30) return;
    setReplay({ key: lab.key, t: full[full.length - 1 - Math.min(Math.max(10, n), full.length - 20)].time, playing: false, speed: 1 });
    setPaper({ pos: null, trades: [] });
  };
  const stepReplay = (d) =>
    setReplay((r) => {
      if (!r || !full.length) return r;
      const i = Math.max(19, Math.min(full.length - 1, indexAt(full, r.t) + d));
      return { ...r, t: full[i].time, playing: r.playing && i < full.length - 1 };
    });
  const stepRef = useRef(stepReplay);
  stepRef.current = stepReplay;
  useEffect(() => {
    if (!replay?.playing) return undefined;
    const id = setInterval(() => stepRef.current(1), [900, 450, 180][replay.speed - 1] || 900);
    return () => clearInterval(id);
  }, [replay?.playing, replay?.speed]);
  const gain = (pos, p) => ((pos.side === "long" ? p / pos.entry : pos.entry / p) - 1 - 0.005) * 100; // 0.25% in and out
  const closePaper = () =>
    setPaper((v) => {
      if (!v.pos) return v;
      const ret = gain(v.pos, last);
      return { pos: null, trades: [...v.trades, { ...v.pos, exit: last, t1: c.at(-1).time, bars: c.length - 1 - indexAt(c, v.pos.t0), ret, pnl: 10 * ret }] };
    });

  /* ---------- what is drawn on the chart ---------- */
  const shown = useMemo(() => [...new Set([...layers, ...((onChartToo && TOOL_LAYERS[tool]) || [])])], [layers, onChartToo, tool]);
  const drawn = useMemo(() => {
    if (calm.length < 12) return [];
    const o = { step, view: hand.current?.view?.() || null, anchor, alike, price: fp };
    return shown.map((id) => ({ id, ...drawLayer(id, calm, o) }));
  }, [shown, calm, step, anchor, alike]);
  const auto = useMemo(() => {
    const out = drawn.flatMap((d) => d.shapes);
    if (lit) out.push({ k: "span", t0: lit.t0 - (lit.t1 - lit.t0 < step ? step / 2 : 0), t1: lit.t1 + (lit.t1 - lit.t0 < step ? step / 2 : 0), color: "#facc15", fill: 0.13 });
    return out.length ? out : null;
  }, [drawn, lit, step]);
  const room = Math.max(0, ...drawn.map((d) => d.ahead || 0));

  const levels = useMemo(() => chartLevels(calm), [calm]);
  const scan = useMemo(() => (tool === "candles" && calm.length >= 20 ? scanPatterns(calm) : null), [tool, calm]);
  const sig = useMemo(() => (tool === "signals" ? signalScan(calm) : null), [tool, calm]);
  const vol = useMemo(() => (tool === "volat" ? volatilityStats(calm) : null), [tool, calm]);
  const res = useMemo(() => (tool === "test" && calm.length >= 30 ? runOn(calm, strat) : null), [tool, calm, strat]);
  const marked = useMemo(
    () =>
      marks.map((m) => {
        const memo = new Map();
        const pairs = m.if.map((r) => [r, E.series(calm, r.a, memo), E.series(calm, r.b, memo)]);
        const hit = [];
        for (let i = 1; i < calm.length; i++) if (pairs.every(([r, A, B]) => E.holds(r, i, A, B))) hit.push(calm[i].time);
        return { ...m, hit };
      }),
    [marks, calm]
  );
  const overlay = useMemo(() => {
    const lines = [];
    const m = [];
    const put = (time, up, color, text, size = 0.8, shape) => m.push({ time, position: up ? "belowBar" : "aboveBar", color, shape: shape || (up ? "arrowUp" : "arrowDown"), text, size });
    for (const k of marked) for (const t of k.hit.slice(-250)) put(t, true, k.color, k.text || "", 0.6, "circle");
    if (onChartToo) {
      if (tool === "volat" && vol?.atrAbs) lines.push({ price: vol.last + vol.atrAbs, color: Y, title: "+1 candle" }, { price: vol.last - vol.atrAbs, color: Y, title: "-1 candle" });
      if (tool === "risk")
        for (const [k, color, title] of [["entry", "rgba(148,163,184,0.95)", "Entry"], ["stop", R, "Stop"], ["target", G, "Target"]]) if (Number(risk[k]) > 0) lines.push({ price: Number(risk[k]), color, title, solid: true });
      if (tool === "candles" && scan) for (const h of scan.hits.filter((x) => PATTERNS[x.k].bias).slice(-40)) put(h.time, PATTERNS[h.k].bias > 0, PATTERNS[h.k].bias > 0 ? G : R, PATTERNS[h.k].short || PATTERNS[h.k].name.split(" ")[0], 0.5, "circle");
      if (tool === "signals" && sig && sigPick) for (const h of sig.hits.filter((x) => x.k === sigPick).slice(-80)) put(h.time, SIGNALS[sigPick].bias > 0, SIGNALS[sigPick].bias > 0 ? G : R, SIGNALS[sigPick].short);
      if (tool === "test" && res) {
        const long = strat.side !== "short";
        for (const t of res.trades.slice(-80)) {
          put(t.t0, long, long ? G : R, long ? "Buy" : "Short");
          put(t.t1, !long, t.ret >= 0 ? G : R, pc(t.ret));
        }
        if (res.open) put(res.open.t0, long, Y, "Open");
      }
      if (tool === "replay" && replay) {
        for (const t of paper.trades) {
          put(t.t0, t.side === "long", t.side === "long" ? G : R, t.side === "long" ? "Long" : "Short");
          put(t.t1, false, t.ret >= 0 ? G : R, pc(t.ret), 0.6, "square");
        }
        if (paper.pos) {
          put(paper.pos.t0, paper.pos.side === "long", Y, "Open");
          lines.push({ price: paper.pos.entry, color: Y, title: "Entry", solid: true });
        }
      }
    }
    return { lines: lines.length ? lines : null, marks: m.length ? m.sort((x, y) => x.time - y.time) : null };
  }, [marked, onChartToo, tool, vol, risk, scan, sig, sigPick, res, strat.side, replay, paper]);

  // the risk calculator starts from the chart: last price, the nearest support and resistance, else a few usual candles
  const fillRisk = () => {
    if (!last) return;
    const a = atr(c).at(-1) || last * 0.03;
    const s = levels?.support?.[0]?.price;
    const r = levels?.resistance?.[0]?.price;
    const t = (v) => String(Number(v.toPrecision(6)));
    setRisk((v) => ({ ...v, entry: t(last), stop: t(s && last - s >= a * 0.5 ? s : Math.max(last - 2 * a, last * 0.5)), target: t(r && r - last >= a * 0.5 ? r : last + 3 * a) }));
  };
  const filled = useRef("");
  useEffect(() => {
    if (tool === "risk" && c.length >= 20 && filled.current !== lab.key) {
      filled.current = lab.key;
      fillRisk();
    }
  }, [tool, c.length, lab.key]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- moving around ---------- */
  const see = () => {
    const box = chartBox.current?.getBoundingClientRect();
    if (box && (box.top < 0 || box.top > window.innerHeight * 0.55)) chartBox.current.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const jump = (t0, t1, light, only) => {
    hand.current?.between(t0, t1);
    setLit(only ? { t0: only, t1: only } : light ? { t0, t1 } : null);
    see();
  };
  const indicator = (id, on = true) => hand.current?.setLook(PANES.includes(id) ? { panes: { [id]: on } } : { on: { [id]: on } });
  const addLayers = (ids) => setLayers((l) => [...new Set([...l, ...ids])]);
  const show = (f) => {
    if (f.layer) addLayers([f.layer]);
    if (f.ind) indicator(f.ind);
    if (f.tool) setTool(f.tool);
    see();
  };
  const alertAt = (p) => {
    if (!onAddAlert || !(p > 0)) return false;
    askPermission();
    onAddAlert({ id: `${addr}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, addr, chain: lab.chain || "", img: coin?.info?.imageUrl || "", symbol: sym, target: p, direction: p >= last ? "above" : "below", triggered: false });
    return true;
  };
  const keepDrawn = () => {
    const l = drawn.filter((d) => d.id !== "volume" && d.id !== "alike").flatMap((d) => toDrawings(d.shapes, c.at(-1).time, step));
    hand.current?.setDrawings((v) => [...v, ...l.map((d) => ({ ...d, id: uid() }))].slice(-200));
    setLayers([]);
    setTool((t) => (TOOL_LAYERS[t] ? "story" : t));
  };

  /* ---------- orders: read here when plain, else by the AI ---------- */
  const words = useMemo(
    () => coinWords(coins.filter((x) => !coinChain(x) && Number(x.marketCap) > 0).sort((a, b) => b.marketCap - a.marketCap).slice(0, 250).map((x) => [x.baseToken.symbol, x.baseToken.name])),
    [coins]
  );
  const backs = useRef([]); // the chart as it was before each order
  const waiting = useRef(null); // the rest of an order, until the new coin or candle size is there
  const told = useRef([]); // the last orders, so "make it red" can mean the line just drawn
  const n = useRef(0);
  const say = (id, x) => setAnswer((v) => (v?.id === id ? { ...v, ...(typeof x === "function" ? x(v) : x) } : v));
  const undo = () => {
    const b = backs.current.pop();
    if (!b) return;
    setLayers(b.layers);
    setMarks(b.marks);
    setTool(b.tool);
    setAnchor(b.anchor);
    setStrat(b.strat);
    setLit(null);
    if (b.look) hand.current?.setLook(b.look);
    if (keyOf(b.coin) === keyOf(coin)) hand.current?.setDrawings(b.drawings);
    else setCoin(b.coin);
    if (b.tf !== tf) setTf(b.tf);
    else if (b.view && keyOf(b.coin) === keyOf(coin)) {
      const v = hand.current?.view();
      if (v && (v.from !== b.view.from || v.to !== b.view.to)) hand.current?.between(b.view.from, b.view.to, true);
    }
    setAnswer(null);
  };
  const pick = (x) => {
    const w = waiting.current;
    if (w?.anyCoin) Object.assign(w, { anyCoin: false, key: `${x.baseToken.address}:${tf}`, at: Date.now() });
    setFind(null);
    setCoin(x);
  };
  const knownCoin = (q) => {
    const w = q.trim().toLowerCase();
    const hit = coins.filter((x) => [x.baseToken?.symbol, x.baseToken?.name, x.baseToken?.address].some((v) => String(v || "").toLowerCase() === w));
    return hit.sort((a, b) => Boolean(coinChain(a)) - Boolean(coinChain(b)) || Number(b.marketCap || 0) - Number(a.marketCap || 0))[0] || null;
  };

  async function why(a, id) {
    const all = cNow.current;
    let t0 = null;
    let t1 = null;
    if (a.t0) [t0, t1] = [a.t0, a.t1 ?? a.t0];
    else if (a.from?.t?.length === 10 && step < 86400) {
      // a date with no time: that whole day on the visitor's clock
      t0 = Date.parse(`${a.from.t}T00:00`) / 1000;
      t1 = t0 + 86399;
    } else if (a.from) t0 = t1 = pointOf(a.from, { c: all, refs: chartRefs(all, hand.current?.view()), step })?.t;
    else {
      const v = hand.current?.view();
      const seen = v ? all.filter((b) => b.time >= v.from && b.time <= v.to) : all;
      const up = a.pick === "up" ? 1 : a.pick === "down" ? -1 : 0;
      const size = (b) => (b.close / b.open - 1) * (up || 1);
      const big = [...seen].sort((x, y) => (up ? size(y) - size(x) : Math.abs(size(y)) - Math.abs(size(x))))[0];
      t0 = t1 = big?.time;
    }
    const m = t0 ? moment(all, t0, t1, step) : null;
    if (!m) return say(id, { busy: false, err: "This chart doesn't reach that moment. Pick a longer candle size and ask again." });
    jump(m.t0 - 40 * step, m.t1 + 20 * step);
    setLit({ t0: m.t0, t1: m.t1 });
    say(id, { busy: true, wait: `Looking for news from around ${when(m.t0, step)}…`, moment: { t0, t1 } });
    // Bitcoin in the same time: did the whole market move?
    let btc = null;
    const size = { 60: "1m", 300: "5m", 900: "15m", 3600: "1h", 14400: "4h", 86400: "1d" }[step];
    if (sym !== "BTC" && size) {
      const k = await binanceJson(`/api/v3/klines?symbol=BTCUSDT&interval=${size}&startTime=${m.t0 * 1000}&limit=${Math.min(1000, m.n)}`).catch(() => null);
      if (Array.isArray(k) && k.length && k[0][0] === m.t0 * 1000) btc = (Number(k.at(-1)[4]) / Number(k[0][1]) - 1) * 100;
    }
    const lines = momentLines(m, { price: fp, when: (t) => when(t, step), tf: lab.tf, btc });
    const j = await post("/api/lab-ai", { why: { name: coin.baseToken.name || sym, sym, t0: m.t0, t1: m.t1, small: Boolean(lab.chain) && !onBig(coin), facts: `The moment in GMT: ${new Date(m.t0 * 1000).toISOString().slice(0, 16)}${m.n > 1 ? ` to ${new Date(m.t1 * 1000).toISOString().slice(0, 16)}` : ""}.\n${lines.join("\n")}` }, lang });
    say(id, { busy: false, say: j?.say || null, facts: lines, news: j?.news || [], by: j?.by, err: j?.say || j?.news?.length ? null : j?.wait || null, moment: { t0, t1 } });
  }

  function act(a, mine, id) {
    const all = cNow.current;
    const ctx = { c: all, step, refs: chartRefs(all, hand.current?.view()) };
    switch (a.do) {
      case "type":
        hand.current?.setLook({ style: a.v });
        break;
      case "scale":
        hand.current?.setLook({ scale: SCALES[a.v] });
        break;
      case "ind":
        a.off.forEach((x) => indicator(x, false));
        a.on.forEach((x) => indicator(x));
        break;
      case "layer":
        setLayers((l) => [...new Set([...l.filter((x) => !a.off.includes(x)), ...a.on])]);
        if (a.off.length && TOOL_LAYERS[tool]?.some((x) => a.off.includes(x))) setTool("story");
        break;
      case "zoom": {
        if (a.v) ({ in: () => hand.current?.zoom(0.5), out: () => hand.current?.zoom(2), all: () => hand.current?.all(), now: () => hand.current?.now() })[a.v]();
        else if (a.sec || a.n) hand.current?.last(Math.max(5, a.n || Math.ceil(a.sec / step)));
        else {
          const p = pointOf(a.from, ctx);
          if (!p) return null;
          hand.current?.between(p.t, pointOf(a.to, ctx)?.t || all.at(-1).time);
        }
        break;
      }
      case "draw": {
        const d = toDrawing(a, ctx);
        if (!d) return null;
        mine.list = [...mine.list, { ...d, id: uid() }];
        mine.new = true;
        break;
      }
      case "edit":
      case "erase": {
        if (a.which === "layers") {
          setLayers([]);
          setMarks([]);
          setLit(null);
          setTool((t) => (TOOL_LAYERS[t] ? "story" : t));
          break;
        }
        const r = editDrawings(mine.list, a, ctx);
        if (a.do === "erase" && a.which === "all") setMarks([]);
        if (!r.n) return null;
        mine.list = r.list;
        mine.new = true;
        a = { ...a, n: r.n };
        break;
      }
      case "mark": {
        const memo = new Map();
        const pairs = a.if.map((r) => [r, E.series(all, r.a, memo), E.series(all, r.b, memo)]);
        let hit = 0;
        for (let i = 1; i < all.length; i++) if (pairs.every(([r, A, B]) => E.holds(r, i, A, B))) hit++;
        const m = { id: uid(), if: a.if, text: a.text || "", color: a.color || "#facc15" };
        setMarks((l) => [...l.slice(-4), m]);
        a = { ...a, n: hit };
        break;
      }
      case "vwap": {
        const p = pointOf(a.from, ctx);
        if (!p) return null;
        setAnchor(p.t);
        addLayers(["vwap"]);
        break;
      }
      case "why":
        why(a, id);
        return "";
      case "test":
        setStrat((v) => ({ ...a.s, fee: v.fee ?? 0.1 }));
        setTool("test");
        break;
      case "tool":
        setTool(a.v);
        return `opened ${GROUPS.flatMap(([, , t]) => t).find(([k]) => k === a.v)?.[1] || "the tool"}`;
      case "compare":
        setBench(a.q.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12));
        setTool("compare");
        break;
      case "alert": {
        const p = priceOf(a.p, ctx);
        if (!alertAt(p)) return null;
        a = { ...a, p };
        break;
      }
      case "replay":
        setBackN(a.n);
        startReplay(a.n);
        setTool("replay");
        break;
      case "markup": {
        const m = E.markup(all, step);
        addLayers(m.layers);
        hand.current?.now();
        break;
      }
      case "picture":
        hand.current?.picture();
        break;
      case "csv":
        saveCsv(all, sym, lab.tf);
        break;
      case "full":
        hand.current?.setFull(true);
        break;
      default:
        return null;
    }
    return cap(sayAction(a, fp));
  }
  // Does a list of actions one after another. A new coin or candle size has to load first: the rest waits for it.
  function run(list, id, did = []) {
    const mine = { list: hand.current?.drawings() || [], new: false };
    const done = (x) => {
      if (mine.new) hand.current?.setDrawings(mine.list.slice(-200));
      say(id, { did, ...x });
    };
    const hold = (rest, key, extra) => {
      if (rest.length) waiting.current = { rest, id, did, key, at: Date.now(), ...extra };
      done(rest.length ? { busy: true, wait: "Loading the chart…" } : { busy: false });
      return 1;
    };
    let missed = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const rest = list.slice(i + 1);
      if (a.do === "undo") return undo();
      if (a.do === "coin") {
        const x = knownCoin(a.q);
        if (!x) {
          setFind({ q: a.q, n: Date.now() });
          waiting.current = { rest, id, did, anyCoin: true, at: Date.now() };
          return done({ busy: false, err: `Which ${a.q}? Tap the right one in the search box above.` });
        }
        did.push(`Opened ${x.baseToken.symbol}`);
        if (keyOf(x) === keyOf(coin)) continue;
        setCoin(x);
        return hold(rest, `${x.baseToken.address}:${tf}`);
      }
      if (a.do === "tf") {
        did.push(cap(sayAction(a)));
        if (a.v === tf) continue;
        setTf(a.v);
        return hold(rest, `${addr}:${a.v}`);
      }
      // "last 3 days" on 4h candles would be a dozen fat ones: the size that suits the stretch comes first
      if (a.do === "zoom" && a.sec && !a.fit && !replay && !list.some((y) => y.do === "tf")) {
        const v = fitTf(a.sec);
        if (v !== tf && (a.sec / step < 40 || a.sec / step > Math.max(500, cNow.current.length))) {
          did.push(cap(sayAction({ do: "tf", v })));
          setTf(v);
          return hold([{ ...a, fit: true }, ...rest], `${addr}:${v}`);
        }
      }
      const x = act(a, mine, id);
      if (x) did.push(x);
      else if (x === null) missed++;
      if (a.do === "why") return done({});
    }
    done({ busy: false, ...(missed ? { err: did.length ? "One part didn't fit this chart, so I left it out." : "I couldn't place that on this chart. Try saying where, like “at the last low” or “at 45000”." } : {}) });
    if (list.some((a) => ["draw", "mark", "layer", "markup", "zoom", "vwap", "edit"].includes(a.do))) see();
    return did.length;
  }
  const [waits, setWaits] = useState(0);
  const askRef = useRef(null);
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const w = waiting.current;
    if (!w || w.anyCoin || w.key !== lab.key) return undefined;
    if (lab.candles.length >= (w.said ? 5 : 20)) {
      // one breath, so the chart has drawn the new candles
      const id = setTimeout(() => {
        if (waiting.current !== w) return;
        waiting.current = null;
        if (w.said) askRef.current(w.said);
        else runRef.current(w.rest, w.id, w.did);
      }, 120);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => {
      if (waiting.current !== w) return;
      waiting.current = null;
      say(w.id, { busy: false, err: "The candles of that chart are taking long to load. Please ask again in a moment." });
    }, 14000);
    return () => clearTimeout(id);
  }, [lab.key, lab.candles.length >= (waiting.current?.said ? 5 : 20), waits]); // eslint-disable-line react-hooks/exhaustive-deps

  async function ask(text, ai) {
    const id = ++n.current;
    const all = cNow.current;
    waiting.current = null;
    const local = ai ? { actions: [], sure: false } : readOrder(text, { coins: words });
    // asked while the chart is still loading: answered as soon as the candles are there
    if (all.length < 5 && !(local.sure && local.actions[0]?.do === "coin")) {
      waiting.current = { said: text, id, key: lab.key };
      setWaits((v) => v + 1);
      return setAnswer({ id, ask: text, did: [], busy: true, wait: "Loading the chart…" });
    }
    const view = hand.current?.view() || null;
    const refs = chartRefs(all, view);
    const drawings = hand.current?.drawings() || [];
    if (!(local.sure && local.actions[0]?.do === "undo")) backs.current = [...backs.current.slice(-19), { coin, tf, view, look: hand.current?.look(), drawings, layers, marks, tool, anchor, strat }];
    const remember = (acts) => (told.current = [...told.current.slice(-3), `${text} → ${acts.map((a) => sayAction(a, fp)).filter(Boolean).join(", ") || "answered"}`.slice(0, 158)]);
    if (local.sure) {
      // prices the visitor typed are in their currency (the chart shows it); the chart's drawings and alerts are dollars
      const acts = cleanActions(local.actions).map((a) => ((a.do === "draw" && a.k === "hline") || a.do === "alert") && a.p > 0 ? { ...a, p: toUsd(a.p) } : a);
      remember(acts);
      setAnswer({ id, ask: text, did: [], busy: true });
      return run(acts, id);
    }
    setAnswer({ id, ask: text, did: [], busy: true });
    const w = (t) => stamp(t, step);
    const story = E.story(all, { when: w, price: fp });
    const j = await post("/api/lab-ai", {
      ask: text,
      lang,
      history: told.current,
      chart: brief({ coin: `${coin.baseToken.name || sym} (${sym})`, c: all, step, tf: lab.tf, refs, view, look: hand.current?.look() || { style: "candles", scale: 0, on: {}, panes: {} }, layers: shown, tool, drawings, facts: nowFacts(all, { step, price: fp, when: w }).map((f) => f.text), lines: story?.lines.map((l) => l.text), price: fp, when: w }).slice(0, 8900),
    });
    if (n.current !== id) return;
    if (j?.say || j?.actions?.length) {
      const acts = cleanActions(j.actions, realPrices({ c: all, refs, step, drawings, said: saidPrices(text).map((v) => toUsd(v)) }));
      remember(acts);
      say(id, { say: j.say || null, by: j.by });
      return run(acts, id);
    }
    // no AI right now: the part read here is still done (never a change to a drawing it may have misread)
    const acts = cleanActions(local.actions).filter((a) => a.do !== "edit" && a.do !== "erase");
    const words1 = left(plain(text), ["ka", "ki", "ke", "open", "show", "go", "take", "chart", "me", "to", "candles"]);
    if (words1.length === 1 && words1[0].length > 2 && !acts.some((a) => a.do === "coin") && /^(open|show|go to|take me)|\bchart\b|^\S+$/.test(plain(text))) acts.unshift({ do: "coin", q: words1[0] });
    const sorry = j?.wait || "The AI isn't answering right now.";
    if (acts.length) {
      remember(acts);
      if (run(acts, id)) return say(id, { err: `${sorry} I did the part I understood.` });
    }
    say(id, { busy: false, err: `${sorry}${j?.wait ? "" : " Short orders work without it, like “show support and resistance”, “4h chart” or “line at 45000”."}` });
  }
  askRef.current = ask;
  const answerLang = (l) => {
    setLang(l);
    if (answer?.moment && answer.say) {
      const id = ++n.current;
      setAnswer({ ...answer, id, busy: true, say: null });
      langRef.current = { id, moment: answer.moment };
    }
  };
  const langRef = useRef(null);
  useEffect(() => {
    const r = langRef.current;
    langRef.current = null;
    if (r) why(r.moment, r.id);
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const askWhy = (t) => {
    const id = ++n.current;
    setAnswer({ id, ask: `Why did ${sym} move ${when(t, step)}?`, did: [], busy: true });
    why({ t0: t }, id);
  };

  /* ---------- the screen ---------- */
  if (!coin) return <section className="min-h-[360px] flex items-center justify-center text-[12.5px] font-bold text-emerald-200/50">Finding the busiest coin…</section>;
  const layerName = (id) => LAYER_INFO[id].name;
  const tools = {
    story: () => <StoryTool c={calm} step={step} jump={jump} show={show} ask={ask} lang={lang} setLang={answerLang} />,
    read: () => <ReadTool c={calm} />,
    mtf: () => <MtfTool c={calm} step={step} />,
    volat: () => <VolatilityTool v={vol} have={calm.length} />,
    volume: () => <VolumeTool c={calm} />,
    compare: () => <CompareTool c={calm} sym={sym} step={step} bench={bench} setBench={setBench} />,
    structure: () => <StructureTool c={calm} step={step} jump={jump} />,
    shapes: () => <ShapesTool c={calm} step={step} jump={jump} />,
    candles: () => <CandlesTool scan={scan} have={calm.length} step={step} jump={jump} />,
    signals: () => <SignalsTool scan={sig} have={calm.length} pick={sigPick} setPick={setSigPick} />,
    diverge: () => <DivergeTool c={calm} step={step} jump={jump} />,
    moves: () => <MovesTool c={calm} step={step} jump={jump} why={askWhy} />,
    alike: () => <AlikeTool c={calm} step={step} sym={sym} coin={coin} jump={jump} alike={alike} setAlike={setAlike} />,
    levels: () => <LevelsTool levels={levels} last={last} onAlert={onAddAlert ? alertAt : null} />,
    zones: () => <ZonesTool c={calm} step={step} last={last} jump={jump} />,
    days: () => <DaysTool c={calm} step={step} last={last} />,
    sessions: () => <SessionsTool c={calm} step={step} />,
    vwap: () => <VwapTool c={calm} step={step} last={last} anchor={anchor} setAnchor={setAnchor} picking={picking} setPicking={setPicking} />,
    test: () => <StrategyTool c={calm} step={step} sym={sym} s={strat} setS={setStrat} res={res} jump={jump} more={lab.loadMore} loadingMore={lab.loadingMore} />,
    replay: () => <ReplayTool full={full} at={at} step={step} replay={replay} setReplay={setReplay} back={backN} setBack={setBackN} start={startReplay} go={stepReplay} paper={paper} openPaper={(side) => setPaper((v) => ({ ...v, pos: { side, entry: last, t0: c.at(-1).time } }))} closePaper={closePaper} pnl={paper.pos ? gain(paper.pos, last) : null} />,
    guess: () => <GuessTool c={calm} step={step} />,
    ahead: () => <AheadTool c={calm} step={step} />,
    season: () => <SeasonTool c={calm} step={step} />,
    risk: () => (
      <RiskTool
        r={risk}
        set={(x) => setRisk((v) => ({ ...v, ...x }))}
        fill={fillRisk}
        sym={sym}
        onAlert={onAddAlert ? alertAt : null}
        draw={(k, entry, stop, target) => {
          const d = toDrawing({ k, a: { at: "NOW" }, entry, stop, take: target || null }, { c, step, refs: chartRefs(c, null) });
          if (d) hand.current?.setDrawings((l) => [...l, { ...d, id: uid() }]);
          see();
        }}
      />
    ),
    notes: () => <NotesTool storageKey={`pr_lab_notes_v1:${keyOf(coin)}`} sym={sym} />,
    layouts: () => (
      <LayoutsTool
        c={c}
        step={step}
        sym={sym}
        tf={lab.tf}
        picture={() => hand.current?.picture()}
        get={() => ({ tf, look: hand.current?.look(), layers })}
        apply={(l) => {
          if (!l) return;
          if (l.tf) setTf(l.tf);
          if (l.look) hand.current?.setLook(l.look);
          setLayers((l.layers || []).filter((x) => LAYER_INFO[x]));
        }}
      />
    ),
  };

  return (
    <section aria-label="Chart Lab" className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-3 items-start">
      {/* which coin */}
      <div className="min-w-0 xl:col-span-2 bg-[#08130e] border border-emerald-900/60 rounded-2xl p-2.5 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="lg:w-[380px] shrink-0">
          <CoinPicker coins={coins} onPick={pick} seed={find} slash placeholder="Search any coin: name, ticker or address" />
        </div>
        <div className="min-w-0 flex gap-1.5 overflow-x-auto no-scrollbar">
          {quick.map((x) => (
            <button key={keyOf(x)} type="button" onClick={() => pick(x)} aria-pressed={keyOf(x) === keyOf(coin)} className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[12px] font-bold ${keyOf(x) === keyOf(coin) ? "border-emerald-400 bg-emerald-500/15 text-white" : "border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              <TokenLogo src={x.info?.imageUrl} mint={x.baseToken.address} symbol={x.baseToken.symbol} sizeClass="w-4 h-4 rounded text-[7px]" />
              {x.baseToken.symbol.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* the chart, and right under it the box that tells the chart what to do (an order and what it did are seen
          together); the two stay in view while the tools beside them scroll, when both fit on the screen */}
      <div ref={leftBox} className={`min-w-0 order-2 xl:order-none space-y-3 ${leftFits ? "xl:sticky xl:top-20" : ""}`}>
        <div ref={chartBox} className="min-w-0 scroll-mt-20 bg-[#08130e] border border-emerald-900/60 rounded-2xl p-2 sm:p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-2 min-w-0">
              <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-7 h-7 rounded-lg text-[10px]" />
              <span className="font-black text-white text-[16px]">{sym}</span>
              <span className="text-[12px] text-emerald-200/55 truncate max-w-[9rem]">{lab.chain ? chainLabel(lab.chain) : coin.baseToken?.name}</span>
            </span>
            <span className="text-[16px] font-black text-white tabular-nums">{fp(last || Number(coin.priceUsd))}</span>
            {!replay && <Move v={coin.priceChange?.h24} span="24h" className="text-[13px]" />}
            {replay && <span className="rounded-md bg-amber-500/15 text-amber-200 px-2 py-0.5 text-[12px] font-black">Replay {when(c.at(-1).time, step)}</span>}
            <span className="sm:ml-auto max-w-full">
              <Seg value={tf} options={TIMEFRAMES.filter((t) => !t.short).map((t) => [t.id, t.label])} onChange={setTf} label="Candle size" />
            </span>
          </div>
          <AnalyzerChart
            title={`$${sym}`}
            candles={c}
            loading={lab.loading}
            intervalSec={step}
            storageKey={`lab:${keyOf(coin)}`}
            height={460}
            control={hand}
            autoShapes={auto}
            room={room}
            onNeedOlder={replay ? undefined : lab.loadMore}
            onCandle={(t) => picking && (setAnchor(t), setPicking(false))}
            onAlertAt={onAddAlert ? alertAt : undefined}
            overlayLines={overlay.lines}
            overlayMarkers={overlay.marks}
            emptyText={lab.chain && !lab.net ? "Charts for this chain aren't available yet." : "Loading real candles…"}
          />
          {picking && <p className="text-[13px] font-bold text-amber-200">Tap the candle to start from.</p>}

          {/* what the site drew by itself */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Btn strong onClick={() => ask("Mark up this chart")} title="Draws the levels, lines and patterns that matter on this chart">
              <Sparkles className="w-3.5 h-3.5" /> Mark up
            </Btn>
            <Btn onClick={() => setLayersOpen((v) => !v)} title="Drawings the site works out from the candles">
              <Layers className="w-3.5 h-3.5" /> Auto drawings {layersOpen ? "▴" : "▾"}
            </Btn>
            {drawn.map((d) => (
              <span key={d.id} title={d.note} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 pl-2 pr-1 py-0.5 text-[12px] font-bold text-emerald-100">
                {layerName(d.id)}
                {!d.shapes.length && <span className="font-normal text-emerald-200/55">none here</span>}
                <button type="button" aria-label={`Remove ${layerName(d.id)}`} onClick={() => (setLayers((l) => l.filter((x) => x !== d.id)), TOOL_LAYERS[tool]?.includes(d.id) && setOnChartToo(false))} className="p-0.5 text-emerald-200/55 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
            {marked.map((m) => (
              <span key={m.id} className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/70 pl-2 pr-1 py-0.5 text-[12px] font-bold text-emerald-100">
                <i className="w-2 h-2 rounded-full" style={{ background: m.color }} /> {m.if.map((r) => ruleText(r, fp)).join(" and ")} · {m.hit.length}
                <button type="button" aria-label="Remove these marks" onClick={() => setMarks((l) => l.filter((x) => x.id !== m.id))} className="p-0.5 text-emerald-200/55 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
            {auto && (
              <span className="ml-auto inline-flex gap-1.5">
                <Btn onClick={keepDrawn} title="Turns them into your own drawings, so you can move and change them"><Bookmark className="w-3.5 h-3.5" /> Make them mine</Btn>
                <Btn onClick={() => (setLayers([]), setLit(null), setOnChartToo(false))} title="Takes the automatic drawings off the chart"><Trash2 className="w-3.5 h-3.5" /> Clear</Btn>
              </span>
            )}
          </div>
          {layersOpen && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {Object.entries(LAYER_INFO).map(([id, l]) => {
                const on = shown.includes(id);
                return (
                  <button key={id} type="button" aria-pressed={on} onClick={() => (on ? setLayers((x) => x.filter((y) => y !== id)) : addLayers([id]))} className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left ${on ? "border-emerald-500/60 bg-emerald-500/12" : "border-emerald-900/60 bg-[#040a07] hover:border-emerald-500/50"}`}>
                    {on ? <Eye className="w-4 h-4 mt-0.5 shrink-0 text-emerald-300" /> : <EyeOff className="w-4 h-4 mt-0.5 shrink-0 text-emerald-200/35" />}
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-black text-white">{l.name}</span>
                      <span className="block text-[11.5px] leading-snug text-emerald-200/55">{l.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {drawn.some((d) => d.note) && (
            <ul className="text-[12.5px] leading-snug text-emerald-100/80 space-y-0.5">
              {drawn.filter((d) => d.note).slice(-4).map((d) => (
                <li key={d.id}><b className="text-white">{layerName(d.id)}:</b> {d.note}.</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-emerald-200/50">
            <span>
              {c.length ? `${c.length.toLocaleString()} real ${lab.tf} candles` : "Waiting for real candles"}
              {lab.tf !== tf ? ` (this coin has no ${tf} candles yet)` : ""}
              {lab.loadMore ? ". Scroll back for older ones" : ""}
            </span>
            {onChart && (
              <button type="button" onClick={() => onChart(coin)} className="inline-flex items-center gap-1 text-[12.5px] font-black text-emerald-300 hover:text-white">
                Open the coin&apos;s page <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <LabAI sym={sym} ask={ask} answer={answer} close={() => setAnswer(null)} undo={undo} canUndo={backs.current.length > 0} lang={lang} setLang={answerLang} />
      </div>

        {/* the tools */}
        <div className="min-w-0 order-4 xl:order-none bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-3">
          <div role="tablist" aria-label="Kinds of tools" className="flex gap-1 rounded-xl bg-[#040a07] p-1">
            {GROUPS.map(([id, name, list]) => (
              <button key={id} type="button" role="tab" aria-selected={group === id} onClick={() => group !== id && setTool(list[0][0])} className={`flex-auto px-1.5 py-1.5 rounded-lg text-[12.5px] font-black ${group === id ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"}`}>
                {name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GROUPS.find(([id]) => id === group)[2].map(([id, name]) => (
              <button key={id} type="button" aria-pressed={tool === id} onClick={() => (setTool(id), setLit(null), setOnChartToo(true))} className={`px-2.5 py-1 rounded-lg border text-[12.5px] font-bold ${tool === id ? "border-emerald-400 bg-emerald-500/15 text-white" : "border-emerald-900/70 bg-[#040a07] text-emerald-200/70 hover:text-white"}`}>
                {name}
              </button>
            ))}
          </div>
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 mt-px shrink-0 text-emerald-300/70" />
            <p className="flex-1 text-[12.5px] leading-snug text-emerald-100/80">{HELP[tool]}</p>
            {DRAWS.has(tool) && (
              <button type="button" aria-pressed={onChartToo} onClick={() => setOnChartToo((v) => !v)} title="Show this tool on the chart" className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[12px] font-bold ${onChartToo ? "border-emerald-500/60 text-emerald-200 bg-emerald-500/10" : "border-emerald-900/70 text-emerald-200/55"}`}>
                {onChartToo ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />} On chart
              </button>
            )}
          </div>
          {c.length || tool === "notes" ? tools[tool]() : <p className="py-10 text-center text-[12.5px] text-emerald-200/50">Waiting for the candles…</p>}
        </div>
    </section>
  );
}
// an exchange-listed coin has real news; a small pool coin rarely has
const onBig = (c) => !coinChain(c) || Number(c?.marketCap) > 50e6;
