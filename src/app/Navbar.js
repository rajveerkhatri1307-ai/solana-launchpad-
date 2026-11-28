"use client";

import React from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Plus, Zap } from "lucide-react";
import SolPriceBadge from "./SolPriceBadge";
import EpochClock from "./EpochClock";
import NetworkBadge from "./NetworkBadge";
import SolanaTpsMeter from "./SolanaTpsMeter";
import WalletBalancePill from "./WalletBalancePill";

export default function Navbar({ onOpenCreate }) {
  return (
    <header className="sticky top-0 z-30 bg-[#040a07]/90 backdrop-blur-md border-b border-emerald-900/50 px-4 py-3">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400">
            <Zap className="w-5 h-5" />
          </div>
          <span className="text-xl font-black tracking-tight text-white">pump<span className="text-emerald-400">.royal</span></span>
          <NetworkBadge />
          <SolPriceBadge />
          <EpochClock />
          <SolanaTpsMeter />
        </div>
        <div className="flex items-center gap-2.5">
          <WalletBalancePill />
          <button onClick={onOpenCreate} className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs md:text-sm px-4 py-2.5 rounded-xl shadow-lg shadow-emerald-500/30 transition transform hover:scale-105">
            <Plus className="w-4 h-4" /> <span>Start a New Coin</span>
          </button>
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
