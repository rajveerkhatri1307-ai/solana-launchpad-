"use client";

// Pro Hub "Chart Lab": search any coin (any chain, or exchange coins like BTC) and analyse it
// yourself on its real chart. Every figure here is computed only from the real candles shown
// (GeckoTerminal, Binance, pump.fun trades: the same loader as the coin page); nothing is
// estimated or invented. Tools: auto read, levels (swing S/R, Fibonacci, pivots), strategy
// backtest, position/risk calculator and private notes saved in this browser.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, FlaskConical, Gauge, Layers, History, Calculator, NotebookPen, ExternalLink, Loader2, X } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import TokenLogo from "./TokenLogo";
import { useChartHistory, TIMEFRAMES, BINANCE_SOLANA_MINTS } from "./useChartHistory";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "./useLiveCandleStream";
import { cleanCandles, ema, rsi, bollinger, atr, keyLevels, technicalRead } from "./analyzerMath";
import { formatExactPrice } from "./chartHelpers";
import { coinChain, gtNetworkOf, chainLabel } from "./chains";

const fp = (v) => (Number.isFinite(v) && v > 0 ? formatExactPrice(v) : "—");
const pct = (v, d = 2) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}%` : "—");
const usd = (v) => (!Number.isFinite(v) ? "—" : `$${Math.abs(v) >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : v.toFixed(2)}`);
const tone = (v) => (v > 0 ? "text-emerald-300" : v < 0 ? "text-red-300" : "text-emerald-100");
const STABLE = /^(USD|EUR|DAI|FDUSD|TUSD|PYUSD|BUSD|USDE)/i;
const keyOf = (c) => `${coinChain(c) || "cex"}:${c?.baseToken?.address || ""}`;

const TOOLS = [
  ["read", "Auto read", Gauge],
  ["levels", "Levels", Layers],
  ["backtest", "Backtest", History],
  ["risk", "Risk calc", Calculator],
  ["notes", "Notes", NotebookPen],
];

// ---------- search ----------
function useCoinSearch(q, coins) {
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
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const local = coins.filter((c) => {
      const b = c.baseToken || {};
      return (b.symbol || "").toLowerCase().startsWith(s) || (b.name || "").toLowerCase().includes(s) || (b.address || "").toLowerCase() === s;
    });
    const seen = new Set();
    const all = [];
    for (const c of [...local, ...(remote.q === q.trim() ? remote.list : [])]) {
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
  }, [q, coins, remote]);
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
  const [resolvedPool, setResolvedPool] = useState("");
  const [source, setSource] = useState("");
  const [tool, setTool] = useState("read");
  const boxRef = useRef(null);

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
  useLiveCandleStream({ addr: coin && !otherChain ? addr : "", symbol: sym, pair: binanceLive ? `${BINANCE_SOLANA_MINTS[addr] || sym}USDT` : activePool, isSolana: !binanceLive && isSolana, onTick });

  const clean = useMemo(() => cleanCandles(candles), [candles]);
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
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => e.key === "Enter" && results[0] && pick(results[0])}
            placeholder="Search a coin by name, ticker or address (Bitcoin, SOL, BONK, PEPE…)"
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
            <AnalyzerChart
              title={`$${sym}`}
              candles={candles}
              loading={loading}
              intervalSec={TF_SECONDS[effectiveTf] || 60}
              storageKey={`lab:${keyOf(coin)}`}
              emptyText={otherChain && !gtNet ? "Charts for this chain are not available yet." : "Loading real candles…"}
            />
            <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-200/50">
              <span>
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
            <div className="grid grid-cols-5 gap-1">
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
