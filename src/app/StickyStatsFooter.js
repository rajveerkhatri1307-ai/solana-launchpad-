"use client";

import React from "react";
import { Radio } from "lucide-react";

export default function StickyStatsFooter({ count }) {
  return (
    <div className="mt-8 rounded-xl bg-[#050d0a] border border-emerald-900/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-200/60">
      <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
        <Radio className="w-3.5 h-3.5 animate-pulse" /> Terminal Online • Tracking {count} Live Solana Pairs
      </span>
      <span>Auto-Refreshes Every 25s • Powered by DexScreener & Solana RPC</span>
    </div>
  );
} 
