"use client";

import React, { useEffect, useState } from "react";
import { X, Star, Copy, Check, ExternalLink } from "lucide-react";
import TokenLogo from "./TokenLogo";
import CandlestickCanvas from "./CandlestickCanvas";
import ChartTradeTape from "./ChartTradeTape";
import LiveTradesList from "./LiveTradesList";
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
}) {
  const [tf, setTf] = useState("15m");
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(0);
  const [poolStats, setPoolStats] = useState(null);
  const [copied, setCopied] = useState(false);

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
    setPoolStats({
      vol24: Number(coin.volume?.h24 || 0),
      liq: Number(coin.liquidity?.usd || 0),
      buys24: 0,
      sells24: 0,
    });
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
    const timer = setInterval(loadCandles, 10000);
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
        const pairs = Array.isArray(j?.pairs) ? j.pairs : [];
        const best = pairs
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];

        const p = Number(best?.priceUsd || 0);
        if (p > 0) {
          setLivePrice(p);
          if (best?.marketCap || best?.fdv) setLiveMcap(Number(best.marketCap || best.fdv));
          if (best?.priceChange?.h24 !== undefined) setLiveH24(Number(best.priceChange.h24));
          setPoolStats({
            vol24: Number(best?.volume?.h24 || 0),
            liq: Number(best?.liquidity?.usd || 0),
            buys24: Number(best?.txns?.h24?.buys || 0),
            sells24: Number(best?.txns?.h24?.sells || 0),
          });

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

    tick();
    const id = setInterval(tick, 1200);
    return () => clearInterval(id);
  }, [coin, addr, isSolana]);

  if (!coin) return null;

  const supplyMultiplier = livePrice > 0 && liveMcap > 0 ? liveMcap / livePrice : 0;

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const handleCopy = () => {
    if (!addr) return;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const dexUrl = "https://" + ["dexscreener", "com"].join(".") + `/solana/${addr}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-6xl w-full p-4 sm:p-5 shadow-2xl relative my-auto max-h-[95vh] overflow-y-auto space-y-3.5">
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
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono mt-0.5">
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

        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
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
          <CandlestickCanvas candles={candles} loading={loadingChart} supplyMultiplier={supplyMultiplier} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div>
            <ChartTradeTape stats={poolStats} />
          </div>
          <div className="lg:col-span-2">
            <LiveTradesList mint={addr} pair={pair} symbol={sym} isSolana={isSolana} />
          </div>
        </div>
      </div>
    </div>
  );
}
