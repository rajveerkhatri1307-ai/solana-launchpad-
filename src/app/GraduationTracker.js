"use client";

import React from "react";
import { Award, LineChart } from "lucide-react";

export default function GraduationTracker({ coins, formatMoney, onChart }) {
  const runners = coins.filter((c) => (c.marketCap || c.fdv || 0) >= 50000).slice(0, 3);
  if (runners.length === 0) return null;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-500/40 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Award className="w-4 h-4 text-yellow-400" /> RAYDIUM GRADUATION & BREAKOUT RADAR ($50K+ MCAP)
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {runners.map((c) => {
          const mcap = c.marketCap || c.fdv || 0;
          const pct = Math.min(100, Math.round((mcap / 100000) * 100));
          return (
            <div key={c.baseToken.address} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-4 space-y-2.5">
              <div className="flex justify-between font-bold">
                <span className="text-white truncate">{c.baseToken.name}</span>
                <span className="text-emerald-400">{formatMoney(mcap)}</span>
              </div>
              <div className="w-full h-2 bg-emerald-950 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-400 rounded-full" style={{ width: pct + "%" }} />
              </div>
              <button onClick={() => onChart(c)} className="w-full flex items-center justify-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black font-bold py-1.5 rounded-lg transition">
                <LineChart className="w-3.5 h-3.5" /> Inspect Breakout Chart
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
