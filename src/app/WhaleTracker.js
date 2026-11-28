"use client";

import React from "react";
import { Flame, LineChart } from "lucide-react";

export default function WhaleTracker({ coins, formatMoney, onChart }) {
  const whales = coins.filter((c) => (c.volume?.h24 || 0) >= 100000).slice(0, 4);
  if (whales.length === 0) return null;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Flame className="w-4 h-4 text-orange-400" /> HIGH-VOLUME SOLANA WHALE SURGE ($100K+ 24H VOL)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {whales.map((c) => (
          <div key={c.baseToken.address} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3.5 flex flex-col justify-between gap-2">
            <div>
              <b className="text-white block truncate">{c.baseToken.name} (${c.baseToken.symbol})</b>
              <span className="text-emerald-400 font-bold">24h Vol: {formatMoney(c.volume?.h24)}</span>
            </div>
            <button onClick={() => onChart(c)} className="w-full flex items-center justify-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black font-bold py-1.5 rounded-lg transition">
              <LineChart className="w-3.5 h-3.5" /> Open Chart
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
