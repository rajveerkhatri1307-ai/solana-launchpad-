"use client";

import React from "react";
import { Rocket, Flame, ExternalLink, ShieldCheck } from "lucide-react";

export default function QuickToolsBar({ onOpenCreate, onOpenBurn }) {
  return (
    <div className="mb-8 flex flex-wrap items-center gap-2.5 text-xs">
      <button onClick={onOpenCreate} className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2.5 rounded-xl transition">
        <Rocket className="w-3.5 h-3.5" /> Mint New Token
      </button>
      <button onClick={onOpenBurn} className="inline-flex items-center gap-1.5 bg-orange-500/15 hover:bg-orange-500 text-orange-300 hover:text-black border border-orange-500/40 font-bold px-4 py-2.5 rounded-xl transition">
        <Flame className="w-3.5 h-3.5" /> Burn Supply
      </button>
      <a href={"https://" + "raydium.io/liquidity/create-pool/"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-[#08130e] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-200 font-bold px-4 py-2.5 rounded-xl transition">
        Create Raydium Pool <ExternalLink className="w-3.5 h-3.5" />
      </a>
      <a href={"https://" + "solscan.io"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-[#08130e] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-200 font-bold px-4 py-2.5 rounded-xl transition">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Solscan Explorer <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
} 
