"use client";

import React from "react";
import { LineChart, Star } from "lucide-react";

export default function CoinGrid({ list, loading, formatMoney, onChart, watchlist = new Array(), onToggleWatch }) {
  const watchSet = new Set(watchlist);

  if (loading) {
    return (
      <div className="bg-[#08130e] border border-emerald-900/50 rounded-xl p-8 text-center text-xs text-emerald-300 font-bold">
        Loading cards...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {list.map((coin) => {
        const addr = coin.baseToken.address;
        const h1 = coin.priceChange?.h1 || 0;
        const h24Known = coin.priceChange?.h24 != null && Number.isFinite(Number(coin.priceChange.h24));
        const h24 = h24Known ? Number(coin.priceChange.h24) : 0;
        const sym = coin.baseToken?.symbol || "COIN";
        const starred = watchSet.has(addr);

        return (
          <div
            key={addr}
            onClick={() => onChart && onChart(coin)}
            className="bg-[#08130e] hover:bg-emerald-950/35 border border-emerald-900/60 hover:border-emerald-500/50 rounded-xl p-3 cursor-pointer transition space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {coin.info?.imageUrl ? (
                  <img
                    src={coin.info.imageUrl}
                    alt={sym}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                    className="w-9 h-9 rounded-lg object-cover border border-emerald-500/30 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center font-black text-emerald-400 text-xs shrink-0">
                    {sym.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-black text-xs text-white truncate">{coin.baseToken.name}</p>
                  <span className="text-[11px] font-bold text-emerald-400">${sym}</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className={`text-[11px] font-black px-2 py-0.5 rounded ${h24 >= 0 ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                  {!h24Known ? "—" : `${h24 >= 0 ? "+" : ""}${h24.toLocaleString("en-US", { maximumFractionDigits: Math.abs(h24) >= 100 ? 0 : 1 })}%`}
                </span>
                {onToggleWatch && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onToggleWatch(addr); }}
                    className="p-1 text-gray-500 hover:text-yellow-400"
                  >
                    <Star className={`w-4 h-4 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#040a07] border border-emerald-900/50 rounded-lg p-2 text-[11px]">
              <div>
                <span className="text-[9px] text-emerald-200/50 block">Price</span>
                <b className="text-white">{coin.priceUsd ? "$" + (Number(coin.priceUsd) >= 1 ? Number(coin.priceUsd).toFixed(2) : Number(coin.priceUsd).toFixed(6)) : "—"}</b>
              </div>
              <div>
                <span className="text-[9px] text-emerald-200/50 block">MCap</span>
                <b className="text-white">{formatMoney(coin.marketCap || coin.fdv)}</b>
              </div>
              <div>
                <span className="text-[9px] text-emerald-200/50 block">1H %</span>
                <b className={h1 >= 0 ? "text-emerald-400" : "text-red-400"}>{h1 >= 0 ? "+" + h1.toFixed(1) + "%" : h1.toFixed(1) + "%"}</b>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onChart && onChart(coin); }}
              className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black font-black text-[11px] py-1.5 rounded-lg border border-emerald-500/30 transition"
            >
              <LineChart className="w-3.5 h-3.5" /> Open Pro Chart
            </button>
          </div>
        );
      })}
    </div>
  );
}
