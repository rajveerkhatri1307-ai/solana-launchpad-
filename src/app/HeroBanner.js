"use client";

import React from "react";
import { Rocket, ShieldCheck, Zap, Sparkles } from "lucide-react";

export default function HeroBanner({ onOpenCreate, totalCoins }) {
  return (
    <div className="mb-8 rounded-2xl bg-gradient-to-br from-[#071911] via-[#0b261a] to-[#040d09] border border-emerald-500/40 p-6 md:p-8 shadow-2xl shadow-emerald-950/60 relative overflow-hidden">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full mb-3">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> 100% Non-Custodial • Revoke Mint & Freeze
          </div>
          <h1 className="text-2xl md:text-4xl font-black tracking-tight text-white leading-tight mb-2">
            Launch Your Solana Coin in <span className="text-emerald-400">10 Seconds.</span>
          </h1>
          <p className="text-xs md:text-sm text-emerald-100/70">
            Mint 100% of your SPL supply straight to your Phantom wallet for a flat 0.04 SOL fee, or track real-time Solana trending movers and live charts.
          </p>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-3 w-full md:w-auto">
          <button
            onClick={onOpenCreate}
            className="flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-sm px-7 py-4 rounded-xl shadow-xl shadow-emerald-500/30 transition transform hover:scale-105"
          >
            <Rocket className="w-5 h-5" /> <span>[ Start a New Coin ]</span>
          </button>
          <div className="flex items-center justify-center gap-4 text-[11px] text-emerald-300/80 font-bold">
            <span className="flex items-center gap-1"><Zap className="w-3.5 h-3.5 text-emerald-400" /> Flat 0.04 SOL</span>
            <span className="flex items-center gap-1"><Sparkles className="w-3.5 h-3.5 text-emerald-400" /> {totalCoins || "40+"} Live Movers</span>
          </div>
        </div>
      </div>
    </div>
  );
}
