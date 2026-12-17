"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Star, Copy, Check, ExternalLink, ShieldCheck, ShieldAlert, Activity, Users, Layers,
  BarChart3, Target, Gauge, Droplets, Clock, TrendingUp, TrendingDown, Minus, Share2, RefreshCw, ChevronDown,
} from "lucide-react";
import TokenLogo from "./TokenLogo";
import AnalyzerChart from "./AnalyzerChart";
import BinanceTVChart from "./BinanceTVChart";
import ChartAlertsCard from "./ChartAlertsCard";
import LiveTradesList from "./LiveTradesList";
import { useLiveCandleStream, applyLiveTickToCandles, TF_SECONDS } from "./useLiveCandleStream";
import { useChartHistory, TIMEFRAMES, BINANCE_SOLANA_MINTS } from "./useChartHistory";
import { formatExactPrice } from "./chartHelpers";
import { cleanCandles, technicalRead, keyLevels, volumeProfile } from "./analyzerMath";
import { fakeReason } from "./coinQuality";
import { setChartFocus } from "./gtPriority";
import { coinChain, gtNetworkOf, chainLabel, explorerUrl } from "./chains";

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
  const [tf, setTf] = useState("1d");
  const [effectiveTf, setEffectiveTf] = useState("1d");
  const [tfOpen, setTfOpen] = useState(false);
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(null);
  const [resolvedPool, setResolvedPool] = useState("");
  const pickedPool = useRef(false); // the visitor chose a pool from the list
  const [chartSource, setChartSource] = useState("");
  const [chartView, setChartView] = useState("pro"); // big coins: our chart of Binance's real candles first; TradingView optional
  const [poolStats, setPoolStats] = useState(null);
  const [copied, setCopied] = useState("");
  const [intel, setIntel] = useState(null);
  const [intelLoading, setIntelLoading] = useState(false);

  const addr = coin?.baseToken?.address || "";
  const sym = (coin?.baseToken?.symbol || "TOKEN").toUpperCase();
  const name = coin?.baseToken?.name || sym;
  const initialPair = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  const activePool = resolvedPool || initialPair;
  // Solana, another chain's DEX coin (Ethereum, BSC, Base…), or an exchange-listed coin ("")
  const chain = coinChain(coin);
  const isSolana = chain === "solana";
  const otherChain = Boolean(chain) && !isSolana;
  const gtNet = gtNetworkOf(chain);
  const isWatched = watchlist.includes(addr);
  const useBinanceSource = !chain || Boolean(BINANCE_SOLANA_MINTS[addr]);

  useEffect(() => {
    if (!coin) return;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(num(coin.priceChange?.h24));
    setResolvedPool(initialPair);
    pickedPool.current = false;
    setChartSource("");
    setCandles([]);
    setTf("1d");
    setEffectiveTf("1d");
    setTfOpen(false);
    setIntel(null);
    setPoolStats(null);
  }, [coin, initialPair]);

  // Full-screen page: lock the page behind it, give its chart this browser's GeckoTerminal
  // allowance, and close on Escape
  useEffect(() => {
    if (!coin) return;
    setChartFocus(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => {
      setChartFocus(false);
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [coin, onClose]);

  useEffect(() => {
    setCandles([]);
    setLoadingChart(true);
    setEffectiveTf(tf);
  }, [tf]);

  useChartHistory({ coin, addr, sym, tf, activePool, isSolana, network: gtNet, useBinanceSource, setResolvedPool, setCandles, setLoadingChart, setEffectiveTf, setSource: setChartSource });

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
  // Live updates follow where the candles really came from (Binance can be blocked in some countries)
  const binanceLive = useBinanceSource && chartSource === "binance";
  // Other chains: no live tick feed; the real candles refresh every 20s
  useLiveCandleStream({ addr: coin && !otherChain ? addr : "", symbol: sym, pair: binanceLive ? `${BINANCE_SOLANA_MINTS[addr] || sym}USDT` : activePool, isSolana: !binanceLive && isSolana, onTick });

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

  // Chart the coin's deepest pool (where its price is really set), unless the visitor picked one
  useEffect(() => {
    if (pickedPool.current || binanceLive) return;
    const list = (intel?.pools || []).filter((p) => p.pair && p.liquidityUsd > 0);
    const deepest = list[0];
    if (!deepest || deepest.pair === activePool) return;
    const current = list.find((p) => p.pair === activePool);
    if (!current || deepest.liquidityUsd > current.liquidityUsd * 1.5) setResolvedPool(deepest.pair);
  }, [intel, activePool, binanceLive]);

  // A different pool's candles never mix with the previous pool's
  const shownPool = useRef("");
  useEffect(() => {
    if (binanceLive) return;
    if (shownPool.current && shownPool.current !== activePool) setCandles([]);
    shownPool.current = activePool;
  }, [activePool, binanceLive]);

  const clean = useMemo(() => cleanCandles(candles), [candles]);
  const read = useMemo(() => technicalRead(clean), [clean]);
  const levels = useMemo(() => keyLevels(clean), [clean]);
  const profile = useMemo(() => volumeProfile(clean), [clean]);
  const hasLevels = clean.length >= 10 && (levels.resistance.length > 0 || levels.support.length > 0);

  if (!coin) return null;

  // Price: the live feed, else the close of the latest real candle (some pools have no
  // DexScreener price, but their trades still produce candles)
  const price = livePrice > 0 ? livePrice : clean.at(-1)?.close || 0;
  const supply = intel?.safety?.supply > 0 ? intel.safety.supply : null;

  const pools = intel?.pools || [];
  const main = pools.find((p) => p.pair === activePool) || pools[0] || null;
  const pc = { ...(coin.priceChange || {}), ...(main?.priceChange || {}) };
  const changes = [
    { k: "5M", v: num(pc.m5) },
    { k: "1H", v: num(pc.h1) },
    { k: "6H", v: num(pc.h6) },
    { k: "24H", v: liveH24 != null ? liveH24 : num(pc.h24) },
  ];
  // Only real, positive figures count; anything else is "unknown" and its box is hidden
  const pos = (...vals) => {
    for (const v of vals) if (num(v) > 0) return num(v);
    return null;
  };
  const onCurve = main?.dex === "pumpfun" || coin.onCurve === true || coin.dexId === "pumpfun";
  const liq = pos(main?.liquidityUsd, poolStats?.liq, coin.liquidity?.usd);
  const vol24 = pos(main?.volume?.h24, poolStats?.vol24, coin.volume?.h24);
  const fdv = pos(main?.fdv, coin.fdv);
  // Market cap: a source's figure, else real price × the on-chain supply
  const mcap = pos(liveMcap, main?.marketCap, coin.marketCap, price > 0 && supply ? price * supply : null);
  const totalLiq = pos(pools.reduce((s, p) => s + (p.liquidityUsd || 0), 0));
  const totalVol = pos(pools.reduce((s, p) => s + (num(p.volume?.h24) || 0), 0));
  const created = pools.length ? Math.min(...pools.map((p) => toMs(p.createdAt) || Infinity)) : toMs(coin.pairCreatedAt || coin.createdAt);
  const createdMs = Number.isFinite(created) ? created : null;
  const supplyMultiplier = supply || (price > 0 && liveMcap > 0 ? liveMcap / price : 0);
  const tfLabel = (id) => (TIMEFRAMES.find((t) => t.id === id) || {}).label || id;

  const tx = main?.txns || coin.txns || {};
  const allWindows = ["m5", "h1", "h6", "h24"].map((w) => {
    const b = num(tx[w]?.buys), s = num(tx[w]?.sells);
    return { key: w, w: w.toUpperCase(), buys: b, sells: s, vol: pos(main?.volume?.[w], coin.volume?.[w]) };
  });
  const windows = allWindows.filter((w) => (w.buys || 0) + (w.sells || 0) > 0);
  const day = allWindows[3];
  // A % change is shown only when the source has one, and a 0% only when trades happened then
  // (DexScreener reports 0% for windows it has no data for, e.g. bonding-curve coins)
  const tradedIn = (key) => {
    const w = allWindows.find((x) => x.key === key);
    return w && (w.buys || 0) + (w.sells || 0) > 0;
  };
  const shownChanges = changes.filter((c, i) => c.v != null && (c.v !== 0 || tradedIn(["m5", "h1", "h6", "h24"][i])));

  const qualityInput = { ...coin, priceUsd: price || coin.priceUsd, liquidity: { usd: liq }, marketCap: mcap, volume: { h24: vol24 }, priceChange: { h24: changes[3].v }, createdAt: createdMs };
  // The listing check needs a known liquidity figure (or a bonding curve) to say anything
  const warn = isSolana && (liq || onCurve) ? fakeReason(qualityInput) : null;

  const safety = intel?.safety;
  // Show only checks with a real answer; liquidity doesn't apply to bonding-curve coins
  const shownChecks = (safety?.checks || []).filter((c) => c.ok !== null && !((onCurve || !liq) && c.label.startsWith("Liquidity")));
  const known = shownChecks;
  const passed = known.filter((c) => c.ok).length;
  const safetyText = safety && known.length ? `${passed}/${known.length} passed` : null;
  const safetyCls = !safety ? "text-white" : passed === known.length ? "text-emerald-400" : passed >= known.length - 1 ? "text-amber-300" : "text-red-400";
  const walletSet = new Set(safety?.walletOwners || []);
  const poolPairs = new Set(pools.map((p) => p.pair));

  const copy = (text, key) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(""), 1600);
  };
  const share = () => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/?coin=${addr}${otherChain ? `&chain=${chain}` : ""}` : "";
    const text = `$${sym} on pump.royal: ${formatExactPrice(price)} (${pct(changes[3].v)} 24h)`;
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
                {otherChain && <span className="px-1 rounded border border-sky-500/50 text-sky-300">{chainLabel(chain)}</span>}
                {(main?.dex || (otherChain && coin.dexId)) && <span className="uppercase">{main?.dex || coin.dexId}</span>}
                {chartSource === "binance" && <span className="text-amber-300">Binance feed</span>}
                {chartSource === "coingecko" && <span className="text-amber-300">CoinGecko feed</span>}
                <span>Age {ageText(createdMs)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-baseline gap-2 font-mono">
            <span className="text-xl sm:text-2xl font-black text-white">{price > 0 ? formatExactPrice(price) : "—"}</span>
            {changes[3].v != null && <span className={`text-sm font-black ${pctColor(changes[3].v)}`}>{pct(changes[3].v)}</span>}
          </div>
          <div className="flex gap-1.5">
            {shownChanges.map((c) => (
              <div key={c.k} className="px-2 py-1 rounded-lg bg-[#06100b] border border-emerald-900/50 text-center">
                <div className="text-[9px] text-emerald-200/45 font-bold">{c.k}</div>
                <div className={`text-[11px] font-black font-mono ${pctColor(c.v)}`}>{pct(c.v)}</div>
              </div>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            {(isSolana || otherChain) && (
              <button type="button" onClick={() => copy(addr, "ca")} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold font-mono">
                {copied === "ca" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === "ca" ? "Copied" : short(addr)}
              </button>
            )}
            <button type="button" onClick={share} title="Share" className="p-2 rounded-lg bg-[#06100b] border border-emerald-900/70 text-emerald-200 hover:text-white">
              {copied === "share" ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            </button>
            {explorerUrl(chain, "token", addr) && (
              <a href={explorerUrl(chain, "token", addr)} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-900/70 text-[11px] font-bold text-emerald-200 hover:text-white">
                {isSolana ? "Solscan" : "Explorer"}
              </a>
            )}
            {(main?.url || (otherChain && activePool)) && (
              <a href={main?.url || `https://dexscreener.com/${chain}/${activePool}`} target="_blank" rel="noopener noreferrer" className="hidden sm:inline px-2.5 py-1.5 rounded-lg bg-[#06100b] border border-emerald-900/70 text-[11px] font-bold text-emerald-200 hover:text-white">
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

        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2">
          {[
            mcap && { label: "Market cap", value: money(mcap) },
            fdv && Math.abs(fdv - (mcap || 0)) / fdv > 0.005 && { label: "FDV", value: money(fdv) },
            liq ? { label: "Liquidity", value: money(liq), sub: pools.length > 1 && totalLiq ? `${money(totalLiq)} all pools` : null } : onCurve ? { label: "Market", value: "Bonding curve", sub: "pump.fun curve, not yet graduated", cls: "text-lime-300" } : null,
            vol24 && { label: "Volume 24h", value: money(vol24), sub: pools.length > 1 && totalVol && totalVol > vol24 ? `${money(totalVol)} all pools` : null },
            (day.buys || 0) + (day.sells || 0) > 0 && { label: "Txns 24h", value: (day.buys + day.sells).toLocaleString(), sub: `${day.buys.toLocaleString()} buys` },
            liq && mcap && { label: "Liq / MCap", value: ((liq / mcap) * 100).toFixed(2) + "%" },
            safety?.top10Pct != null && { label: "Top-10 holders", value: safety.top10Pct.toFixed(1) + "%", cls: safety.top10Pct > 30 ? "text-amber-300" : "text-white" },
            safetyText && { label: "Safety checks", value: safetyText, cls: safetyCls },
            createdMs && { label: "Age", value: ageText(createdMs) },
          ]
            .filter(Boolean)
            .map((st) => (
              <Stat key={st.label} label={st.label} value={st.value} sub={st.sub} cls={st.cls} />
            ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4">
          {/* Left: chart + trades */}
          <div className="space-y-4 min-w-0">
            <section className="bg-[#06100b] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTfOpen((o) => !o)}
                    aria-expanded={tfOpen}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-black shadow hover:bg-emerald-400"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Timeframe: {tfLabel(tf)}
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${tfOpen ? "rotate-180" : ""}`} />
                  </button>
                  {tfOpen && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setTfOpen(false)} />
                      <div className="absolute left-0 mt-1.5 w-44 z-30 bg-[#06100b] border border-emerald-500/50 rounded-xl shadow-2xl py-1 max-h-80 overflow-y-auto">
                        {[...TIMEFRAMES].reverse().map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setTf(t.id);
                              setTfOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2 text-xs font-mono font-bold transition ${tf === t.id ? "bg-emerald-500/20 text-emerald-300" : "text-emerald-100/80 hover:bg-emerald-950/70 hover:text-white"}`}
                          >
                            <span>{{ "15s": "15 seconds", "30s": "30 seconds", "1m": "1 minute", "5m": "5 minutes", "15m": "15 minutes", "1h": "1 hour", "4h": "4 hours", "1d": "1 day" }[t.id] || t.label}</span>
                            {tf === t.id && <Check className="w-3.5 h-3.5" />}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <span className="text-[10px] font-mono text-emerald-400/80 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Live · real trades only
                </span>
              </div>
              {effectiveTf !== tf && candles.length > 0 && (
                <div className="text-[10px] font-mono text-amber-300/80">
                  {chartSource === "coingecko"
                    ? `CoinGecko gives ${tfLabel(effectiveTf)} candles for this range. Showing its real ${tfLabel(effectiveTf)} candles.`
                    : `Not enough ${tfLabel(tf)} history yet. Showing real ${tfLabel(effectiveTf)} candles.`}
                </div>
              )}
              {chartSource === "binance" && (
                <div className="flex items-center gap-1 text-[11px] font-bold">
                  {[["pro", "Binance candles · pump.royal analyzer"], ["binance", "TradingView chart"]].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setChartView(id)}
                      className={`px-2.5 py-1 rounded-md border transition ${chartView === id ? "bg-amber-400/15 border-amber-400/60 text-amber-200" : "border-emerald-900/50 text-emerald-200/70 hover:text-white"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {chartSource === "binance" && chartView === "binance" ? (
                <BinanceTVChart pair={`${BINANCE_SOLANA_MINTS[addr] || sym}USDT`} tf={tf} />
              ) : (
              <AnalyzerChart candles={candles} loading={loadingChart} supplyMultiplier={supplyMultiplier} intervalSec={TF_SECONDS[effectiveTf] || 60} emptyText={isSolana ? "" : otherChain ? (gtNet ? "No real candles for this pool yet. They load on the next refresh (20s)." : "Charts for this chain are not available yet.") : "Binance could not be reached from this network. Real candles load on the next refresh (20s)."} />
              )}
            </section>

            {/* Technical read under the chart */}
            {(read.enough || hasLevels) && (
            <div className={`grid grid-cols-1 gap-4 ${read.enough && hasLevels ? "md:grid-cols-2" : ""}`}>
              {read.enough && (
              <Card icon={Gauge} title={`Technical read · ${tfLabel(effectiveTf)}`} right={<span className="text-[9px] text-emerald-200/40 font-mono">not financial advice</span>}>
                {(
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
              )}

              {hasLevels && (
              <Card icon={Target} title="Key levels" right={<span className="text-[9px] text-emerald-200/40 font-mono">from real swing points</span>}>
                {(
                  <div className="space-y-1.5 text-[11px] font-mono">
                    {[...levels.resistance].reverse().map((l, i) => (
                      <div key={"r" + i} className="flex justify-between">
                        <span className="text-red-400">Resistance {l.touches > 1 ? `(${l.touches} touches)` : ""}</span>
                        <span className="text-white">{formatExactPrice(l.price)} <span className="text-red-300/60">{pct(((l.price - price) / price) * 100, 1)}</span></span>
                      </div>
                    ))}

                    <div className="flex justify-between py-1 border-y border-emerald-900/50">
                      <span className="text-emerald-200">Price now</span>
                      <b className="text-white">{formatExactPrice(price)}</b>
                    </div>
                    {levels.support.map((l, i) => (
                      <div key={"s" + i} className="flex justify-between">
                        <span className="text-emerald-400">Support {l.touches > 1 ? `(${l.touches} touches)` : ""}</span>
                        <span className="text-white">{formatExactPrice(l.price)} <span className="text-emerald-300/60">{pct(((l.price - price) / price) * 100, 1)}</span></span>
                      </div>
                    ))}

                    {read.enough && (
                      <div className="flex justify-between pt-1 text-emerald-200/50">
                        <span>Range on chart</span>
                        <span>{formatExactPrice(read.rangeLow)} – {formatExactPrice(read.rangeHigh)}</span>
                      </div>
                    )}
                  </div>
                )}
              </Card>
              )}
            </div>
            )}

            <LiveTradesList mint={addr} pair={activePool} symbol={sym} isSolana={isSolana} network={otherChain ? gtNet : ""} chain={chain} />
          </div>

          {/* Right: real-data panels */}
          <div className="space-y-4">
            {windows.length > 0 && (
            <Card icon={Activity} title="Buy / sell pressure" right={<span className="text-[9px] text-emerald-200/40 font-mono">DexScreener · main pool</span>}>
              {(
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
                          <span className="text-emerald-200/60 w-16 text-right">{w.vol ? money(w.vol) : ""}</span>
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
            )}

            {isSolana && (!intel || known.length > 0) && (
            <Card icon={safety && passed === known.length ? ShieldCheck : ShieldAlert} title="On-chain safety" right={!intel ? <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" /> : <span className={`text-xs font-black ${safetyCls}`}>{safetyText}</span>}>
              {!safety ? (
                <p className="text-xs text-emerald-200/60">Reading the token from Solana…</p>
              ) : (
                <ul className="space-y-1.5">
                  {shownChecks.map((c) => (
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
            )}

            {isSolana && (!intel || safety?.holders?.length > 0) && (
              <Card icon={Users} title="Top holders" right={safety?.supply ? <span className="text-[9px] text-emerald-200/40 font-mono">supply {Number(safety.supply).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span> : null}>
                {!safety?.holders?.length ? (
                  <p className="text-xs text-emerald-200/60">Loading holders…</p>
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

            {profile && (
            <Card icon={BarChart3} title="Volume profile" right={<span className="text-[9px] text-emerald-200/40 font-mono">POC {formatExactPrice(profile.poc)}</span>}>
              {(
                <div className="space-y-[3px]">
                  {profile.rows.map((r, i) => {
                    const max = Math.max(...profile.rows.map((x) => x.vol));
                    const inRow = price >= r.from && price <= r.to;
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
            )}

            {isSolana && (!intel || pools.length > 0) && (
              <Card icon={Layers} title={`Pools (${pools.length || "…"})`}>
                {!pools.length ? (
                  <p className="text-xs text-emerald-200/60">Loading pools…</p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {pools.map((p) => (
                      <button
                        key={p.pair}
                        type="button"
                        onClick={() => {
                          pickedPool.current = true;
                          setResolvedPool(p.pair);
                        }}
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

            {(() => {
              const rows = [
                liq && mcap && ["Liquidity / market cap", ((liq / mcap) * 100).toFixed(2) + "%"],
                liq && vol24 && ["24h volume / liquidity", (vol24 / liq).toFixed(2) + "×"],
                mcap && vol24 && ["24h volume / market cap", ((vol24 / mcap) * 100).toFixed(1) + "%"],
                onCurve && ["Market", "pump.fun bonding curve"],
                pools.length > 0 && ["Pools", String(pools.length)],
                createdMs && ["First pool", new Date(createdMs).toLocaleDateString()],
                isSolana && (liq || onCurve) && ["Listing check", warn ? "Flagged" : "Passed", warn ? "text-red-400" : "text-emerald-400"],
              ].filter(Boolean);
              return rows.length ? (
                <Card icon={Droplets} title="Market health">
                  <ul className="space-y-1.5 text-[11px] font-mono">
                    {rows.map(([k, v, cls]) => (
                      <li key={k} className="flex justify-between">
                        <span className="text-emerald-200/60">{k}</span>
                        <span className={cls || "text-white"}>{v}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null;
            })()}

            <ChartAlertsCard addr={addr} sym={sym} price={price} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />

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
