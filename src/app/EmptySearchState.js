"use client";

import React from "react";
import { SearchX, RotateCcw } from "lucide-react";

export default function EmptySearchState({ query, onReset }) {
  return (
    <div className="rounded-2xl bg-[#07150f] border border-emerald-900/60 p-10 text-center space-y-3 my-6">
      <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto">
        <SearchX className="w-6 h-6" />
      </div>
      <h3 className="text-sm font-black text-white">No Solana coins matched "{query}"</h3>
      <p className="text-xs text-emerald-200/60 max-w-md mx-auto">
        Try searching a different ticker or paste the token's Contract Address into the "Any Coin Chart" bar above.
      </p>
      <button onClick={onReset} className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2 rounded-xl transition">
        <RotateCcw className="w-3.5 h-3.5" /> Clear Search Filter
      </button>
    </div>
  );
} 
