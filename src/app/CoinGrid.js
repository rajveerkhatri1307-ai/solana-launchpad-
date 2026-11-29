"use client";

import React from "react";
import { LineChart, ExternalLink } from "lucide-react";

export default function CoinGrid({ list, loading, formatMoney, onChart, onWallet }) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="h-36 rounded-xl bg-[#08130e] border border-emerald-900/40 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {list.map((coin) => {
        const chg = coin.priceChange?.h24 || 0;
        const up = chg >= 0;
        return (
          <div key={coin.baseToken.address} className="bg-[#08130e] hover:border-emerald-500/60 border border-emerald-900/60 rounded-xl p-3 flex flex-col justify-between gap-2.5 transition">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img src={coin.info?.imageUrl || "https://placehold.co"} alt={coin.baseToken.symbol} className="w-9 h-9 rounded-lg object-cover border border-emerald-500/30 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-black text-xs text-white truncate">{coin.baseToken.name}</h3>
                  <span className="text-[11px] font-bold text-emerald-400">${coin.baseToken.symbol}</span>
                </div>
              </div>
              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                {up ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-[#040a07] rounded-lg p-1.5 text-[10px]">
              <div><span className="text-emerald-200/50 block">MCap</span><b className="text-white">{formatMoney(coin.marketCap || coin.fdv)}</b></div>
              <div><span className="text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{formatMoney(coin.volume?.h24)}</b></div>
              <div><span className="text-emerald-200/50 block">Liq</span><b className="text-white">{formatMoney(coin.liquidity?.usd)}</b></div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button type="button" onClick={() => onChart(coin)} className="flex items-center justify-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black py-1.5 rounded-lg transition">
                <LineChart className="w-3 h-3" /> Chart
              </button>
              <a href={"https://solscan.io" + coin.baseToken.address + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-300 font-bold py-1.5 rounded-lg transition">
                Holders <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
