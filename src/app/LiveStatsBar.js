"use client";

import React from "react";
import { Activity, TrendingUp, Layers, Zap } from "lucide-react";
import { fmtPct } from "./pctFormat";

export default function LiveStatsBar({ coins, formatMoney }) {
  const totalVol = coins.reduce((acc, c) => acc + (c.volume?.h24 || 0), 0);
  const topChg = coins.reduce((max, c) => Math.max(max, c.priceChange?.h24 || 0), 0);

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
      <div className="bg-[#07150f] border border-emerald-900/60 rounded-xl p-4">
        <span className="text-[11px] text-emerald-200/60 flex items-center gap-1"><Activity className="w-3.5 h-3.5 text-emerald-400" /> Tracked 24h Vol</span>
        <b className="text-base md:text-lg font-black text-white mt-1 block">{formatMoney(totalVol)}</b>
      </div>
      <div className="bg-[#07150f] border border-emerald-900/60 rounded-xl p-4">
        <span className="text-[11px] text-emerald-200/60 flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Top 24h Gainer</span>
        <b className="text-base md:text-lg font-black text-emerald-400 mt-1 block">{fmtPct(topChg)}</b>
      </div>
      <div className="bg-[#07150f] border border-emerald-900/60 rounded-xl p-4">
        <span className="text-[11px] text-emerald-200/60 flex items-center gap-1"><Layers className="w-3.5 h-3.5 text-emerald-400" /> Live Solana Pairs</span>
        <b className="text-base md:text-lg font-black text-white mt-1 block">{coins.length} Active</b>
      </div>
      <div className="bg-[#07150f] border border-emerald-900/60 rounded-xl p-4">
        <span className="text-[11px] text-emerald-200/60 flex items-center gap-1"><Zap className="w-3.5 h-3.5 text-emerald-400" /> Mint Speed</span>
        <b className="text-base md:text-lg font-black text-emerald-400 mt-1 block">~2 Seconds</b>
      </div>
    </div>
  );
}
