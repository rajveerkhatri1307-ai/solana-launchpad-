"use client";

// Pro Hub "Chart Lab": search any coin (any chain, or exchange coins like BTC) and analyse it
// yourself on its real chart. Every figure here is computed only from the real candles shown
// (GeckoTerminal, Binance, pump.fun trades: the same loader as the coin page); nothing is
// estimated or invented. Tools: auto read, levels (swing S/R, Fibonacci, pivots), strategy
// backtest, bar replay with paper trading (the future candles are hidden, then revealed one by one),
// candle pattern scanner (what really happened after each pattern on this coin), seasonality
// (by hour / weekday, visitor's local time), position/risk calculator, private notes saved in this browser, and (labTools.js)
// the same read on longer timeframes, a comparison against BTC/ETH/SOL/BNB and volume by price.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, FlaskConical, Gauge, Layers, History, Calculator, NotebookPen, ExternalLink, Loader2, X, Rewind, Play, Pause, SkipBack, SkipForward, Shapes, CalendarClock, GitCompare, Layers3, BarChartHorizontal, Radar, Activity, Eye, EyeOff, Info } from "lucide-react";
import { CompareTool, MtfTool, VolumeTool, SignalsTool, VolatilityTool, signalScan, volatilityStats, volumeSummary, SIGNALS } from "./labTools";
import AnalyzerChart from "./AnalyzerChart";
import TokenLogo from "./TokenLogo";
import { useChartHistory, TIMEFRAMES, BINANCE_SOLANA_MINTS } from "./useChartHistory";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "./useLiveCandleStream";
import { cleanCandles, ema, rsi, bollinger, atr, keyLevels, technicalRead } from "./analyzerMath";
import { formatExactPrice } from "./chartHelpers";
import { coinChain, gtNetworkOf, chainLabel } from "./chains";
import { useSafeCoins } from "./coinSafety";

const fp = (v) => (Number.isFinite(v) && v > 0 ? formatExactPrice(v) : "—");
const pct = (v, d = 2) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
const usd = (v) => (!Number.isFinite(v) ? "—" : `$${Math.abs(v) >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : v.toFixed(2)}`);
const tone = (v) => (v > 0 ? "text-emerald-300" : v < 0 ? "text-red-300" : "text-emerald-100");
const STABLE = /^(USD|EUR|DAI|FDUSD|TUSD|PYUSD|BUSD|USDE)/i;
const keyOf = (c) => `${coinChain(c) || "cex"}:${c?.baseToken?.address || ""}`;

const TOOLS = [
  ["read", "Auto read", Gauge],
  ["signals", "Signals", Radar],
  ["volat", "Volatility", Activity],
  ["mtf", "Timeframes", Layers3],
  ["compare", "Compare", GitCompare],
  ["volume", "Volume", BarChartHorizontal],
  ["levels", "Levels", Layers],
  ["replay", "Replay", Rewind],
  ["patterns", "Patterns", Shapes],
  ["backtest", "Backtest", History],
  ["season", "Seasonality", CalendarClock],
  ["risk", "Risk calc", Calculator],
  ["notes", "Notes", NotebookPen],
];

// One line under the tool buttons saying what the open tool does (and what it draws on the chart)
const TOOL_HELP = {
  read: "A quick verdict from trend, momentum and volume on the candles shown.",
  signals: "Where RSI, MACD, EMA, breakout and volume signals fired on this coin, and what price did next. Tap one to mark it on the chart.",
  volat: "How wild the coin is now vs its own past: ATR, squeezes, drawdowns. Draws ±1 ATR on the chart.",
  mtf: "The same read on longer timeframes, built from the chart's real candles.",
  compare: "Move, correlation and beta against BTC, ETH, SOL or BNB over the same candles.",
  volume: "Which prices traded the most volume. Draws the busiest price and the 70% zone on the chart.",
  levels: "Support/resistance, Fibonacci and pivots. Draws them on the chart.",
  replay: "Go back in time and play candles one by one; practise trades without seeing the future.",
  patterns: "Candle patterns on this coin and what really happened 5 candles later. Marks them on the chart.",
  backtest: "Test a simple strategy on the candles shown, fees included. Marks every buy and sell on the chart.",
  season: "Average move by hour of day or day of week (your local time).",
  risk: "Position size from your account, risk and stop. Draws entry, stop and target on the chart.",
  notes: "Private notes for this coin, kept in this browser.",
};

// ---------- candle patterns (real candles only) ----------
const PATTERNS = {
  bullEngulf: { name: "Bullish engulfing", bias: 1 },
  bearEngulf: { name: "Bearish engulfing", bias: -1 },
  hammer: { name: "Hammer", bias: 1 },
  star: { name: "Shooting star", bias: -1 },
  soldiers: { name: "3 green in a row", bias: 1 },
  crows: { name: "3 red in a row", bias: -1 },
  doji: { name: "Doji (indecision)", bias: 0 },
};
const AHEAD = 5;
function scanPatterns(c) {
  const hits = [];
  for (let i = 2; i < c.length; i++) {
    const b = c[i], p = c[i - 1], q = c[i - 2];
    const range = b.high - b.low;
    if (!(range > 0)) continue;
    const body = Math.abs(b.close - b.open);
    const upW = b.high - Math.max(b.open, b.close), loW = Math.min(b.open, b.close) - b.low;
    const green = b.close > b.open, pGreen = p.close > p.open, qGreen = q.close > q.open;
    const pBody = Math.abs(p.close - p.open);
    const found = [];
    if (green && !pGreen && pBody > 0 && b.close >= p.open && b.open <= p.close && body > pBody) found.push("bullEngulf");
    else if (!green && pGreen && pBody > 0 && b.open >= p.close && b.close <= p.open && body > pBody) found.push("bearEngulf");
    if (body <= range * 0.08) found.push("doji");
    else if (loW >= body * 2 && upW <= range * 0.15 && p.close < q.close) found.push("hammer");
    else if (upW >= body * 2 && loW <= range * 0.15 && p.close > q.close) found.push("star");
    if (green && pGreen && qGreen && b.close > p.close && p.close > q.close && !(c[i - 3] && c[i - 3].close > c[i - 3].open)) found.push("soldiers");
    if (!green && !pGreen && !qGreen && b.close < p.close && p.close < q.close && !(c[i - 3] && c[i - 3].close < c[i - 3].open)) found.push("crows");
    for (const k of found) {
      const after = c[i + AHEAD];
      hits.push({ k, i, time: b.time, price: b.close, ret: after ? (after.close / b.close - 1) * 100 : null });
    }
  }
  const stats = Object.keys(PATTERNS).map((k) => {
    const done = hits.filter((h) => h.k === k && h.ret != null);
    const bias = PATTERNS[k].bias;
    const avg = done.length ? done.reduce((s, h) => s + h.ret, 0) / done.length : null;
    const worked = done.length && bias ? (done.filter((h) => (bias > 0 ? h.ret > 0 : h.ret < 0)).length / done.length) * 100 : null;
    const bigMove = done.length ? done.reduce((s, h) => s + Math.abs(h.ret), 0) / done.length : null;
    return { k, n: hits.filter((h) => h.k === k).length, done: done.length, avg, worked, bigMove };
  });
  return { hits, stats };
}

// ---------- seasonality (visitor's local time) ----------
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function seasonality(c, by) {
  const n = by === "hour" ? 24 : 7;
  const B = Array.from({ length: n }, () => ({ n: 0, sum: 0, up: 0 }));
  for (const b of c) {
    if (!(b.open > 0)) continue;
    const d = new Date(b.time * 1000);
    const k = by === "hour" ? d.getHours() : d.getDay();
    const r = (b.close / b.open - 1) * 100;
    B[k].n++;
    B[k].sum += r;
    if (b.close > b.open) B[k].up++;
  }
  return B.map((x, k) => ({ k, label: by === "hour" ? String(k).padStart(2, "0") : WEEKDAYS[k], n: x.n, avg: x.n ? x.sum / x.n : null, up: x.n ? (x.up / x.n) * 100 : null }));
}

// ---------- search ----------
export function useCoinSearch(q, coins) {
  const [remote, setRemote] = useState({ q: "", list: [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setBusy(false);
      return setRemote({ q: "", list: [] });
    }
    let off = false;
    setBusy(true);
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(s)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !off && setRemote({ q: s, list: Array.isArray(d?.coins) ? d.coins : [] }))
        .catch(() => {})
        .finally(() => !off && setBusy(false));
    }, 350);
    return () => {
      off = true;
      clearTimeout(t);
      setBusy(false);
    };
  }, [q]);
  const remoteSafe = useSafeCoins(remote.list);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const local = coins.filter((c) => {
      const b = c.baseToken || {};
      return (b.symbol || "").toLowerCase().startsWith(s) || (b.name || "").toLowerCase().includes(s) || (b.address || "").toLowerCase() === s;
    });
    const seen = new Set();
    const all = [];
    for (const c of [...local, ...(remote.q === q.trim() ? remoteSafe : [])]) {
      const k = keyOf(c);
      if (!c?.baseToken?.address || seen.has(k)) continue;
      seen.add(k);
      all.push(c);
    }
    // Exact ticker/name/address first, then ticker or name starting with the search; bigger coins first
    const rank = (c) => {
      const b = c.baseToken || {};
      const sy = (b.symbol || "").toLowerCase(), nm = (b.name || "").toLowerCase(), ad = (b.address || "").toLowerCase();
      return sy === s || nm === s || ad === s ? 3 : sy.startsWith(s) || nm.startsWith(s) ? 2 : 1;
    };
    const size = (c) => Number(c.marketCap || c.fdv || 0) + Number(c.volume?.h24 || 0);
    return all.sort((a, b) => rank(b) - rank(a) || Boolean(a.suspect) - Boolean(b.suspect) || size(b) - size(a)).slice(0, 10);
  }, [q, coins, remote, remoteSafe]);
  return { results, busy };
}

// ---------- backtests (long only, enter and exit at the signal candle's close) ----------
const STRATS = {
  ema: { label: "EMA 9 / 21 cross", about: "Buy when EMA 9 crosses above EMA 21, sell when it crosses back below." },
  rsi: { label: "RSI 30 / 70", about: "Buy when RSI (14) climbs back above 30, sell when it reaches 70." },
  bb: { label: "Bollinger bounce", about: "Buy a close below the lower band, sell when price closes back above the middle line." },
  brk: { label: "20-bar breakout", about: "Buy a close above the last 20 bars' high, sell a close below the last 10 bars' low." },
};

function backtest(c, kind, feePct) {
  const closes = c.map((b) => b.close);
  const n = c.length;
  if (n < 30) return null;
  const e9 = ema(closes, 9), e21 = ema(closes, 21);
  const r = rsi(closes);
  const bb = bollinger(closes);
  const enter = (i) => {
    if (kind === "ema") return e9[i] != null && e21[i] != null && e9[i - 1] != null && e21[i - 1] != null && e9[i] > e21[i] && e9[i - 1] <= e21[i - 1];
    if (kind === "rsi") return r[i] != null && r[i - 1] != null && r[i] > 30 && r[i - 1] <= 30;
    if (kind === "bb") return bb.lower[i] != null && closes[i] < bb.lower[i];
    if (kind === "brk") return i >= 20 && closes[i] > Math.max(...c.slice(i - 20, i).map((b) => b.high));
    return false;
  };
  const exit = (i) => {
    if (kind === "ema") return e9[i] != null && e21[i] != null && e9[i] < e21[i] && e9[i - 1] >= e21[i - 1];
    if (kind === "rsi") return r[i] != null && r[i] >= 70;
    if (kind === "bb") return bb.mid[i] != null ? closes[i] > bb.mid[i] : false;
    if (kind === "brk") return i >= 10 && closes[i] < Math.min(...c.slice(i - 10, i).map((b) => b.low));
    return false;
  };
  const fee = feePct / 100;
  const trades = [];
  let open = null;
  let eq = 1;
  let peak = 1;
  let maxDd = 0;
  const curve = [];
  for (let i = 1; i < n; i++) {
    if (!open && enter(i)) open = { i, price: closes[i] };
    else if (open && exit(i)) {
      const ret = (closes[i] / open.price) * (1 - fee) * (1 - fee) - 1;
      eq *= 1 + ret;
      trades.push({ from: c[open.i].time, to: c[i].time, entry: open.price, exit: closes[i], ret: ret * 100 });
      open = null;
    }
    const mark = open ? eq * (closes[i] / open.price) * (1 - fee) : eq;
    peak = Math.max(peak, mark);
    maxDd = Math.max(maxDd, (1 - mark / peak) * 100);
    curve.push(mark);
  }
  const openRet = open ? ((closes[n - 1] / open.price) * (1 - fee) * (1 - fee) - 1) * 100 : null;
  const wins = trades.filter((t) => t.ret > 0).length;
  return {
    trades,
    open: open ? { from: c[open.i].time, entry: open.price, ret: openRet } : null,
    total: (curve.at(-1) - 1) * 100,
    hold: (closes[n - 1] / closes[0] - 1) * 100,
    winRate: trades.length ? (wins / trades.length) * 100 : null,
    best: trades.length ? Math.max(...trades.map((t) => t.ret)) : null,
    worst: trades.length ? Math.min(...trades.map((t) => t.ret)) : null,
    maxDd,
    curve,
    holdCurve: closes.slice(1).map((v) => v / closes[0]),
  };
}

function EquityLines({ a, b }) {
  if (!a?.length) return null;
  const all = [...a, ...b];
  const lo = Math.min(...all), hi = Math.max(...all);
  const span = hi - lo || 1;
  const path = (arr) => arr.map((v, i) => `${((i / Math.max(1, arr.length - 1)) * 100).toFixed(2)},${(38 - ((v - lo) / span) * 36).toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="w-full h-16">
      <polyline points={path(b)} fill="none" stroke="#64748b" strokeWidth="0.8" vectorEffect="non-scaling-stroke" strokeDasharray="2 2" />
      <polyline points={path(a)} fill="none" stroke="#16c784" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const tTime = (s) => new Date(s * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

// ---------- main ----------
export default function HubChartLab({ coins = [], onChart }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [coin, setCoin] = useState(null);
  const [tf, setTf] = useState("1h");
  const [effectiveTf, setEffectiveTf] = useState("1h");
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [poolState, setPoolState] = useState({ addr: "", pool: "" });
  const [source, setSource] = useState("");
  const [tool, setTool] = useState("read");
  const [overlayOn, setOverlayOn] = useState(true);
  const [sigPick, setSigPick] = useState("");
  const boxRef = useRef(null);
  const searchRef = useRef(null);
  // "/" jumps to the search box (like most trading sites)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const box = searchRef.current;
      if (!box || !box.offsetParent) return;
      e.preventDefault();
      box.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const quick = useMemo(
    () =>
      [...coins]
        .filter((c) => c?.baseToken?.address && Number(c.volume?.h24) > 0 && !STABLE.test(c.baseToken.symbol || ""))
        .sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0))
        .filter((c, i, a) => a.findIndex((x) => (x.baseToken.symbol || "").toUpperCase() === (c.baseToken.symbol || "").toUpperCase()) === i)
        .slice(0, 10),
    [coins]
  );
  // Start on the most-traded coin so the lab is never empty
  useEffect(() => {
    if (!coin && quick[0]) setCoin(quick[0]);
  }, [coin, quick]);

  const { results, busy } = useCoinSearch(q, coins);
  useEffect(() => {
    const off = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, []);

  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "").toUpperCase();
  const chain = coinChain(coin);
  const isSolana = chain === "solana";
  const otherChain = Boolean(chain) && !isSolana;
  const gtNet = gtNetworkOf(chain);
  const useBinanceSource = !chain || Boolean(BINANCE_SOLANA_MINTS[addr]);
  const initialPair = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  const resolvedPool = poolState.addr === addr ? poolState.pool : "";
  const addrNow = useRef(addr);
  addrNow.current = addr;
  // bound to its coin: a late answer for the coin picked before never becomes this coin's pool
  const setResolvedPool = useCallback((pool) => addrNow.current === addr && setPoolState({ addr, pool: String(pool || "") }), [addr]);
  const activePool = resolvedPool || initialPair;

  // Which coin/timeframe the candles on screen belong to (the first render after a switch still
  // holds the previous coin's candles; nothing is prefilled from those)
  const loadedFor = useRef("");
  useEffect(() => {
    loadedFor.current = "";
    setCandles([]);
    setResolvedPool("");
    setSource("");
    setLoading(true);
  }, [addr]);
  useEffect(() => {
    loadedFor.current = "";
    setCandles([]);
    setLoading(true);
    setEffectiveTf(tf);
  }, [tf]);
  useEffect(() => {
    if (candles.length) loadedFor.current = `${addr}:${tf}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles]);

  useChartHistory({ coin, addr, sym, tf, activePool, isSolana, network: gtNet, useBinanceSource, setResolvedPool, setCandles, setLoadingChart: setLoading, setEffectiveTf, setSource });
  const binanceLive = useBinanceSource && source === "binance";
  const onTick = useCallback(
    (tick) => {
      if (!tick?.price) return;
      if (tick.poolAddress && !resolvedPool) setResolvedPool(tick.poolAddress);
      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, effectiveTf, tick.volDelta || 0));
    },
    [effectiveTf, resolvedPool]
  );
  const exLive = useBinanceSource && !isSolana && (String(source).startsWith("ex:") || source === "coingecko") ? coin?.cgId || addr : "";
  useLiveCandleStream({ addr: coin && !otherChain ? addr : "", symbol: sym, pair: binanceLive ? `${BINANCE_SOLANA_MINTS[addr] || sym}USDT` : activePool, isSolana: !binanceLive && isSolana, cexId: exLive, onTick });

  const full = useMemo(() => cleanCandles(candles), [candles]);

  // Bar replay: the chart and every tool see only the candles up to the replay point; the
  // later (real) candles are revealed one by one. Paper trades fill at the replayed close.
  const [replay, setReplay] = useState(null); // { idx, playing, speed }
  const [paper, setPaper] = useState({ pos: null, trades: [] });
  const [replayBack, setReplayBack] = useState(100);
  useEffect(() => {
    setReplay(null);
    setPaper({ pos: null, trades: [] });
  }, [addr, tf]);
  const startReplay = () => {
    if (full.length < 30) return;
    const back = Math.min(Math.max(10, replayBack), full.length - 20);
    setReplay({ idx: full.length - 1 - back, playing: false, speed: 1 });
    setPaper({ pos: null, trades: [] });
  };
  const stepReplay = useCallback(
    (d) =>
      setReplay((r) => {
        if (!r) return r;
        const idx = Math.max(19, Math.min(full.length - 1, r.idx + d));
        return { ...r, idx, playing: idx >= full.length - 1 ? false : r.playing };
      }),
    [full.length]
  );
  useEffect(() => {
    if (!replay?.playing) return undefined;
    const id = setInterval(() => stepReplay(1), [900, 450, 180][replay.speed - 1] || 900);
    return () => clearInterval(id);
  }, [replay?.playing, replay?.speed, stepReplay]);
  const clean = useMemo(() => (replay ? full.slice(0, replay.idx + 1) : full), [full, replay]);
  const replayPrice = replay ? full[replay.idx]?.close || 0 : 0;
  const PAPER_USD = 1000;
  const paperOpen = (side) =>
    setPaper((pp) => (pp.pos || !replayPrice ? pp : { ...pp, pos: { side, entry: replayPrice, idx: replay.idx, time: full[replay.idx].time } }));
  const paperClose = () =>
    setPaper((pp) => {
      if (!pp.pos || !replayPrice) return pp;
      const raw = pp.pos.side === "long" ? replayPrice / pp.pos.entry - 1 : pp.pos.entry / replayPrice - 1;
      const r = (raw - 0.005) * 100; // 0.25% fee in and out
      return { pos: null, trades: [...pp.trades, { ...pp.pos, exit: replayPrice, bars: replay.idx - pp.pos.idx, ret: r, pnl: (PAPER_USD * r) / 100 }] };
    });
  const openPnl = paper.pos && replayPrice ? ((paper.pos.side === "long" ? replayPrice / paper.pos.entry - 1 : paper.pos.entry / replayPrice - 1) - 0.005) * 100 : null;
  const paperTotal = paper.trades.reduce((s, t) => s + t.pnl, 0);

  const pat = useMemo(() => (tool === "patterns" && clean.length >= 20 ? scanPatterns(clean) : null), [tool, clean]);
  const intraday = (TF_SECONDS[effectiveTf] || 60) < 86400;
  const [seasonBy, setSeasonBy] = useState("hour");
  const seasonMode = intraday ? seasonBy : "weekday";
  const season = useMemo(() => (tool === "season" && clean.length >= 20 ? seasonality(clean, seasonMode) : null), [tool, clean, seasonMode]);
  const last = clean.at(-1)?.close || 0;
  const read = useMemo(() => (clean.length ? technicalRead(clean) : null), [clean]);
  const stats = useMemo(() => {
    if (clean.length < 2) return null;
    const closes = clean.map((b) => b.close);
    const rets = closes.slice(1).map((v, i) => Math.log(v / closes[i]));
    const mean = rets.reduce((s, v) => s + v, 0) / rets.length;
    const sd = Math.sqrt(rets.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, rets.length - 1));
    const back = (k) => (closes.length > k ? (closes.at(-1) / closes[closes.length - 1 - k] - 1) * 100 : null);
    const hi = Math.max(...clean.map((b) => b.high)), lo = Math.min(...clean.map((b) => b.low));
    const vols = clean.map((b) => b.volume || 0);
    return {
      bars: clean.length,
      range: (closes.at(-1) / closes[0] - 1) * 100,
      hi,
      lo,
      fromHi: (closes.at(-1) / hi - 1) * 100,
      fromLo: (closes.at(-1) / lo - 1) * 100,
      vol: sd * 100,
      atrPct: (() => {
        const a = atr(clean).at(-1);
        return a != null ? (a / closes.at(-1)) * 100 : null;
      })(),
      avgVol: vols.some((v) => v > 0) ? vols.reduce((s, v) => s + v, 0) / vols.length : null,
      r1: back(1),
      r5: back(5),
      r20: back(20),
      upBars: (clean.filter((b) => b.close >= b.open).length / clean.length) * 100,
    };
  }, [clean]);

  const levels = useMemo(() => {
    if (clean.length < 10) return null;
    const kl = keyLevels(clean);
    const hi = Math.max(...clean.map((b) => b.high)), lo = Math.min(...clean.map((b) => b.low));
    const fib = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].map((f) => ({ f, price: hi - (hi - lo) * f }));
    const p = clean.at(-2) || clean.at(-1);
    const P = (p.high + p.low + p.close) / 3;
    const pivots = [
      ["R2", P + (p.high - p.low)],
      ["R1", 2 * P - p.low],
      ["Pivot", P],
      ["S1", 2 * P - p.high],
      ["S2", P - (p.high - p.low)],
    ].filter(([, v]) => v > 0);
    return { ...kl, fib, pivots, hi, lo };
  }, [clean]);

  // Backtest
  const [strat, setStrat] = useState("ema");
  const [feePct, setFeePct] = useState("0.25");
  const bt = useMemo(() => (tool === "backtest" ? backtest(clean, strat, Math.max(0, Number(feePct) || 0)) : null), [tool, clean, strat, feePct]);

  // Risk calculator (prefilled from the real chart: last price, nearest support/resistance or ±ATR)
  const [acct, setAcct] = useState("1000");
  const [riskPct, setRiskPct] = useState("1");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const prefill = useCallback(() => {
    if (!last) return;
    const a = atr(clean).at(-1) || last * 0.03;
    const sup = levels?.support?.[0]?.price;
    const res = levels?.resistance?.[0]?.price;
    const sig = (v) => String(Number(v.toPrecision(6)));
    setEntry(sig(last));
    setStop(sig(sup && last - sup >= a * 0.5 ? sup : Math.max(last - 2 * a, last * 0.5)));
    setTarget(sig(res && res - last >= a * 0.5 ? res : last + 3 * a));
  }, [last, clean, levels]);
  const filledFor = useRef("");
  useEffect(() => {
    const k = `${addr}:${effectiveTf}`;
    if (loadedFor.current === `${addr}:${tf}` && last && clean.length >= 10 && filledFor.current !== k) {
      filledFor.current = k;
      prefill();
    }
  }, [addr, tf, effectiveTf, last, clean.length, prefill]);
  const risk = useMemo(() => {
    const A = Number(acct), R = Number(riskPct), E = Number(entry), S = Number(stop), T = Number(target);
    if (!(A > 0 && R > 0 && E > 0 && S > 0) || S === E) return null;
    const long = S < E;
    const perCoin = Math.abs(E - S);
    const riskUsd = (A * R) / 100;
    const coinsN = riskUsd / perCoin;
    const size = coinsN * E;
    const reward = T > 0 ? (long ? T - E : E - T) : null;
    return { long, riskUsd, coinsN, size, lev: size / A, rr: reward != null ? reward / perCoin : null, gain: reward != null ? reward * coinsN : null, stopPct: ((S / E) - 1) * 100, targetPct: T > 0 ? ((T / E) - 1) * 100 : null };
  }, [acct, riskPct, entry, stop, target]);

  // Signals, volatility and volume summary (computed only while their tool is open)
  const sigScan = useMemo(() => (tool === "signals" ? signalScan(clean) : null), [tool, clean]);
  const volat = useMemo(() => (tool === "volat" ? volatilityStats(clean) : null), [tool, clean]);
  const vsum = useMemo(() => (tool === "volume" ? volumeSummary(clean) : null), [tool, clean]);
  useEffect(() => setSigPick(""), [addr, tf]);

  // What the open tool draws on the chart (real figures only; "Show on chart" turns it off)
  const overlay = useMemo(() => {
    if (!overlayOn) return { lines: null, marks: null };
    const G = "rgba(14,203,129,0.85)", R = "rgba(246,70,93,0.85)", A = "rgba(250,204,21,0.8)";
    if (tool === "levels" && levels) {
      const lines = [
        ...(levels.resistance || []).slice(0, 3).map((l) => ({ price: l.price, color: R, title: l.touches > 1 ? `R ×${l.touches}` : "R" })),
        ...(levels.support || []).slice(0, 3).map((l) => ({ price: l.price, color: G, title: l.touches > 1 ? `S ×${l.touches}` : "S" })),
        ...levels.fib.filter((f) => f.f === 0.382 || f.f === 0.5 || f.f === 0.618).map((f) => ({ price: f.price, color: "rgba(167,139,250,0.75)", title: `Fib ${f.f}` })),
      ];
      const piv = levels.pivots.find(([k]) => k === "Pivot");
      if (piv) lines.push({ price: piv[1], color: A, title: "Pivot" });
      return { lines, marks: null };
    }
    if (tool === "volume" && vsum)
      return {
        lines: [
          { price: vsum.vp.poc, color: A, title: "Busiest", solid: true, width: 2 },
          { price: vsum.vaHigh, color: "rgba(16,185,129,0.7)", title: "70% top" },
          { price: vsum.vaLow, color: "rgba(16,185,129,0.7)", title: "70% low" },
        ],
        marks: null,
      };
    if (tool === "risk") {
      const E = Number(entry), S = Number(stop), T = Number(target);
      return {
        lines: [E > 0 && { price: E, color: "rgba(255,255,255,0.8)", title: "Entry", solid: true }, S > 0 && { price: S, color: R, title: "Stop", solid: true }, T > 0 && { price: T, color: G, title: "Target", solid: true }].filter(Boolean),
        marks: null,
      };
    }
    if (tool === "volat" && volat?.atrAbs)
      return { lines: [{ price: volat.last + volat.atrAbs, color: A, title: "+1 ATR" }, { price: volat.last - volat.atrAbs, color: A, title: "−1 ATR" }], marks: null };
    if (tool === "backtest" && bt) {
      const marks = [];
      for (const t of bt.trades.slice(-60)) {
        marks.push({ time: t.from, position: "belowBar", color: G, shape: "arrowUp", text: "B", size: 0.8 });
        marks.push({ time: t.to, position: "aboveBar", color: t.ret >= 0 ? G : R, shape: "arrowDown", text: `${t.ret >= 0 ? "+" : ""}${t.ret.toFixed(1)}%`, size: 0.8 });
      }
      if (bt.open) marks.push({ time: bt.open.from, position: "belowBar", color: A, shape: "arrowUp", text: "open", size: 0.8 });
      return { lines: null, marks };
    }
    if (tool === "patterns" && pat) {
      const short = { bullEngulf: "Engulf", bearEngulf: "Engulf", hammer: "Hammer", star: "Star", soldiers: "3 up", crows: "3 down" };
      const marks = pat.hits
        .filter((h) => PATTERNS[h.k].bias !== 0)
        .slice(-40)
        .map((h) => ({ time: h.time, position: PATTERNS[h.k].bias > 0 ? "belowBar" : "aboveBar", color: PATTERNS[h.k].bias > 0 ? G : R, shape: "circle", text: short[h.k], size: 0.5 }));
      return { lines: null, marks };
    }
    if (tool === "signals" && sigScan && sigPick) {
      const bias = SIGNALS[sigPick].bias;
      const marks = sigScan.hits
        .filter((h) => h.k === sigPick)
        .slice(-60)
        .map((h) => ({ time: h.time, position: bias > 0 ? "belowBar" : "aboveBar", color: bias > 0 ? G : R, shape: bias > 0 ? "arrowUp" : "arrowDown", text: SIGNALS[sigPick].short, size: 0.8 }));
      return { lines: null, marks };
    }
    if (tool === "replay" && replay) {
      const marks = [];
      for (const t of paper.trades) {
        marks.push({ time: t.time, position: t.side === "long" ? "belowBar" : "aboveBar", color: t.side === "long" ? G : R, shape: t.side === "long" ? "arrowUp" : "arrowDown", text: t.side === "long" ? "Long" : "Short", size: 0.8 });
        const exitT = full[t.idx + t.bars]?.time;
        if (exitT) marks.push({ time: exitT, position: "aboveBar", color: t.ret >= 0 ? G : R, shape: "square", text: `${t.ret >= 0 ? "+" : ""}${t.ret.toFixed(1)}%`, size: 0.6 });
      }
      if (paper.pos) marks.push({ time: paper.pos.time, position: paper.pos.side === "long" ? "belowBar" : "aboveBar", color: A, shape: paper.pos.side === "long" ? "arrowUp" : "arrowDown", text: "open", size: 0.8 });
      return { lines: paper.pos ? [{ price: paper.pos.entry, color: A, title: "Entry", solid: true }] : null, marks };
    }
    return { lines: null, marks: null };
  }, [overlayOn, tool, levels, vsum, entry, stop, target, volat, bt, pat, sigScan, sigPick, replay, paper, full]);
  const drawsOnChart = ["levels", "volume", "risk", "volat", "backtest", "patterns", "signals", "replay"].includes(tool);

  // Notes, per coin, in this browser only
  const noteKey = addr ? `pr_lab_notes_v1:${keyOf(coin)}` : "";
  const [note, setNote] = useState("");
  useEffect(() => {
    try {
      setNote(noteKey ? localStorage.getItem(noteKey) || "" : "");
    } catch {
      setNote("");
    }
  }, [noteKey]);
  const saveNote = (v) => {
    setNote(v);
    try {
      if (noteKey) v ? localStorage.setItem(noteKey, v.slice(0, 5000)) : localStorage.removeItem(noteKey);
    } catch {}
  };

  const pick = (c) => {
    setCoin(c);
    setQ("");
    setOpen(false);
  };

  const input = "w-full bg-black/40 border border-emerald-900/70 rounded-lg px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-emerald-400";
  const row = "flex justify-between gap-2 py-1 border-b border-emerald-900/40 last:border-0";

  return (
    <section className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-3 shadow-xl">
      {/* Header + search */}
      <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
        <div className="shrink-0">
          <h2 className="inline-flex items-center gap-1.5 font-black text-sm text-emerald-400">
            <FlaskConical className="w-4 h-4" /> Chart Lab
          </h2>
          <p className="text-[10px] text-emerald-200/50">Search any coin and analyse its real chart with your own tools.</p>
        </div>
        <div ref={boxRef} className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-200/50" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            ref={searchRef}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => e.key === "Enter" && results[0] && pick(results[0])}
            placeholder="Search any coin: name, ticker or address (press / to jump here)"
            className="w-full bg-black/40 border border-emerald-900/70 rounded-xl pl-8 pr-8 py-2 text-xs text-white outline-none focus:border-emerald-400"
            aria-label="Search a coin to analyse"
          />
          {busy ? (
            <Loader2 className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-300 animate-spin" />
          ) : q ? (
            <button type="button" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-200/60" aria-label="Clear search">
              <X className="w-4 h-4" />
            </button>
          ) : null}
          {open && q.trim().length >= 1 && (
            <div className="absolute z-30 left-0 right-0 mt-1 bg-[#06100b] border border-emerald-800/70 rounded-xl shadow-2xl max-h-80 overflow-y-auto">
              {results.length === 0 ? (
                <p className="px-3 py-3 text-[11px] text-emerald-200/60">{busy ? "Searching every chain…" : "No coin found. Try the ticker or paste its address."}</p>
              ) : (
                results.map((c) => {
                  const ch = coinChain(c);
                  return (
                    <button key={keyOf(c)} type="button" onClick={() => pick(c)} className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-emerald-500/10">
                      <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-6 h-6 rounded-md text-[9px]" />
                      <span className="min-w-0 flex-1">
                        <span className="font-black text-white text-xs">{(c.baseToken.symbol || "").toUpperCase()}</span>
                        <span className="text-emerald-200/50 text-[10px] ml-1.5 truncate">{c.baseToken.name}</span>
                      </span>
                      {c.suspect && <span className="text-[9px] font-black text-red-300 border border-red-500/50 rounded px-1">RISKY</span>}
                      <span className="text-[9px] text-emerald-200/50">{ch ? chainLabel(ch) : "Exchange"}</span>
                      <span className="font-mono text-[11px] text-emerald-100">{fp(Number(c.priceUsd))}</span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Quick picks */}
      {quick.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {quick.map((c) => (
            <button
              key={keyOf(c)}
              type="button"
              onClick={() => pick(c)}
              className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-black ${keyOf(c) === keyOf(coin) ? "border-emerald-400 bg-emerald-500/15 text-white" : "border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}
            >
              <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-4 h-4 rounded text-[7px]" />
              {(c.baseToken.symbol || "").toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {coin && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
          {/* Chart */}
          <div className="xl:col-span-2 min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-7 h-7 rounded-lg text-[10px]" />
              <span className="font-black text-white text-sm">{sym}</span>
              <span className="text-[10px] text-emerald-200/50 truncate max-w-[10rem]">{coin.baseToken?.name}</span>
              <span className="font-mono text-sm text-white">{fp(last || Number(coin.priceUsd))}</span>
              <span className="text-[9px] text-emerald-200/40 uppercase">{chain ? chainLabel(chain) : "Exchange coin"}</span>
              <div className="ml-auto flex items-center gap-1">
                {TIMEFRAMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTf(t.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${tf === t.id ? "bg-emerald-500 text-black" : "text-emerald-200/60 hover:text-white"}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {stats && clean.length >= 5 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {[
                  ["Change (shown)", pct(stats.range), tone(stats.range)],
                  ["High", fp(stats.hi), "text-white"],
                  ["Low", fp(stats.lo), "text-white"],
                  ["From high / low", `${pct(stats.fromHi, 1)} / ${pct(stats.fromLo, 1)}`, "text-emerald-100"],
                  ["Typical candle", stats.atrPct != null ? `±${stats.atrPct.toFixed(2)}%` : "—", "text-amber-200"],
                  ["Green candles", `${Math.round(stats.upBars)}%`, stats.upBars >= 50 ? "text-emerald-300" : "text-red-300"],
                ].map(([l, v, c]) => (
                  <div key={l} className="bg-black/30 border border-emerald-900/50 rounded-lg px-2 py-1 min-w-0">
                    <p className="text-[9px] uppercase tracking-wide font-bold text-emerald-200/45 truncate">{l}</p>
                    <p className={`font-mono font-black text-[11.5px] truncate ${c}`}>{v}</p>
                  </div>
                ))}
              </div>
            )}
            <AnalyzerChart
              title={`$${sym}`}
              candles={replay ? clean : candles}
              loading={loading}
              intervalSec={TF_SECONDS[effectiveTf] || 60}
              storageKey={`lab:${keyOf(coin)}`}
              overlayLines={overlay.lines}
              overlayMarkers={overlay.marks}
              emptyText={otherChain && !gtNet ? "Charts for this chain are not available yet." : "Loading real candles…"}
            />
            <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-200/50">
              <span>
                {replay ? `Replay: candle ${replay.idx + 1} of ${full.length} (${tTime(full[replay.idx].time)}), later candles hidden · ` : ""}
                {clean.length ? `${clean.length} real ${effectiveTf} candles` : "Waiting for real candles"}
                {effectiveTf !== tf ? ` (no ${tf} history for this coin, showing ${effectiveTf})` : ""} · Draw, indicators and fullscreen are in the chart&apos;s toolbar
              </span>
              {onChart && (
                <button type="button" onClick={() => onChart(coin)} className="shrink-0 inline-flex items-center gap-1 font-black text-emerald-300 hover:text-white">
                  Open coin page <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Tools */}
          <div className="min-w-0 bg-black/25 border border-emerald-900/60 rounded-xl p-2.5 space-y-2.5">
            <div className="grid grid-cols-4 sm:grid-cols-5 xl:grid-cols-4 gap-1">
              {TOOLS.map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTool(k)}
                  className={`flex flex-col items-center gap-0.5 py-1.5 rounded-lg text-[9px] font-black ${tool === k ? "bg-emerald-500/20 text-white border border-emerald-500/50" : "text-emerald-200/60 border border-transparent hover:text-white"}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-start gap-2 rounded-lg bg-emerald-500/5 border border-emerald-900/50 px-2 py-1.5">
              <Info className="w-3.5 h-3.5 text-emerald-300/70 shrink-0 mt-px" />
              <p className="flex-1 text-[10.5px] leading-snug text-emerald-100/70">{TOOL_HELP[tool]}</p>
              {drawsOnChart && (
                <button
                  type="button"
                  onClick={() => setOverlayOn((v) => !v)}
                  className={`shrink-0 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-black border ${overlayOn ? "border-emerald-500/60 text-emerald-200 bg-emerald-500/10" : "border-emerald-900/70 text-emerald-200/50"}`}
                  title="Draw this tool on the chart"
                >
                  {overlayOn ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />} On chart
                </button>
              )}
            </div>

            {tool === "signals" && <SignalsTool scan={sigScan} pick={sigPick} setPick={setSigPick} />}
            {tool === "volat" && <VolatilityTool v={volat} />}

            {tool === "read" &&
              (!read?.enough ? (
                <p className="text-[11px] text-emerald-200/60">Needs at least 30 real candles ({clean.length} so far). Try a shorter timeframe.</p>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-black text-emerald-200/50">Read of {read.bars} candles</span>
                    <span className={`text-sm font-black ${read.score > 0 ? "text-emerald-300" : read.score < 0 ? "text-red-300" : "text-amber-200"}`}>{read.verdict}</span>
                  </div>
                  <div className="text-[11px]">
                    {read.factors.map((f) => (
                      <div key={f.label} className={row}>
                        <span className="text-emerald-200/60">{f.label}</span>
                        <span className={`font-mono ${f.s > 0 ? "text-emerald-300" : f.s < 0 ? "text-red-300" : "text-emerald-100"}`}>{f.value}</span>
                      </div>
                    ))}
                  </div>
                  {stats && (
                    <div className="text-[11px]">
                      <p className="text-[10px] uppercase font-black text-emerald-200/50 mb-0.5">Numbers</p>
                      {[
                        ["Last candle", pct(stats.r1)],
                        ["Last 5 candles", pct(stats.r5)],
                        ["Last 20 candles", pct(stats.r20)],
                        ["Whole chart", pct(stats.range)],
                      ].map(([k, v]) => (
                        <div key={k} className={row}>
                          <span className="text-emerald-200/60">{k}</span>
                          <span className={`font-mono ${tone(parseFloat(v))}`}>{v}</span>
                        </div>
                      ))}
                      <div className={row}><span className="text-emerald-200/60">High / low</span><span className="font-mono text-emerald-100">{fp(stats.hi)} / {fp(stats.lo)}</span></div>
                      <div className={row}><span className="text-emerald-200/60">From high / low</span><span className="font-mono text-emerald-100">{pct(stats.fromHi, 1)} / {pct(stats.fromLo, 1)}</span></div>
                      <div className={row}><span className="text-emerald-200/60">Volatility per candle</span><span className="font-mono text-emerald-100">{stats.vol.toFixed(2)}%</span></div>
                      {stats.atrPct != null && <div className={row}><span className="text-emerald-200/60">ATR (14)</span><span className="font-mono text-emerald-100">{stats.atrPct.toFixed(2)}% of price</span></div>}
                      <div className={row}><span className="text-emerald-200/60">Green candles</span><span className="font-mono text-emerald-100">{stats.upBars.toFixed(0)}%</span></div>
                    </div>
                  )}
                  <p className="text-[9px] text-emerald-200/40">Computed only from the real candles on the chart. Not financial advice.</p>
                </div>
              ))}

            {tool === "levels" &&
              (!levels ? (
                <p className="text-[11px] text-emerald-200/60">Needs at least 10 real candles.</p>
              ) : (
                <div className="space-y-2 text-[11px]">
                  <div>
                    <p className="text-[10px] uppercase font-black text-emerald-200/50 mb-0.5">Swing levels (where price turned)</p>
                    {[...levels.resistance].reverse().map((l) => (
                      <div key={"r" + l.price} className={row}>
                        <span className="text-red-300">Resistance{l.touches > 1 ? ` ×${l.touches}` : ""}</span>
                        <span className="font-mono text-emerald-100">{fp(l.price)} <span className="text-emerald-200/50">{pct((l.price / last - 1) * 100, 1)}</span></span>
                      </div>
                    ))}
                    <div className={row}><span className="text-white font-black">Now</span><span className="font-mono text-white">{fp(last)}</span></div>
                    {levels.support.map((l) => (
                      <div key={"s" + l.price} className={row}>
                        <span className="text-emerald-300">Support{l.touches > 1 ? ` ×${l.touches}` : ""}</span>
                        <span className="font-mono text-emerald-100">{fp(l.price)} <span className="text-emerald-200/50">{pct((l.price / last - 1) * 100, 1)}</span></span>
                      </div>
                    ))}
                    {!levels.support.length && !levels.resistance.length && <p className="text-emerald-200/50">No clear swing levels on this chart yet.</p>}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-black text-emerald-200/50 mb-0.5">Fibonacci (chart high → low)</p>
                    {levels.fib.map((f) => (
                      <div key={f.f} className={row}>
                        <span className="text-emerald-200/60">{(f.f * 100).toFixed(1)}%</span>
                        <span className={`font-mono ${Math.abs(f.price / last - 1) < 0.01 ? "text-amber-200 font-black" : "text-emerald-100"}`}>{fp(f.price)}</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-black text-emerald-200/50 mb-0.5">Pivot points (previous candle)</p>
                    {levels.pivots.map(([k, v]) => (
                      <div key={k} className={row}>
                        <span className={k.startsWith("R") ? "text-red-300" : k.startsWith("S") ? "text-emerald-300" : "text-white"}>{k}</span>
                        <span className="font-mono text-emerald-100">{fp(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

            {tool === "backtest" && (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-2 gap-1">
                  {Object.entries(STRATS).map(([k, s]) => (
                    <button key={k} type="button" onClick={() => setStrat(k)} className={`px-2 py-1 rounded-lg border text-[10px] font-black ${strat === k ? "border-emerald-400 bg-emerald-500/15 text-white" : "border-emerald-900/70 text-emerald-200/60"}`}>
                      {s.label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-emerald-200/60">{STRATS[strat].about} Long only, on the {clean.length} real candles shown.</p>
                <label className="flex items-center justify-between gap-2 text-emerald-200/60">
                  Fee per trade side (%)
                  <input value={feePct} onChange={(e) => setFeePct(e.target.value.replace(/[^0-9.]/g, ""))} className={`${input} w-20 text-right`} inputMode="decimal" />
                </label>
                {!bt ? (
                  <p className="text-emerald-200/60">Needs at least 30 real candles.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        ["Strategy", pct(bt.total), tone(bt.total)],
                        ["Buy & hold", pct(bt.hold), tone(bt.hold)],
                        ["Trades", String(bt.trades.length + (bt.open ? 1 : 0)), "text-white"],
                        ["Win rate", bt.winRate == null ? "—" : `${bt.winRate.toFixed(0)}%`, "text-white"],
                        ["Max drawdown", bt.maxDd ? `-${bt.maxDd.toFixed(1)}%` : "0%", "text-red-300"],
                        ["Best / worst", bt.best == null ? "—" : `${pct(bt.best, 1)} / ${pct(bt.worst, 1)}`, "text-emerald-100"],
                      ].map(([k, v, c]) => (
                        <div key={k} className="bg-black/30 border border-emerald-900/50 rounded-lg px-2 py-1">
                          <p className="text-[9px] uppercase text-emerald-200/50 font-bold">{k}</p>
                          <p className={`font-mono font-black ${c}`}>{v}</p>
                        </div>
                      ))}
                    </div>
                    <div>
                      <EquityLines a={bt.curve} b={bt.holdCurve} />
                      <p className="text-[9px] text-emerald-200/40"><span className="text-emerald-300">━</span> strategy · <span className="text-slate-400">┅</span> buy &amp; hold</p>
                    </div>
                    {(bt.open || bt.trades.length > 0) && (
                      <div className="max-h-36 overflow-y-auto">
                        {bt.open && (
                          <div className={row}>
                            <span className="text-amber-200">Open since {tTime(bt.open.from)}</span>
                            <span className={`font-mono ${tone(bt.open.ret)}`}>{pct(bt.open.ret, 1)}</span>
                          </div>
                        )}
                        {[...bt.trades].reverse().slice(0, 30).map((t) => (
                          <div key={t.from} className={row}>
                            <span className="text-emerald-200/60">{tTime(t.from)} → {tTime(t.to)}</span>
                            <span className={`font-mono ${tone(t.ret)}`}>{pct(t.ret, 1)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-[9px] text-emerald-200/40">Past results on these candles don&apos;t predict future moves.</p>
                  </>
                )}
              </div>
            )}

            {tool === "replay" && (
              <div className="space-y-2">
                {!replay ? (
                  <>
                    <p className="text-[11px] text-emerald-100/80">
                      Go back in time and trade the chart blind: the later real candles are hidden and revealed one by one. Practise reading the chart without knowing what came next.
                    </p>
                    <label className="block text-[10px] text-emerald-200/60">
                      Start {Math.min(replayBack, Math.max(0, full.length - 20))} candles back
                      <input type="range" min={10} max={Math.max(10, full.length - 20)} value={Math.min(replayBack, Math.max(10, full.length - 20))} onChange={(e) => setReplayBack(Number(e.target.value))} className="w-full accent-emerald-400" />
                    </label>
                    <button type="button" disabled={full.length < 30} onClick={startReplay} className="w-full py-2 rounded-lg bg-emerald-500 text-black text-xs font-black disabled:opacity-40">
                      {full.length < 30 ? `Needs 30 real candles (${full.length} so far)` : "Start replay"}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-1">
                      <button type="button" title="Back one candle" onClick={() => stepReplay(-1)} className="p-1.5 rounded-lg border border-emerald-900/70 text-emerald-200 hover:text-white"><SkipBack className="w-3.5 h-3.5" /></button>
                      <button type="button" title={replay.playing ? "Pause" : "Play"} disabled={replay.idx >= full.length - 1} onClick={() => setReplay((r) => ({ ...r, playing: !r.playing }))} className="p-1.5 rounded-lg bg-emerald-500 text-black disabled:opacity-40">{replay.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}</button>
                      <button type="button" title="Next candle" disabled={replay.idx >= full.length - 1} onClick={() => stepReplay(1)} className="p-1.5 rounded-lg border border-emerald-900/70 text-emerald-200 hover:text-white disabled:opacity-40"><SkipForward className="w-3.5 h-3.5" /></button>
                      {[1, 2, 3].map((sp) => (
                        <button key={sp} type="button" onClick={() => setReplay((r) => ({ ...r, speed: sp }))} className={`px-1.5 py-1 rounded text-[10px] font-black ${replay.speed === sp ? "bg-emerald-500/25 text-white" : "text-emerald-200/60"}`}>{["1x", "2x", "5x"][sp - 1]}</button>
                      ))}
                      <button type="button" onClick={() => { setReplay(null); setPaper({ pos: null, trades: [] }); }} className="ml-auto px-2 py-1 rounded text-[10px] font-black text-red-300 border border-red-500/40">Exit</button>
                    </div>
                    <div className="h-1 rounded-full bg-emerald-950 overflow-hidden"><div className="h-full bg-emerald-400" style={{ width: `${((replay.idx + 1) / full.length) * 100}%` }} /></div>
                    <div className="flex items-center justify-between text-[10px] text-emerald-200/60">
                      <span>{tTime(full[replay.idx].time)}</span>
                      <span>{full.length - 1 - replay.idx} hidden</span>
                    </div>
                    <div className="rounded-lg border border-emerald-900/60 p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] uppercase font-black text-emerald-200/50">
                        Paper trading · ${PAPER_USD} per trade
                        <span className="font-mono normal-case text-white">{fp(replayPrice)}</span>
                      </div>
                      {!paper.pos ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button type="button" onClick={() => paperOpen("long")} className="py-1.5 rounded-lg text-xs font-black text-white" style={{ background: "#16c784" }}>Buy (long)</button>
                          <button type="button" onClick={() => paperOpen("short")} className="py-1.5 rounded-lg text-xs font-black text-white" style={{ background: "#ea3943" }}>Sell (short)</button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-emerald-100">{paper.pos.side === "long" ? "Long" : "Short"} from {fp(paper.pos.entry)}</span>
                          <span className={`font-mono text-xs font-black ${tone(openPnl)}`}>{pct(openPnl)}</span>
                          <button type="button" onClick={paperClose} className="ml-auto px-2 py-1 rounded-lg bg-white/10 text-white text-[11px] font-black">Close</button>
                        </div>
                      )}
                      {paper.trades.length > 0 && (
                        <>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-emerald-200/60">{paper.trades.length} trades · {Math.round((paper.trades.filter((t) => t.pnl > 0).length / paper.trades.length) * 100)}% won</span>
                            <span className={`font-mono font-black ${tone(paperTotal)}`}>{paperTotal >= 0 ? "+" : "-"}{usd(Math.abs(paperTotal))}</span>
                          </div>
                          <div className="max-h-28 overflow-y-auto space-y-0.5">
                            {[...paper.trades].reverse().map((t, i) => (
                              <div key={i} className="flex items-center justify-between text-[10px] font-mono">
                                <span className="text-emerald-200/60">{t.side === "long" ? "L" : "S"} {fp(t.entry)} → {fp(t.exit)} · {t.bars} bars</span>
                                <span className={tone(t.ret)}>{pct(t.ret)}</span>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                    <p className="text-[9px] text-emerald-200/40">Real past candles only; nothing is invented. Practice only, no money moves. 0.25% fee counted in and out. Every other tool reads the replayed chart too.</p>
                  </>
                )}
              </div>
            )}

            {tool === "patterns" &&
              (!pat ? (
                <p className="text-[11px] text-emerald-200/60">Needs at least 20 real candles ({clean.length} so far).</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-[10px] text-emerald-200/60">Classic candle patterns found in these {clean.length} candles, and what this coin really did over the next {AHEAD} candles.</p>
                  <div className="space-y-1">
                    {pat.stats.filter((x) => x.n > 0).map((x) => (
                      <div key={x.k} className="grid grid-cols-[1fr_auto_auto_auto] gap-2 items-center text-[11px]">
                        <span className={PATTERNS[x.k].bias > 0 ? "text-emerald-300" : PATTERNS[x.k].bias < 0 ? "text-red-300" : "text-emerald-100"}>{PATTERNS[x.k].name}</span>
                        <span className="font-mono text-emerald-200/60">×{x.n}</span>
                        <span className={`font-mono ${tone(x.avg)}`} title={`Average move over the next ${AHEAD} candles`}>{x.avg == null ? "—" : pct(x.avg)}</span>
                        <span className="font-mono text-white w-16 text-right" title="How often the expected direction followed">{x.worked != null ? `${Math.round(x.worked)}% hit` : x.bigMove != null ? `±${x.bigMove.toFixed(1)}%` : "—"}</span>
                      </div>
                    ))}
                    {!pat.stats.some((x) => x.n > 0) && <p className="text-[11px] text-emerald-200/60">No classic patterns in these candles.</p>}
                  </div>
                  {pat.hits.length > 0 && (
                    <>
                      <div className="text-[10px] uppercase font-black text-emerald-200/50 pt-1">Latest</div>
                      <div className="space-y-0.5">
                        {pat.hits.slice(-7).reverse().map((h, i) => (
                          <div key={i} className="flex items-center justify-between text-[10px]">
                            <span className="text-emerald-100/80">{tTime(h.time)} · {PATTERNS[h.k].name}</span>
                            <span className={`font-mono ${h.ret == null ? "text-emerald-200/40" : tone(h.ret)}`}>{h.ret == null ? `waiting ${AHEAD - (clean.length - 1 - h.i)} more` : pct(h.ret)}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  <p className="text-[9px] text-emerald-200/40">&quot;Hit&quot; = the move went the way the pattern suggests. Few examples mean little; past moves don&apos;t promise future ones.</p>
                </div>
              ))}

            {tool === "season" &&
              (!season ? (
                <p className="text-[11px] text-emerald-200/60">Needs at least 20 real candles ({clean.length} so far).</p>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-1">
                    {intraday ? (
                      [["hour", "By hour"], ["weekday", "By weekday"]].map(([k, label]) => (
                        <button key={k} type="button" onClick={() => setSeasonBy(k)} className={`px-2 py-0.5 rounded text-[10px] font-black ${seasonMode === k ? "bg-emerald-500 text-black" : "text-emerald-200/60 border border-emerald-900/70"}`}>{label}</button>
                      ))
                    ) : (
                      <span className="text-[10px] font-black text-emerald-200/60">By weekday (daily candles)</span>
                    )}
                    <span className="ml-auto text-[9px] text-emerald-200/40">your local time</span>
                  </div>
                  {(() => {
                    const max = Math.max(0.0001, ...season.map((b) => Math.abs(b.avg || 0)));
                    const filled = season.filter((b) => b.n);
                    const best = filled.reduce((a, b) => (a && a.avg >= b.avg ? a : b), null);
                    const worst = filled.reduce((a, b) => (a && a.avg <= b.avg ? a : b), null);
                    return (
                      <>
                        <div className="flex items-stretch gap-[2px] h-24">
                          {season.map((b) => (
                            <div key={b.k} className="flex-1 flex flex-col" title={b.n ? `${b.label}: avg ${pct(b.avg)} per candle, ${Math.round(b.up)}% green, ${b.n} candles` : `${b.label}: no candles`}>
                              <div className="flex-1 flex items-end">{b.avg > 0 && <div className="w-full rounded-t-sm bg-emerald-400/80" style={{ height: `${(b.avg / max) * 100}%` }} />}</div>
                              <div className="h-px bg-emerald-900" />
                              <div className="flex-1 flex items-start">{b.avg < 0 && <div className="w-full rounded-b-sm bg-red-400/80" style={{ height: `${(-b.avg / max) * 100}%` }} />}</div>
                            </div>
                          ))}
                        </div>
                        <div className="flex gap-[2px] text-[8px] text-emerald-200/40 font-mono">
                          {season.map((b) => <span key={b.k} className="flex-1 text-center">{seasonMode === "hour" ? (b.k % 3 === 0 ? b.label : "") : b.label}</span>)}
                        </div>
                        {best && worst && (
                          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                            <div className="rounded-lg border border-emerald-900/60 p-1.5"><div className="text-[9px] uppercase font-black text-emerald-200/50">Strongest</div><span className="text-white font-black">{seasonMode === "hour" ? `${best.label}:00` : best.label}</span> <span className={tone(best.avg)}>{pct(best.avg, 3)}</span><div className="text-[9px] text-emerald-200/50">{Math.round(best.up)}% green · {best.n} candles</div></div>
                            <div className="rounded-lg border border-emerald-900/60 p-1.5"><div className="text-[9px] uppercase font-black text-emerald-200/50">Weakest</div><span className="text-white font-black">{seasonMode === "hour" ? `${worst.label}:00` : worst.label}</span> <span className={tone(worst.avg)}>{pct(worst.avg, 3)}</span><div className="text-[9px] text-emerald-200/50">{Math.round(worst.up)}% green · {worst.n} candles</div></div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                  <p className="text-[9px] text-emerald-200/40">Average real move per candle in each {seasonMode === "hour" ? "hour" : "weekday"}, from {clean.length} candles. Longer timeframes cover more days; few candles per bar mean little.</p>
                </div>
              ))}

            {tool === "risk" && (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    ["Account ($)", acct, setAcct],
                    ["Risk per trade (%)", riskPct, setRiskPct],
                    ["Entry ($)", entry, setEntry],
                    ["Stop loss ($)", stop, setStop],
                    ["Target ($)", target, setTarget],
                  ].map(([k, v, set]) => (
                    <label key={k} className="text-[10px] text-emerald-200/60 space-y-0.5">
                      <span>{k}</span>
                      <input value={v} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} className={input} inputMode="decimal" />
                    </label>
                  ))}
                  <button type="button" onClick={prefill} className="self-end py-1.5 rounded-lg border border-emerald-700/70 text-[10px] font-black text-emerald-200 hover:text-white">
                    Fill from chart
                  </button>
                </div>
                {!risk ? (
                  <p className="text-emerald-200/60">Enter an account size, risk, entry and a stop loss.</p>
                ) : (
                  <div>
                    <div className={row}><span className="text-emerald-200/60">Direction</span><span className={`font-black ${risk.long ? "text-emerald-300" : "text-red-300"}`}>{risk.long ? "Long (buy)" : "Short (stop above entry)"}</span></div>
                    <div className={row}><span className="text-emerald-200/60">You risk</span><span className="font-mono text-white">{usd(risk.riskUsd)} ({pct(risk.stopPct, 1)} to stop)</span></div>
                    <div className={row}><span className="text-emerald-200/60">Position size</span><span className="font-mono font-black text-white">{usd(risk.size)}</span></div>
                    <div className={row}><span className="text-emerald-200/60">Coins</span><span className="font-mono text-emerald-100">{risk.coinsN.toLocaleString(undefined, { maximumFractionDigits: risk.coinsN < 10 ? 4 : 0 })} {sym}</span></div>
                    {risk.rr != null && <div className={row}><span className="text-emerald-200/60">Reward : risk</span><span className={`font-mono font-black ${risk.rr >= 2 ? "text-emerald-300" : risk.rr >= 1 ? "text-amber-200" : "text-red-300"}`}>{risk.rr.toFixed(2)} : 1</span></div>}
                    {risk.gain != null && <div className={row}><span className="text-emerald-200/60">At target</span><span className={`font-mono ${tone(risk.gain)}`}>{risk.gain >= 0 ? "+" : "-"}{usd(Math.abs(risk.gain))} ({pct(risk.targetPct, 1)})</span></div>}
                    {risk.lev > 1 && <p className="mt-1 text-[10px] text-amber-200">This position is {risk.lev.toFixed(1)}× your account. Widen the stop or lower the risk to trade without borrowing.</p>}
                  </div>
                )}
                <p className="text-[9px] text-emerald-200/40">Fill from chart uses the last real price, the nearest support/resistance at least half an ATR away, or 2×/3× ATR.</p>
              </div>
            )}

            {tool === "mtf" && <MtfTool clean={clean} />}
            {tool === "compare" && <CompareTool clean={clean} sym={sym} />}
            {tool === "volume" && <VolumeTool clean={clean} />}

            {tool === "notes" && (
              <div className="space-y-1">
                <textarea
                  value={note}
                  onChange={(e) => saveNote(e.target.value)}
                  placeholder={`Your notes on ${sym}: plan, levels to watch, why you'd buy or sell…`}
                  rows={9}
                  className="w-full bg-black/40 border border-emerald-900/70 rounded-lg p-2 text-xs text-white outline-none focus:border-emerald-400 resize-y"
                />
                <p className="text-[9px] text-emerald-200/40">Saved automatically in this browser only. Your chart drawings are saved per coin too.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
