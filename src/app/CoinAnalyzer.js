"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Star, Copy, Check, ExternalLink, ShieldCheck, ShieldAlert, Activity, Users, Layers,
  BarChart3, Target, Gauge, Droplets, Clock, TrendingUp, TrendingDown, Minus, Share2, RefreshCw,
} from "lucide-react";
import TokenLogo from "./TokenLogo";
import AnalyzerChart from "./AnalyzerChart";
import ChartAlertsCard from "./ChartAlertsCard";
import LiveTradesList from "./LiveTradesList";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "./useLiveCandleStream";
import { useChartHistory, TIMEFRAMES, BINANCE_SYMBOLS } from "./useChartHistory";
import { formatExactPrice } from "./chartHelpers";
import { cleanCandles, technicalRead, keyLevels, volumeProfile } from "./analyzerMath";
import { fakeReason } from "./coinQuality";

// Full-screen Coin Analyzer: opens when any coin is clicked. Every figure is real:
// candles from Binance / GeckoTerminal / pump.fun / on-chain swaps, pool stats from
// DexScreener, safety and holders read from Solana. Missing data shows "—".

const money = (v) => {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  const n = Number(v);
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(n < 10 ? 2 : 0);
};
const pct = (v, d = 2) => (v == null || !Number.isFinite(Number(v)) ? "—" : (Number(v) >= 0 ? "+" : "") + Number(v).toFixed(d) + "%");
const pctColor = (v) => (v == null ? "text-gray-400" : Number(v) >= 0 ? "text-emerald-400" : "text-red-400");
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const toMs = (t) => {
  const n = Number(t || 0);
  if (!n) return null;
  return n < 1e12 ? n * 1000 : n;
};
const ageText = (ms) => {
  if (!ms) return "—";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 60) return `${Math.floor(s / 86400)}d`;
  if (s < 86400 * 730) return `${Math.floor(s / (86400 * 30))}mo`;
  return `${(s / (86400 * 365)).toFixed(1)}y`;
};
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

function Card({ icon: Icon, title, right, children, className = "" }) {
  return (
    <section className={`bg-[#06100b] border border-emerald-900/60 rounded-2xl p-3.5 ${className}`}>
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-200/80">
          {Icon && <Icon className="w-3.5 h-3.5 text-emerald-400" />}
          {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, sub, cls = "text-white" }) {
  return (
    <div className="bg-[#06100b] border border-emerald-900/50 rounded-xl px-3 py-2 min-w-0">
      <div className="text-[9px] uppercase tracking-wider text-emerald-200/45 font-bold">{label}</div>
      <div className={`text-sm font-black font-mono truncate ${cls}`}>{value}</div>
      {sub && <div className="text-[10px] font-mono text-emerald-200/40 truncate">{sub}</div>}
    </div>
  );
}

export default function CoinAnalyzer({ coin, onClose, watchlist = [], onToggleWatch, alerts = [], onAddAlert, onDeleteAlert }) {
  const [tf, setTf] = useState("5m");
  const [effectiveTf, setEffectiveTf] = useState("5m");
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(null);
  const [resolvedPool, setResolvedPool] = useState("");
  const [poolStats, setPoolStats] = useState(null);
  const [copied, setCopied] = useState("");
  const [intel, setIntel] = useState(null);
  const [intelLoading, setIntelLoading] = useState(false);

  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "TOKEN").toUpperCase();
  const name = coin?.baseToken?.name || sym;
  const initialPair = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  const activePool = resolvedPool || initialPair;
  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  const isWatched = watchlist.includes(addr);
  const initMcap = Number(coin?.marketCap || coin?.fdv || 0);
  const useBinanceSource = !isSolana || (initMcap >= 50000000 && BINANCE_SYMBOLS.has(sym));

  useEffect(() => {
    if (!coin) return;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(num(coin.priceChange?.h24));
    setResolvedPool(initialPair);
    setCandles([]);
    setTf("5m");
    setEffectiveTf("5m");
    setIntel(null);
    setPoolStats(null);
  }, [coin, initialPair]);

  // Full-screen page: lock the page behind it and close on Escape
  useEffect(() => {
    if (!coin) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [coin, onClose]);

  useEffect(() => {
    setCandles([]);
    setLoadingChart(true);
    setEffectiveTf(tf);
  }, [tf]);

  useChartHistory({ coin, addr, sym, tf, activePool, isSolana, useBinanceSource, setResolvedPool, setCandles, setLoadingChart, setEffectiveTf });

  const onTick = useCallback(
    (tick) => {
      if (!tick || !tick.price) return;
      setLivePrice(tick.price);
      if (tick.poolAddress && !resolvedPool) setResolvedPool(tick.poolAddress);
      if (tick.mcap > 0) setLiveMcap(tick.mcap);
      if (tick.h24 !== undefined && tick.h24 !== null) setLiveH24(Number(tick.h24));
      if (tick.stats) setPoolStats(tick.stats);
      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, effectiveTf, tick.volDelta || 0));
    },
    [effectiveTf, resolvedPool]
  );
  useLiveCandleStream({ addr: coin ? addr : "", symbol: sym, pair: useBinanceSource ? `${sym}USDT` : activePool, isSolana: !useBinanceSource && isSolana, onTick });

  // On-chain safety, holders and every pool (refreshed each minute)
  useEffect(() => {
    if (!coin || !isSolana) return;
    let dead = false;
    const load = async () => {
      setIntelLoading(true);
      try {
        const r = await fetch(`/api/analyzer?mint=${addr}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (!dead && d) setIntel(d);
      } catch {}
      if (!dead) setIntelLoading(false);
    };
    load();
    const id = setInterval(load, 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [coin, addr, isSolana]);

  const clean = useMemo(() => cleanCandles(candles), [candles]);
  const read = useMemo(() => technicalRead(clean), [clean]);
  const levels = useMemo(() => keyLevels(clean), [clean]);
  const profile = useMemo(() => volumeProfile(clean), [clean]);

  if (!coin) return null;

  const pools = intel?.pools || [];
  const main = pools.find((p) => p.pair === activePool) || pools[0] || null;
  const pc = { ...(coin.priceChange || {}), ...(main?.priceChange || {}) };
  const changes = [
    { k: "5M", v: num(pc.m5) },
    { k: "1H", v: num(pc.h1) },
    { k: "6H", v: num(pc.h6) },
    { k: "24H", v: liveH24 != null ? liveH24 : num(pc.h24) },
  ];
  const liq = num(main?.liquidityUsd) ?? num(poolStats?.liq) ?? num(coin.liquidity?.usd);
  const vol24 = num(main?.volume?.h24) ?? num(poolStats?.vol24) ?? num(coin.volume?.h24);
  const fdv = num(main?.fdv) ?? num(coin.fdv);
  const mcap = liveMcap > 0 ? liveMcap : num(main?.marketCap) ?? num(coin.marketCap);
  const totalLiq = pools.reduce((s, p) => s + (p.liquidityUsd || 0), 0);
  const totalVol = pools.reduce((s, p) => s + (num(p.volume?.h24) || 0), 0);
  const created = pools.length ? Math.min(...pools.map((p) => toMs(p.createdAt) || Infinity)) : toMs(coin.pairCreatedAt || coin.createdAt);
  const createdMs = Number.isFinite(created) ? created : null;
  const supplyMultiplier = livePrice > 0 && liveMcap > 0 ? liveMcap / livePrice : 0;
  const tfLabel = (id) => (TIMEFRAMES.find((t) => t.id === id) || {}).label || id;

  const tx = main?.txns || coin.txns || {};
  const windows = ["m5", "h1", "h6", "h24"].map((w) => {
    const b = num(tx[w]?.buys), s = num(tx[w]?.sells);
    return { w: w.toUpperCase(), buys: b, sells: s, vol: num(main?.volume?.[w] ?? coin.volume?.[w]) };
  });

  const qualityInput = { ...coin, priceUsd: livePrice || coin.priceUsd, liquidity: { usd: liq }, marketCap: mcap, volume: { h24: vol24 }, priceChange: { h24: changes[3].v }, createdAt: createdMs };
  const warn = isSolana ? fakeReason(qualityInput) : null;

  const safety = intel?.safety;
  const known = safety ? safety.checks.filter((c) => c.ok !== null) : [];
  const passed = known.filter((c) => c.ok).length;
  const safetyText = safety ? `${passed}/${known.length} passed` : "—";
  const safetyCls = !safety ? "text-white" : passed === known.length ? "text-emerald-400" : passed >= known.length - 1 ? "text-amber-300" : "text-red-400";
  const walletSet = new Set(safety?.walletOwners || []);
  const poolPairs = new Set(pools.map((p) => p.pair));

  const copy = (text, key) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(""), 1600);
  };
  const share = () => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/?coin=${addr}` : "";
    const text = `$${sym} on pump.royal: ${formatExactPrice(livePrice)} (${pct(changes[3].v)} 24h)`;
    if (navigator.share) navigator.share({ title: name, text, url }).catch(() => {});
    else copy(`${text} ${url}`, "share");
  };

  const verdictCls = !read.enough ? "text-gray-300" : read.score >= 1 ? "text-emerald-400" : read.score <= -1 ? "text-red-400" : "text-amber-300";
  const VerdictIcon = !read.enough ? Minus : read.score >= 1 ? TrendingUp : read.score <= -1 ? TrendingDown : Minus;

  return (
    <div className="fixed inset-0 z-50 bg-[#020604] overflow-y-auto" role="dialog" aria-label={`${name} analyzer`}>
      {/* Header */}
      <header className="lg:sticky top-0 z-20 bg-[#020604]/95 backdrop-blur border-b border-emerald-900/60">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-900/70 text-emerald-200 hover:text-white text-xs font-bold">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-10 h-10 rounded-xl text-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-white truncate max-w-[220px]">{name}</h1>
                <span className="text-xs font-mono text-emerald-300/80">${sym}</span>
                <button type="button" onClick={() => onToggleWatch?.(addr)} title="Watchlist" className="p-1 rounded-lg bg-[#06100b] border border-emerald-900/70">
                  <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-yellow-400 text-yellow-400" : "text-gray-400"}`} />
                </button>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-200/50">
                {main?.dex && <span className="uppercase">{main.dex}</span>}
                {useBinanceSource && <span className="text-amber-300">Binance feed</span>}
                <span>Age {ageText(createdMs)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-baseline gap-2 font-mono">
            <span className="text-xl sm:text-2xl font-black text-white">{livePrice > 0 ? formatExactPrice(livePrice) : "—"}</span>
            <span className={`text-sm font-black ${pctColor(changes[3].v)}`}>{pct(changes[3].v)}</span>
          </div>
          <div className="flex gap-1.5">
            {changes.map((c) => (
              <div key={c.k} className="px-2 py-1 rounded-lg bg-[#06100b] border border-emerald-900/50 text-center">
                <div className="text-[9px] text-emerald-200/45 font-bold">{c.k}</div>
                <div className={`text-[11px] font-black font-mono ${pctColor(c.v)}`}>{pct(c.v)}</div>
              </div>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            {isSolana && (
              <button type="button" onClick={() => copy(addr, "ca")} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold font-mono">
                {copied === "ca" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === "ca" ? "Copied" : short(addr)}
              </button>
            )}
            <button type="button" onClick={share} title="Share" className="p-2 rounded-lg bg-[#06100b] border border-emerald-900/70 text-emerald-200 hover:text-white">
              {copied === "share" ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            </button>
            {isSolana && (
              <a href={`https://solscan.io/token/${addr}`} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-900/70 text-[11px] font-bold text-emerald-200 hover:text-white">
                Solscan
              </a>
            )}
            {main?.url && (
              <a href={main.url} target="_blank" rel="noopener noreferrer" className="hidden sm:inline px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-900/70 text-[11px] font-bold text-emerald-200 hover:text-white">
                DexScreener
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-3 sm:px-5 py-4 space-y-4">
        {warn && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/40 text-red-200 text-xs">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span><b>Caution:</b> {warn}. The market cap shown may not be sellable at this price.</span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          <Stat label="Market cap" value={money(mcap)} />
          <Stat label="FDV" value={money(fdv)} />
          <Stat label="Liquidity" value={money(liq)} sub={pools.length > 1 ? `${money(totalLiq)} all pools` : null} />
          <Stat label="Volume 24h" value={money(vol24)} sub={pools.length > 1 ? `${money(totalVol)} all pools` : null} />
          <Stat label="Txns 24h" value={windows[3].buys != null ? (windows[3].buys + windows[3].sells).toLocaleString() : "—"} sub={windows[3].buys != null ? `${windows[3].buys.toLocaleString()} buys` : null} />
          <Stat label="Liq / MCap" value={liq && mcap ? ((liq / mcap) * 100).toFixed(2) + "%" : "—"} />
          <Stat label="Top-10 holders" value={safety?.top10Pct != null ? safety.top10Pct.toFixed(1) + "%" : "—"} cls={safety?.top10Pct > 30 ? "text-amber-300" : "text-white"} />
          <Stat label="Safety checks" value={safetyText} sub={safety && known.length < safety.checks.length ? `${safety.checks.length - known.length} not checkable` : null} cls={safetyCls} />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4">
          {/* Left: chart + trades */}
          <div className="space-y-4 min-w-0">
            <section className="bg-[#06100b] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {TIMEFRAMES.map((t) => (
                    <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#030806] text-emerald-200/75 hover:text-white"}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-mono text-emerald-400/80 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Live · real trades only
                </span>
              </div>
              {effectiveTf !== tf && candles.length > 0 && (
                <div className="text-[10px] font-mono text-amber-300/80">
                  Not enough {tfLabel(tf)} history yet. Showing real {tfLabel(effectiveTf)} candles.
                </div>
              )}
              <AnalyzerChart candles={candles} loading={loadingChart} supplyMultiplier={supplyMultiplier} intervalSec={TF_SECONDS[effectiveTf] || 60} />
            </section>

            {/* Technical read under the chart */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card icon={Gauge} title={`Technical read · ${tfLabel(effectiveTf)}`} right={<span className="text-[9px] text-emerald-200/40 font-mono">not financial advice</span>}>
                {!read.enough ? (
                  <p className="text-xs text-emerald-200/60">Needs at least 30 real candles; this timeframe has {read.bars}. Try a shorter timeframe.</p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className={`flex items-center gap-2 text-lg font-black ${verdictCls}`}>
                        <VerdictIcon className="w-5 h-5" /> {read.verdict}
                      </div>
                      <div className="text-right text-[10px] font-mono text-emerald-200/50">
                        <div>Score {read.score > 0 ? "+" : ""}{read.score}</div>
                        <div>{read.bars} candles</div>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#030806] overflow-hidden flex">
                      <div className="bg-red-500/80" style={{ width: `${(read.factors.filter((f) => f.s < 0).length / read.factors.length) * 100}%` }} />
                      <div className="bg-gray-500/50" style={{ width: `${(read.factors.filter((f) => f.s === 0).length / read.factors.length) * 100}%` }} />
                      <div className="bg-emerald-500/80" style={{ width: `${(read.factors.filter((f) => f.s > 0).length / read.factors.length) * 100}%` }} />
                    </div>
                    <ul className="space-y-1">
                      {read.factors.map((f) => (
                        <li key={f.label} className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-emerald-200/60">{f.label}</span>
                          <span className={f.s > 0 ? "text-emerald-400" : f.s < 0 ? "text-red-400" : "text-gray-300"}>{f.value}</span>
                        </li>
                      ))}
                      {read.atrPct != null && (
                        <li className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-emerald-200/60">Volatility (ATR 14)</span>
                          <span className="text-gray-300">{read.atrPct.toFixed(2)}% per candle</span>
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </Card>

              <Card icon={Target} title="Key levels" right={<span className="text-[9px] text-emerald-200/40 font-mono">from real swing points</span>}>
                {clean.length < 10 ? (
                  <p className="text-xs text-emerald-200/60">Not enough candles yet.</p>
                ) : (
                  <div className="space-y-1.5 text-[11px] font-mono">
                    {[...levels.resistance].reverse().map((l, i) => (
                      <div key={"r" + i} className="flex justify-between">
                        <span className="text-red-400">Resistance {l.touches > 1 ? `(${l.touches} touches)` : ""}</span>
                        <span className="text-white">{formatExactPrice(l.price)} <span className="text-red-300/60">{pct(((l.price - livePrice) / livePrice) * 100, 1)}</span></span>
                      </div>
                    ))}
                    {!levels.resistance.length && <div className="text-emerald-200/40">No resistance above: price is at its high for this range</div>}
                    <div className="flex justify-between py-1 border-y border-emerald-900/50">
                      <span className="text-emerald-200">Price now</span>
                      <b className="text-white">{formatExactPrice(livePrice)}</b>
                    </div>
                    {levels.support.map((l, i) => (
                      <div key={"s" + i} className="flex justify-between">
                        <span className="text-emerald-400">Support {l.touches > 1 ? `(${l.touches} touches)` : ""}</span>
                        <span className="text-white">{formatExactPrice(l.price)} <span className="text-emerald-300/60">{pct(((l.price - livePrice) / livePrice) * 100, 1)}</span></span>
                      </div>
                    ))}
                    {!levels.support.length && <div className="text-emerald-200/40">No support below: price is at its low for this range</div>}
                    {read.enough && (
                      <div className="flex justify-between pt-1 text-emerald-200/50">
                        <span>Range on chart</span>
                        <span>{formatExactPrice(read.rangeLow)} – {formatExactPrice(read.rangeHigh)}</span>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            </div>

            <LiveTradesList mint={addr} pair={activePool} symbol={sym} isSolana={isSolana} />
          </div>

          {/* Right: real-data panels */}
          <div className="space-y-4">
            <Card icon={Activity} title="Buy / sell pressure" right={<span className="text-[9px] text-emerald-200/40 font-mono">DexScreener · main pool</span>}>
              {windows.every((w) => w.buys == null) ? (
                <p className="text-xs text-emerald-200/60">No transaction counts for this coin yet.</p>
              ) : (
                <div className="space-y-2">
                  {windows.map((w) => {
                    const t = (w.buys || 0) + (w.sells || 0);
                    const bp = t ? (w.buys / t) * 100 : 50;
                    return (
                      <div key={w.w}>
                        <div className="flex justify-between text-[10px] font-mono mb-0.5">
                          <span className="text-emerald-200/60 font-bold w-8">{w.w}</span>
                          <span className="text-emerald-400">{w.buys ?? "—"} buys</span>
                          <span className="text-red-400">{w.sells ?? "—"} sells</span>
                          <span className="text-emerald-200/60 w-16 text-right">{money(w.vol)}</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden bg-red-500/70">
                          <div className="h-full bg-emerald-500" style={{ width: `${t ? bp : 0}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card icon={safety && passed === known.length ? ShieldCheck : ShieldAlert} title="On-chain safety" right={intelLoading && !intel ? <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" /> : safety ? <span className={`text-xs font-black ${safetyCls}`}>{safetyText}</span> : null}>
              {!isSolana ? (
                <p className="text-xs text-emerald-200/60">Exchange-listed coin: on-chain checks apply to Solana tokens only.</p>
              ) : !safety ? (
                <p className="text-xs text-emerald-200/60">{intelLoading || !intel ? "Reading the token from Solana…" : intel?.safetyError || "Could not read this token on-chain right now."}</p>
              ) : (
                <ul className="space-y-1.5">
                  {safety.checks.map((c) => (
                    <li key={c.label} className="flex items-start gap-2 text-[11px]">
                      <span className={`mt-0.5 w-4 h-4 shrink-0 rounded-full flex items-center justify-center text-[10px] font-black ${c.ok === true ? "bg-emerald-500/20 text-emerald-400" : c.ok === false ? "bg-red-500/20 text-red-400" : "bg-gray-500/20 text-gray-400"}`}>
                        {c.ok === true ? "✓" : c.ok === false ? "!" : "?"}
                      </span>
                      <div>
                        <div className="text-white font-bold">{c.label}</div>
                        <div className="text-emerald-200/50">{c.detail}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {isSolana && (
              <Card icon={Users} title="Top holders" right={safety?.supply ? <span className="text-[9px] text-emerald-200/40 font-mono">supply {Number(safety.supply).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span> : null}>
                {!safety?.holders?.length ? (
                  <p className="text-xs text-emerald-200/60">{intelLoading || !intel ? "Loading holders…" : "Holder list unavailable right now."}</p>
                ) : (
                  <div className="space-y-1">
                    {safety.holders.slice(0, 12).map((h, i) => {
                      const isPool = poolPairs.has(h.owner) || !walletSet.has(h.owner);
                      return (
                        <div key={h.account} className="text-[10px] font-mono">
                          <div className="flex justify-between">
                            <a href={`https://solscan.io/account/${h.owner || h.account}`} target="_blank" rel="noopener noreferrer" className="text-emerald-200/80 hover:text-white">
                              {i + 1}. {short(h.owner || h.account)}
                              {isPool && <span className="ml-1 px-1 rounded bg-sky-500/20 text-sky-300">pool/program</span>}
                            </a>
                            <span className="text-white">{h.pct.toFixed(2)}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-[#030806] overflow-hidden">
                            <div className={isPool ? "h-full bg-sky-500/70" : h.pct > 5 ? "h-full bg-red-500/80" : "h-full bg-emerald-500/80"} style={{ width: `${Math.min(100, h.pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}

            <Card icon={BarChart3} title="Volume profile" right={profile ? <span className="text-[9px] text-emerald-200/40 font-mono">POC {formatExactPrice(profile.poc)}</span> : null}>
              {!profile ? (
                <p className="text-xs text-emerald-200/60">Needs real volume on the chart's candles.</p>
              ) : (
                <div className="space-y-[3px]">
                  {profile.rows.map((r, i) => {
                    const max = Math.max(...profile.rows.map((x) => x.vol));
                    const inRow = livePrice >= r.from && livePrice <= r.to;
                    return (
                      <div key={i} className="flex items-center gap-2 text-[9px] font-mono">
                        <span className={`w-[86px] text-right truncate ${inRow ? "text-white font-black" : "text-emerald-200/45"}`}>{formatExactPrice((r.from + r.to) / 2)}</span>
                        <div className="flex-1 h-2.5 flex">
                          <div className="h-full bg-emerald-500/70" style={{ width: `${(r.buy / max) * 100}%` }} />
                          <div className="h-full bg-red-500/60" style={{ width: `${((r.vol - r.buy) / max) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  <div className="text-[9px] text-emerald-200/40 pt-1">Volume traded at each price on this chart. Green: up candles, red: down candles.</div>
                </div>
              )}
            </Card>

            {isSolana && (
              <Card icon={Layers} title={`Pools (${pools.length || "—"})`}>
                {!pools.length ? (
                  <p className="text-xs text-emerald-200/60">{intelLoading || !intel ? "Loading pools…" : "No DEX pools listed yet (may still be on the pump.fun bonding curve)."}</p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {pools.map((p) => (
                      <button
                        key={p.pair}
                        type="button"
                        onClick={() => setResolvedPool(p.pair)}
                        className={`w-full text-left px-2 py-1.5 rounded-lg border text-[10px] font-mono transition ${p.pair === activePool ? "border-emerald-500/60 bg-emerald-500/10" : "border-emerald-900/50 bg-[#030806] hover:border-emerald-700"}`}
                      >
                        <div className="flex justify-between">
                          <span className="text-white font-bold uppercase">{p.dex} {p.label && <span className="text-emerald-300/60 normal-case">{p.label}</span>} <span className="text-emerald-200/50">/{p.quote}</span></span>
                          <span className="text-white">{money(p.liquidityUsd)}</span>
                        </div>
                        <div className="flex justify-between text-emerald-200/50">
                          <span>{short(p.pair)} · {ageText(toMs(p.createdAt))}</span>
                          <span>vol {money(num(p.volume?.h24))} · <span className={pctColor(num(p.priceChange?.h24))}>{pct(num(p.priceChange?.h24), 1)}</span></span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            )}

            <Card icon={Droplets} title="Market health">
              <ul className="space-y-1.5 text-[11px] font-mono">
                <li className="flex justify-between"><span className="text-emerald-200/60">Liquidity / market cap</span><span className="text-white">{liq && mcap ? ((liq / mcap) * 100).toFixed(2) + "%" : "—"}</span></li>
                <li className="flex justify-between"><span className="text-emerald-200/60">24h volume / liquidity</span><span className="text-white">{liq && vol24 != null ? (vol24 / liq).toFixed(2) + "×" : "—"}</span></li>
                <li className="flex justify-between"><span className="text-emerald-200/60">24h volume / market cap</span><span className="text-white">{mcap && vol24 != null ? ((vol24 / mcap) * 100).toFixed(1) + "%" : "—"}</span></li>
                <li className="flex justify-between"><span className="text-emerald-200/60">Pools</span><span className="text-white">{isSolana ? pools.length || "—" : "—"}</span></li>
                <li className="flex justify-between"><span className="text-emerald-200/60">First pool</span><span className="text-white flex items-center gap-1"><Clock className="w-3 h-3" />{createdMs ? new Date(createdMs).toLocaleDateString() : "—"}</span></li>
                <li className="flex justify-between"><span className="text-emerald-200/60">Listing check</span><span className={warn ? "text-red-400" : "text-emerald-400"}>{warn ? "Flagged" : isSolana ? "Passed" : "—"}</span></li>
              </ul>
            </Card>

            <ChartAlertsCard addr={addr} sym={sym} livePrice={livePrice} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />

            {main?.info?.socials?.length || main?.info?.websites?.length ? (
              <Card icon={ExternalLink} title="Links">
                <div className="flex flex-wrap gap-1.5">
                  {[...(main.info.websites || []).map((w) => ({ label: w.label || "Website", url: w.url })), ...(main.info.socials || []).map((s) => ({ label: s.type, url: s.url }))]
                    .filter((l) => /^https?:\/\//.test(l.url || ""))
                    .map((l) => (
                      <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="px-2 py-1 rounded-lg bg-[#030806] border border-emerald-900/60 text-[10px] font-bold text-emerald-200 hover:text-white capitalize">
                        {l.label}
                      </a>
                    ))}
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
