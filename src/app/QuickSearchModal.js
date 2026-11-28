"use client";

import React, { useState } from "react";
import { Search, LineChart, ExternalLink } from "lucide-react";

export default function QuickSearchModal({ onChart }) {
  const [mint, setMint] = useState("");
  const clean = mint.trim();

  const openCustomChart = (e) => {
    e.preventDefault();
    if (!clean) return;
    onChart({ baseToken: { address: clean, name: "Custom Token", symbol: clean.slice(0, 5) } });
  };

  return (
    <form onSubmit={openCustomChart} className="mb-6 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-4 flex flex-col sm:flex-row items-center gap-2.5 text-xs">
      <span className="text-emerald-400 font-black flex items-center gap-1.5 shrink-0">
        <Search className="w-4 h-4" /> ANY COIN CHART:
      </span>
      <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste any Solana Contract Address (CA) to load live chart..." className="flex-1 w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-3.5 py-2 text-white outline-none" />
      <div className="flex gap-2 w-full sm:w-auto shrink-0">
        <button type="submit" className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2 rounded-xl">
          <LineChart className="w-3.5 h-3.5" /> Open Chart
        </button>
        {clean && (
          <a href={"https://" + "solscan.io/token/" + clean + "#holders"} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700 text-emerald-300 font-bold px-3 py-2 rounded-xl">
            Solscan <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </form>
  );
} 
