"use client";

import React from "react";
import { Sparkles, LineChart } from "lucide-react";

export default function NewPairsRadar({ newest, formatMoney, onChart }) {
  const fresh = newest.slice(0, 4);
  if (fresh.length === 0) return null;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Sparkles className="w-4 h-4 text-yellow-400" /> FRESH SOLANA PROFILE RADAR (JUST LISTED)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {fresh.map((c) => (
          <div key={c.baseToken.address} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3.5 flex flex-col justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <img src={c.info?.imageUrl || "https://placehold.co"} alt={c.baseToken.name} className="w-9 h-9 rounded-lg object-cover border border-emerald-700/60" />
              <div className="min-w-0">
                <b className="text-white block truncate">${c.baseToken.symbol}</b>
                <span className="text-emerald-400 font-bold text-[11px]">MCap: {formatMoney(c.marketCap || c.fdv)}</span>
              </div>
            </div>
            <button onClick={() => onChart(c)} className="w-full flex items-center justify-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black font-bold py-1.5 rounded-lg transition">
              <LineChart className="w-3.5 h-3.5" /> View Chart
            </button>
          </div>
        ))}
      </div>
    </div>
  );
} 
