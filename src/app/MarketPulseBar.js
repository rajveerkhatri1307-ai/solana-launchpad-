"use client";

import React from "react";
import { Activity } from "lucide-react";

export default function MarketPulseBar({ coins }) {
  if (!coins || coins.length === 0) return null;
  const green = coins.filter((c) => (c.priceChange?.h24 || 0) >= 0).length;
  const bullPct = Math.round((green / coins.length) * 100);

  return (
    <div className="mb-6 rounded-xl bg-[#07150f] border border-emerald-900/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
      <span className="font-bold text-emerald-200/80 flex items-center gap-1.5 shrink-0">
        <Activity className="w-3.5 h-3.5 text-emerald-400" /> Solana Feed Sentiment: <b className="text-emerald-400">{bullPct}% Bullish</b>
      </span>
      <div className="w-full sm:w-64 h-2 bg-red-500/30 rounded-full overflow-hidden">
        <div className="h-full bg-emerald-400 rounded-full transition-all duration-500" style={{ width: bullPct + "%" }} />
      </div>
    </div>
  );
} 
