"use client";

import React from "react";
import { LineChart, Wallet, Users } from "lucide-react";

export default function CoinGrid({ list, loading, formatMoney, onChart, onWallet }) {
  if (loading) {
    return (
      <div className="text-center py-20 text-emerald-400 font-bold text-sm animate-pulse">
        Scanning live Solana blockchain & DexScreener movers...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {list.map((coin) => {
        const chg = coin.priceChange?.h24 || 0;
        const badge = chg >= 0
          ? "text-xs font-extrabold px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300"
          : "text-xs font-extrabold px-2 py-0.5 rounded-lg bg-red-500/20 text-red-400";
        return (
          <div key={coin.baseToken.address} className="group bg-[#08130e]/90 border border-emerald-900/60 hover:border-emerald-400 rounded-2xl p-4 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-xl hover:shadow-emerald-950/60">
            <div className="flex items-start gap-3.5 mb-4">
              <img src={coin.info?.imageUrl || "https://placehold.co"} alt={coin.baseToken.name} className="w-14 h-14 rounded-xl object-cover bg-[#040a07] border border-emerald-800/70 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-sm text-white group-hover:text-emerald-300 truncate">{coin.baseToken.name}</h3>
                  <span className={badge}>{chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}</span>
                </div>
                <p className="text-xs text-emerald-200/60">${coin.baseToken.symbol} • ${Number(coin.priceUsd || 0).toFixed(6)}</p>
                <div className="flex gap-2 text-[11px] text-emerald-100/80 mt-1.5">
                  <span className="text-emerald-400 font-bold">MCap: {formatMoney(coin.marketCap || coin.fdv)}</span>
                  <span>•</span>
                  <span>Vol: {formatMoney(coin.volume?.h24)}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-3 border-t border-emerald-900/50">
              <button onClick={() => onChart(coin)} className="flex items-center justify-center gap-1 bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-200 text-[11px] font-bold py-2 rounded-lg">
                <LineChart className="w-3.5 h-3.5 text-emerald-400" /> Chart
              </button>
              <a href={"https://" + "solscan.io/token/" + coin.baseToken.address + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-200 text-[11px] font-bold py-2 rounded-lg">
                <Users className="w-3.5 h-3.5 text-emerald-400" /> Holders
              </a>
              <button onClick={() => onWallet(coin)} className="flex items-center justify-center gap-1 bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 font-extrabold text-[11px] py-2 rounded-lg">
                <Wallet className="w-3.5 h-3.5" /> Wallet
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
