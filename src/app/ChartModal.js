"use client";

import React, { useEffect, useState } from "react";
import { X, Copy, Check, ExternalLink } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  const [copied, setCopied] = useState(false);
  const [candles, setCandles] = useState(new Array());
  const [loadingChart, setLoadingChart] = useState(false);

  const mint = coin?.baseToken?.address || "";

  useEffect(() => {
    if (!mint) return;
    setLoadingChart(true);
    setCandles(new Array());
    fetch("/api/candles?mint=" + mint)
      .then((r) => r.json())
      .then((d) => setCandles(Array.isArray(d.candles) ? d.candles : new Array()))
      .catch(() => {})
      .finally(() => setLoadingChart(false));
  }, [mint]);

  if (!coin) return null;

  const name = coin.baseToken?.name || "Solana Token";
  const symbol = coin.baseToken?.symbol || "TOKEN";
  const nowPrice = Number(coin.priceUsd || 0);
  const c24 = Number(coin.priceChange?.h24 || 0);
  const up = c24 >= 0;

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const copyMint = () => {
    navigator.clipboard.writeText(mint);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Fallback trajectory if a brand-new coin doesn't have 60 candles yet
  const fallbackPts = [
    nowPrice / (1 + c24 / 100 || 1),
    nowPrice * 0.98,
    nowPrice * 1.01,
    nowPrice,
  ];
  const highs = candles.length ? candles.map((c) => c.h) : fallbackPts;
  const lows = candles.length ? candles.map((c) => c.l) : fallbackPts;
  const maxP = Math.max(...highs);
  const minP = Math.min(...lows);
  const span = maxP - minP || nowPrice * 0.05 || 1;
  const toY = (val) => Math.round(180 - ((val - minP) / span) * 150);

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={coin.info?.imageUrl || "https://placehold.co" + symbol.slice(0, 4)}
              alt={symbol}
              className="w-9 h-9 rounded-lg object-cover border border-emerald-500/40 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm text-white truncate">
                  {name} <span className="text-emerald-400">(${symbol})</span>
                </h3>
                <span className={`text-[11px] font-black px-1.5 py-0.5 rounded ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                  {up ? "+" + c24.toFixed(1) + "%" : c24.toFixed(1) + "%"}
                </span>
              </div>
              <button type="button" onClick={copyMint} className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-300 mt-0.5">
                <span>CA: {mint.slice(0, 6)}...{mint.slice(-6)}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">${nowPrice ? nowPrice.toFixed(6) : "—"}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
            <div className="flex justify-between text-[10px] text-emerald-200/60 mb-2">
              <span>{candles.length ? "Live 5M Candlesticks (Last 5 Hours)" : loadingChart ? "Loading live candles..." : "24H Price Trajectory"}</span>
              <span className="text-emerald-400 font-bold">High: ${maxP.toFixed(6)} • Low: ${minP.toFixed(6)}</span>
            </div>

            <svg viewBox="0 0 600 200" className="w-full h-48 overflow-visible">
              {candles.length > 0 ? (
                candles.map((c, idx) => {
                  const x = Math.round((idx / candles.length) * 580 + 10);
                  const isGreen = c.c >= c.o;
                  const col = isGreen ? "#10b981" : "#f87171";
                  const top = toY(Math.max(c.o, c.c));
                  const bot = toY(Math.min(c.o, c.c));
                  const h = Math.max(bot - top, 2);
                  return (
                    <g key={c.t}>
                      <line x1={x + 3} y1={toY(c.h)} x2={x + 3} y2={toY(c.l)} stroke={col} strokeWidth="1.2" />
                      <rect x={x} y={top} width="6" height={h} fill={col} rx="1" />
                    </g>
                  );
                })
              ) : (
                <polyline
                  fill="none"
                  stroke={up ? "#10b981" : "#f87171"}
                  strokeWidth="3"
                  points={fallbackPts.map((v, i) => `${Math.round((i / 3) * 560 + 20)},${toY(v)}`).join(" ")}
                />
              )}
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a href={"https" + "://solscan.io/token/" + mint} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-300 font-bold py-2.5 rounded-xl">
              Solscan Explorer <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a href={"https" + "://app.meteora.ag"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black py-2.5 rounded-xl">
              Trade / Pool on Meteora <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
