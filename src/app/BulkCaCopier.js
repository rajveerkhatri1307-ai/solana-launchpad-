"use client";

import React from "react";
import { Star, Flame } from "lucide-react";

function MiniSparkline({ coin, isUp }) {
  const now = Number(coin.priceUsd || 1);
  const c24 = Number(coin.priceChange?.h24 || 0);
  const c6 = Number(coin.priceChange?.h6 || c24 * 0.5);
  const c1 = Number(coin.priceChange?.h1 || c24 * 0.15);
  const c5m = Number(coin.priceChange?.m5 || 0);

  const p24 = now / (1 + c24 / 100 || 1);
  const p6 = now / (1 + c6 / 100 || 1);
  const p1 = now / (1 + c1 / 100 || 1);
  const p5 = now / (1 + c5m / 100 || 1);

  const pts = [p24, (p24 + p6) / 2, p6, (p6 + p1) / 2, p1, p5, now];
  const max = Math.max(...pts);
  const min = Math.min(...pts);
  const span = max - min || now * 0.02 || 1;

  const coords = pts
    .map((v, i) => `${Math.round((i / 6) * 76 + 2)},${Math.round(24 - ((v - min) / span) * 20)}`)
    .join(" ");

  return (
    <svg viewBox="0 0 80 28" className="w-20 h-7 overflow-visible shrink-0">
      <polyline
        fill="none"
        stroke={isUp ? "#10b981" : "#f87171"}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export default function CoinTable({ list, formatMoney, onChart, watchlist = new Array(), onToggleWatch, tf = "h24" }) {
  const watchSet = new Set(watchlist);

  const fmtPrice = (p) => {
    const num = Number(p || 0);
    if (!num) return "$0.00";
    if (num >= 1) return "$" + num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return "$" + num.toFixed(6);
  };

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl divide-y divide-emerald-950/80 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 bg-[#050d0a] text-[10px] font-bold uppercase text-emerald-200/50">
        <span>Coin</span>
        <div className="flex items-center gap-6 sm:gap-10">
          <span className="hidden xs:inline sm:inline">Last 24h</span>
          <span className="w-20 text-right">MCap / Chg</span>
        </div>
      </div>

      {list.map((coin) => {
        const addr = coin.baseToken.address;
        const sym = coin.baseToken?.symbol || "COIN";
        const chg = Number(coin.priceChange?.[tf] ?? coin.priceChange?.h24 ?? 0);
        const isUp = chg >= 0;
        const isHot = chg >= 50 || Number(coin.volume?.h24 || 0) >= 500000;
        const starred = watchSet.has(addr);

        return (
          <div
            key={addr}
            onClick={() => onChart && onChart(coin)}
            style={{ contentVisibility: "auto", containIntrinsicSize: "58px" }}
            className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-emerald-950/40 active:bg-emerald-950/60 cursor-pointer transition"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {onToggleWatch && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatch(addr);
                  }}
                  className="p-1 text-gray-500 hover:text-yellow-400 shrink-0"
                >
                  <Star className={`w-3.5 h-3.5 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
                </button>
              )}

              {coin.info?.imageUrl ? (
                <img
                  src={coin.info.imageUrl}
                  alt={sym}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="w-9 h-9 rounded-xl object-cover border border-emerald-500/30 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center font-black text-emerald-400 text-xs shrink-0">
                  {sym.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-black text-xs sm:text-sm text-white truncate">{sym}</span>
                  {isHot && (
                    <span className="inline-flex items-center gap-0.5 bg-red-500/20 border border-red-500/40 text-red-400 font-black text-[9px] px-1.5 py-0.5 rounded shrink-0">
                      <Flame className="w-2.5 h-2.5" /> HOT
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-100/65 mt-0.5">
                  <span className="font-mono text-emerald-300/90">{fmtPrice(coin.priceUsd)}</span>
                  <span className="truncate hidden md:inline">• {coin.baseToken.name}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 sm:gap-7 shrink-0">
              <MiniSparkline coin={coin} isUp={isUp} />

              <div className="w-20 text-right">
                <p className="font-black text-xs sm:text-sm text-white">{formatMoney(coin.marketCap || coin.fdv)}</p>
                <p className={`font-black text-[11px] mt-0.5 ${isUp ? "text-emerald-400" : "text-red-400"}`}>
                  {isUp ? "+" : ""}
                  {chg.toLocaleString("en-US", { maximumFractionDigits: 1 })}%
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
