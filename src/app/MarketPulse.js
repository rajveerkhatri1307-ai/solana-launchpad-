"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity } from "lucide-react";
import MiniCandleChart from "./MiniCandleChart";
import { binanceJson } from "./binance";
import { technicalRead } from "./analyzerMath";
import { formatExactPrice } from "./chartHelpers";

// Live Pro Market Pulse: Binance's real candles for the big Solana-world pairs and a technical
// rating (buy / sell gauge) computed only from those candles. Our own chart, no outside links.
const PAIRS = [
  { label: "SOL/USDT", sym: "SOLUSDT" },
  { label: "BTC/USDT", sym: "BTCUSDT" },
  { label: "ETH/USDT", sym: "ETHUSDT" },
  { label: "BONK/USDT", sym: "BONKUSDT" },
  { label: "WIF/USDT", sym: "WIFUSDT" },
  { label: "JUP/USDT", sym: "JUPUSDT" },
];
const INTERVALS = [
  { id: "1m", label: "1m" },
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

const toCandles = (rows) =>
  Array.isArray(rows)
    ? rows.map((r) => ({ time: Math.floor(Number(r[0]) / 1000), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[7] || 0) }))
    : [];

const VERDICT_COLOR = { "Strong bullish": "#0ecb81", Bullish: "#34d399", Neutral: "#94a3b8", Bearish: "#f87171", "Strong bearish": "#f6465d" };

function Gauge({ score, max }) {
  // -max (strong sell) .. +max (strong buy) mapped onto a half circle
  const t = max > 0 ? Math.max(-1, Math.min(1, score / max)) : 0;
  const angle = t * 90; // degrees from straight up
  const arc = (a0, a1, color) => {
    const p = (a) => {
      const r = ((a - 90) * Math.PI) / 180;
      return [60 + 46 * Math.cos(r), 58 + 46 * Math.sin(r)];
    };
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return <path d={`M ${x0} ${y0} A 46 46 0 0 1 ${x1} ${y1}`} stroke={color} strokeWidth="7" fill="none" strokeLinecap="round" />;
  };
  return (
    <svg viewBox="0 0 120 66" className="w-full max-w-[220px]">
      {arc(-88, -54, "#f6465d")}
      {arc(-48, -14, "#f87171")}
      {arc(-8, 8, "#94a3b8")}
      {arc(14, 48, "#34d399")}
      {arc(54, 88, "#0ecb81")}
      <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "60px 58px", transition: "transform 0.6s ease" }}>
        <line x1="60" y1="58" x2="60" y2="20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <circle cx="60" cy="58" r="4" fill="currentColor" />
    </svg>
  );
}

export default function MarketPulse() {
  const [pair, setPair] = useState(PAIRS[0]);
  const [iv, setIv] = useState("15m");
  const [day, setDay] = useState([]); // 15m candles of the last day for the chart
  const [ta, setTa] = useState([]); // candles of the chosen interval for the rating
  const [stats, setStats] = useState(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let dead = false;
    setDay([]);
    setStats(null);
    setState("loading");
    const load = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const [k, t] = await Promise.all([
        binanceJson(`/api/v3/klines?symbol=${pair.sym}&interval=15m&limit=96`, 6000).catch(() => null),
        binanceJson(`/api/v3/ticker/24hr?symbol=${pair.sym}`, 6000).catch(() => null),
      ]);
      if (dead) return;
      const c = toCandles(k);
      if (c.length) setDay(c);
      if (t?.lastPrice) setStats({ price: Number(t.lastPrice), chg: Number(t.priceChangePercent), high: Number(t.highPrice), low: Number(t.lowPrice), vol: Number(t.quoteVolume) });
      setState(c.length ? "ok" : "none");
    };
    load();
    const id = setInterval(load, 15000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [pair.sym]);

  useEffect(() => {
    let dead = false;
    setTa([]);
    const load = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const k = await binanceJson(`/api/v3/klines?symbol=${pair.sym}&interval=${iv}&limit=200`, 6000).catch(() => null);
      if (!dead) {
        const c = toCandles(k);
        if (c.length) setTa(c);
      }
    };
    load();
    const id = setInterval(load, 20000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [pair.sym, iv]);

  const read = useMemo(() => (ta.length ? technicalRead(ta) : null), [ta]);
  const counts = useMemo(() => {
    const f = read?.factors || [];
    return { buy: f.filter((x) => x.s > 0).length, neutral: f.filter((x) => x.s === 0).length, sell: f.filter((x) => x.s < 0).length };
  }, [read]);
  const label = read?.enough ? read.verdict.replace("bullish", "buy").replace("bearish", "sell").replace("Bullish", "Buy").replace("Bearish", "Sell") : null;
  const up = stats ? stats.chg >= 0 : true;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-xs text-emerald-400">
          <Activity className="w-4 h-4" /> Live Pro Market Pulse &amp; Technical Signals
          <span className="text-[11px] font-bold text-emerald-200/45">Binance candles · rating from real candles</span>
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {PAIRS.map((p) => (
            <button
              key={p.sym}
              type="button"
              onClick={() => setPair(p)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${pair.sym === p.sym ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 pt-2">
            <span className="font-black text-white text-sm">{pair.label}</span>
            {stats && (
              <>
                <span className="font-mono font-black text-white text-lg">{formatExactPrice(stats.price)}</span>
                <span className={`font-mono font-black text-sm ${up ? "text-emerald-400" : "text-red-400"}`}>{up ? "+" : ""}{stats.chg.toFixed(2)}%</span>
                <span className="font-mono text-[11px] text-emerald-200/55">24h H {formatExactPrice(stats.high)} · L {formatExactPrice(stats.low)} · Vol ${stats.vol >= 1e9 ? (stats.vol / 1e9).toFixed(2) + "B" : (stats.vol / 1e6).toFixed(1) + "M"}</span>
              </>
            )}
          </div>
          <div className="relative">
            <MiniCandleChart candles={day} height={330} mode="line" showEma={false} />
            {state !== "ok" && (
              <div className="absolute inset-0 flex items-center justify-center text-[11px] text-emerald-200/60 pointer-events-none">
                {state === "loading" ? "Loading Binance candles…" : "Binance didn't answer; retrying…"}
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 flex flex-col items-center gap-2">
          <div className="text-[11px] font-black text-emerald-200/70 uppercase tracking-wide">Technical rating · {pair.label}</div>
          <div className="flex flex-wrap justify-center gap-1">
            {INTERVALS.map((x) => (
              <button key={x.id} type="button" onClick={() => setIv(x.id)} className={`px-2 py-0.5 rounded-md text-[11px] font-black ${iv === x.id ? "bg-emerald-500 text-black" : "bg-[#030806] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
                {x.label}
              </button>
            ))}
          </div>
          {read?.enough ? (
            <>
              <div className="text-white">
                <Gauge score={read.score} max={read.max} />
              </div>
              <div className="font-black text-lg -mt-1" style={{ color: VERDICT_COLOR[read.verdict] || "#94a3b8" }}>{label}</div>
              <div className="grid grid-cols-3 gap-2 w-full text-center text-[11px] font-black">
                <div><div className="text-red-400">Sell</div><div className="text-white">{counts.sell}</div></div>
                <div><div className="text-slate-400">Neutral</div><div className="text-white">{counts.neutral}</div></div>
                <div><div className="text-emerald-400">Buy</div><div className="text-white">{counts.buy}</div></div>
              </div>
              <div className="w-full space-y-0.5 text-[10.5px] font-mono">
                {read.factors.slice(0, 5).map((f) => (
                  <div key={f.label} className="flex justify-between gap-2">
                    <span className="text-emerald-200/55 truncate">{f.label}</span>
                    <span className={f.s > 0 ? "text-emerald-400" : f.s < 0 ? "text-red-400" : "text-slate-300"}>{f.value}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center text-[11px] text-emerald-200/60">Loading real candles…</div>
          )}
        </div>
      </div>
    </div>
  );
}
