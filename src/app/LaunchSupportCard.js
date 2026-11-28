"use client";

import React from "react";
import { Rocket } from "lucide-react";

export default function LaunchSupportCard({ onOpenCreate }) {
  return (
    <div className="my-10 rounded-2xl bg-gradient-to-r from-emerald-950/80 via-[#0b261a] to-emerald-950/80 border border-emerald-500/40 p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
      <div>
        <h3 className="text-lg md:text-xl font-black text-white">Ready to Launch Your Solana Coin?</h3>
        <p className="text-xs text-emerald-100/75 mt-1">100% non-custodial • Instant IPFS logo hosting • Mint & Freeze authorities revoked in 1 click.</p>
      </div>
      <button onClick={onOpenCreate} className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs md:text-sm px-6 py-3.5 rounded-xl shadow-xl shadow-emerald-500/25 shrink-0 transition transform hover:scale-105">
        <Rocket className="w-4 h-4" /> Start a New Coin (0.04 SOL)
      </button>
    </div>
  );
} 
