"use client";

import React, { useEffect, useState } from "react";
import { X, Star, Copy, Check, ExternalLink, Bell, Trash2, ArrowUpDown } from "lucide-react";
import TokenLogo from "./TokenLogo";
import CandlestickCanvas from "./CandlestickCanvas";
import { formatExactPrice } from "./chartHelpers";

const TIMEFRAMES = [
  { id: "1m", label: "1m" },
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

export default function ChartModal({
  coin,
  onClose,
  watchlist = [],
  onToggleWatch,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [tf, setTf] = useState("15m");
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(0);
  const [copied, setCopied] = useState(false);
  const [alertTarget, setAlertTarget] = useState("");
  const [swapSide, setSwapSide] = useState("buy");
  const [swapAmount, setSwapAmount] = useState("0.5");

  const addr = coin?.baseToken?.address || "";
  const sym = coin?.baseToken?.symbol || "TOKEN";
  const name = coin?.baseToken?.name || sym;
  const pair = coin?.pairAddress || "";
  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  const isWatched = watchlist.includes(addr);

  useEffect(() => {
    if (!coin) return;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(Number(coin.priceChange?.h24 || 0));
  }, [coin]);

  useEffect(() => {
    if (!coin) return;
    let cancelled = false;
    setLoadingChart(true);

    const loadCandles = async () => {
      try {
        const params = new URLSearchParams({ mint: addr, pair, symbol: sym, tf });
        const res = await fetch(`/api/chart-candles?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          setCandles(Array.isArray(json?.candles) ? json.candles : []);
        }
      } catch {} finally {
        if (!cancelled) setLoadingChart(false);
      }
    };

    loadCandles();
    const timer = setInterval(loadCandles, 12000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [coin, addr, pair, sym, tf]);

  useEffect(() => {
    if (!coin || !isSolana) return;
    const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${addr}`;

    const tick = async () => {
      try {
        const r = await fetch(dexApi, { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        const best = (j?.pairs || [])
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];

        const p = Number(best?.priceUsd || 0);
        if (p > 0) {
          setLivePrice(p);
          if (best?.marketCap || best?.fdv) setLiveMcap(Number(best.marketCap || best.fdv));
          if (best?.priceChange?.h24 !== undefined) setLiveH24(Number(best.priceChange.h24));

          setCandles((prev) => {
            if (!Array.isArray(prev) || prev.length === 0) return prev;
            const copy = [...prev];
            const last = { ...copy[copy.length - 1] };
            last.close = p;
            if (p > last.high) last.high = p;
            if (p < last.low) last.low = p;
            copy[copy.length - 1] = last;
            return copy;
          });
        }
      } catch {}
    };

    const id = setInterval(tick, 1200);
    return () => clearInterval(id);
  }, [coin, addr, isSolana]);

  if (!coin) return null;

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const coinAlerts = alerts.filter((a) => a.addr === addr);

  const handleCopy = () => {
    if (!addr) return;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCreateAlert = (e) => {
    e.preventDefault();
    const target = Number(alertTarget);
    if (!target || target <= 0 || !onAddAlert) return;
    onAddAlert({
      id: `${addr}_${Date.now()}`,
      addr,
      symbol: sym,
      target,
      direction: target >= livePrice ? "above" : "below",
      triggered: false,
    });
    setAlertTarget("");
  };

  const dexUrl = "https://" + ["dexscreener", "com"].join(".") + `/solana/${addr}`;
  const swapUrl = isSolana
    ? swapSide === "buy"
      ? "https://" + ["jup", "ag"].join(".") + `/swap/SOL-${addr}`
      : "https://" + ["jup", "ag"].join(".") + `/swap/${addr}-SOL`
    : "https://" + ["www", "binance", "com"].join(".") + `/en/trade/${sym}_USDT`;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-5xl w-full p-4 sm:p-5 shadow-2xl relative my-auto max-h-[94vh] overflow-y-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
          <div className="flex items-center gap-3">
            <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-11 h-11 rounded-xl text-sm" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">{name}</h2>
                <span className="text-xs font-mono text-emerald-300/80">${sym}</span>
                <button
                  type="button"
                  onClick={() => onToggleWatch && onToggleWatch(addr)}
                  className="p-1 rounded-lg bg-[#040a07] border border-emerald-900/70"
                >
                  <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-yellow-400 text-yellow-400" : "text-gray-400"}`} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono mt-0.5">
                <span className="text-emerald-400 font-black text-sm">{formatExactPrice(livePrice)}</span>
                <span className={`font-bold ${liveH24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {liveH24 >= 0 ? "+" : ""}
                  {liveH24.toFixed(2)}% (24h)
                </span>
                <span className="text-emerald-200/60">MCap: {formatMoney(liveMcap)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSolana && (
              <>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copied CA" : `${addr.slice(0, 4)}..${addr.slice(-4)}`}</span>
                </button>
                <a
                  href={dexUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold"
                >
                  <span>DexScreener</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center gap-1">
              {TIMEFRAMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTf(item.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                    tf === item.id ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/75 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <CandlestickCanvas candles={candles} loading={loadingChart} />
          </div>

          <div className="space-y-3">
            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white flex items-center gap-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Instant Swap</span>
                </span>
                <div className="flex bg-[#08130e] rounded-lg p-0.5 text-[10px] font-black">
                  <button
                    type="button"
                    onClick={() => setSwapSide("buy")}
                    className={`px-2.5 py-1 rounded ${swapSide === "buy" ? "bg-emerald-500 text-black" : "text-gray-400"}`}
                  >
                    Buy
                  </button>
                  <button
                    type="button"
onClick={() => setSwapSide("sell")}
className={px-2.5 py-1 rounded ${swapSide === "sell" ? "bg-red-500 text-white" : "text-gray-400"}}
>
Sell
Amount ({swapSide === "buy" ? "SOL" : sym})
<input
type="number"
step="any"
value={swapAmount}
onChange={(e) => setSwapAmount(e.target.value)}
className="w-full mt-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none"
/>
<a
href={swapUrl}
target="_blank"
rel="noreferrer"
className={w-full py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition ${ swapSide === "buy" ? "bg-emerald-500 hover:bg-emerald-400 text-black" : "bg-red-500 hover:bg-red-400 text-white" }}
>
{swapSide === "buy" ? Buy ${sym} via Jupiter : Sell ${sym} via Jupiter}
Price Alerts
<input
type="number"
step="any"
value={alertTarget}
onChange={(e) => setAlertTarget(e.target.value)}
placeholder={Target USD (${formatExactPrice(livePrice)})}
className="flex-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-[11px] text-white font-mono outline-none"
/>
Set
{coinAlerts.length > 0 && ( 
{coinAlerts.map((a) => (
<span className={a.triggered ? "text-emerald-400 font-bold" : "text-white/80"}>
{a.direction === "above" ? "≥" : "≤"} {formatExactPrice(a.target)}

<button type="button" onClick={() => onDeleteAlert && onDeleteAlert(a.id)} className="text-red-400">

))}

)}

);
}
