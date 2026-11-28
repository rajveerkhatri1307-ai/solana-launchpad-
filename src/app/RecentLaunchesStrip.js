"use client";

import React from "react";
import { Flame } from "lucide-react";

export default function RecentLaunchesStrip({ coins, onChart }) {
  const hot = coins.slice(0, 6);
  if (hot.length === 0) return null;

  return (
    <div className="mb-6">
      <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400 mb-2 flex items-center gap-1.5">
        <Flame className="w-3.5 h-3.5 text-orange-400" /> Hot Movers Strip
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        {hot.map((c) => {
          const chg = c.priceChange?.h24 || 0;
          return (
            <button
              key={c.baseToken.address}
              onClick={() => onChart(c)}
              className="bg-[#07150f] hover:bg-emerald-950/70 border border-emerald-900/60 hover:border-emerald-400 rounded-xl p-2.5 flex items-center gap-2 text-left transition"
            >
              <img src={c.info?.imageUrl || "https://placehold.co"} alt={c.baseToken.symbol} className="w-7 h-7 rounded-lg object-cover shrink-0" />
              <div className="min-w-0">
                <b className="text-white block truncate">${c.baseToken.symbol}</b>
                <span className={`text-[10px] font-extrabold ${chg >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
