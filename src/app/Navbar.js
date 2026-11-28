"use client";

import React from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Plus, Zap } from "lucide-react";
import WalletBalancePill from "./WalletBalancePill";

export default function Navbar({ onOpenCreate, section, setSection }) {
  const navBtn = (id, label) => (
    <button
      onClick={() => setSection(id)}
      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
        section === id ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" : "text-emerald-100/70 hover:text-white"
      }`}
    >
      {label}
    </button>
  );

  return (
    <header className="sticky top-0 z-30 bg-[#040a07]/95 backdrop-blur-md border-b border-emerald-900/50 px-4 py-3">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setSection("market")}>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400">
              <Zap className="w-4 h-4" />
            </div>
            <span className="text-lg font-black text-white">pump<span className="text-emerald-400">.royal</span></span>
          </div>
          <nav className="hidden md:flex items-center gap-1 bg-[#08130e] p-1 rounded-xl border border-emerald-900/60">
            {navBtn("market", "🔥 Live Market")}
            {navBtn("tools", "🛠️ Creator Tools")}
            {navBtn("calculators", "📊 Simulators")}
          </nav>
        </div>
        <div className="flex items-center gap-2.5">
          <WalletBalancePill />
          <button onClick={onOpenCreate} className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs md:text-sm px-4 py-2.5 rounded-xl shadow-lg shadow-emerald-500/30 active:scale-95 transition">
            <Plus className="w-4 h-4" /> <span>Start a New Coin</span>
          </button>
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
