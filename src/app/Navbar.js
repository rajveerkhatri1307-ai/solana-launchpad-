"use client";

import React from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Zap } from "lucide-react";
import WalletBalancePill from "./WalletBalancePill";
import SignInButton from "./SignInButton";

export default function Navbar({ section, setSection }) {
  const navBtn = (id, label) => (
    <button
      type="button"
      onClick={() => setSection(id)}
      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
        section === id ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" : "text-emerald-100/70 hover:text-white"
      }`}
    >
      {label}
    </button>
  );

  return (
    <header className="sticky top-0 z-30 bg-[#040a07]/95 backdrop-blur-md border-b border-emerald-900/50 px-3 py-2">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 cursor-pointer" onClick={() => setSection("market")}>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400">
              <Zap className="w-3.5 h-3.5" />
            </div>
            <span className="text-base font-black text-white">pump<span className="text-emerald-400">.royal</span></span>
          </div>
          <nav className="hidden md:flex items-center gap-1 bg-[#08130e] p-0.5 rounded-lg border border-emerald-900/60">
            {navBtn("market", "🔥 Market")}
            {navBtn("portfolio", "💼 My Coins")}
            {navBtn("tools", "🛠️ Tools")}
            {navBtn("calculators", "📊 Simulators")}
          </nav>
        </div>
        <div className="flex items-center gap-1.5 scale-90 origin-right">
          <WalletBalancePill />
          <SignInButton />
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
