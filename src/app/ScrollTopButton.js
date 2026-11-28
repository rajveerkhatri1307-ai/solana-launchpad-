"use client";

import React from "react";
import { ArrowUp, Plus } from "lucide-react";

export default function ScrollTopButton({ onOpenCreate }) {
  return (
    <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2">
      <button
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        title="Back to Top"
        className="w-11 h-11 rounded-xl bg-[#08130e] hover:bg-emerald-950 border border-emerald-700/70 text-emerald-400 flex items-center justify-center shadow-xl"
      >
        <ArrowUp className="w-4 h-4" />
      </button>
      <button
        onClick={onOpenCreate}
        className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-3 rounded-xl shadow-2xl shadow-emerald-500/30"
      >
        <Plus className="w-4 h-4" /> Launch Coin
      </button>
    </div>
  );
} 
