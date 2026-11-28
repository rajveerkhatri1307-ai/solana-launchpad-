"use client";

import React from "react";
import { LineChart, Wallet, Users } from "lucide-react";

export default function MobileCoinCard({ coin, formatMoney, onChart, onWallet }) {
  const chg = coin.priceChange?.h24 || 0;
  const solscanUrl = "https://" + "solscan.io/token/" + coin.baseToken.address + "#holders";

  return (
    <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3.5 space-y-3 active:scale-[0.99] transition">
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src={coin.info?.imageUrl || "https://placehold.co"} alt={coin.baseToken.symbol} className="w-11 h-11 rounded-xl object-cover border border-emerald-700/60 shrink-0" />
          <div className="min-w-0">
            <b className="text-white text-sm block truncate">{coin.baseToken.name}</b>
            <span className="text-[11px] text-emerald-300/80 font-bold">${coin.baseToken.symbol} • MCap {formatMoney(coin.marketCap || coin.fdv)}</span>
          </div>
        </div>
        <span className={`text-xs font-black px-2 py-1 rounded-lg shrink-0 ${chg >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-400"}`}>
          {chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        <button onClick={() => onChart(coin)} className="h-10 rounded-xl bg-[#040a07] border border-emerald-800/60 text-emerald-300 font-bold flex items-center justify-center gap-1"><LineChart className="w-3.5 h-3.5" /> Chart</button>
        <a href={solscanUrl} target="_blank" rel="noreferrer" className="h-10 rounded-xl bg-[#040a07] border border-emerald-800/60 text-emerald-300 font-bold flex items-center justify-center gap-1"><Users className="w-3.5 h-3.5" /> Holders</a>
        <button onClick={() => onWallet(coin)} className="h-10 rounded-xl bg-emerald-500 text-black font-black flex items-center justify-center gap-1"><Wallet className="w-3.5 h-3.5" /> Wallet</button>
      </div>
    </div>
  );
}
