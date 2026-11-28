"use client";

import React from "react";
import { Sparkles } from "lucide-react";

export default function PromoBannerStrip({ onOpenCreate }) {
  return (
    <div className="my-8 rounded-2xl bg-gradient-to-r from-[#061810] via-[#0e3021] to-[#061810] border border-emerald-500/40 p-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
      <span className="text-emerald-100 font-bold flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-yellow-400 shrink-0" />
        No Bonding Curve Sniper Bots • 100% Supply Mints Directly to Your Wallet
      </span>
      <button onClick={onOpenCreate} className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2 rounded-xl shrink-0 transition">
        Create Token Now →
      </button>
    </div>
  );
} 
