"use client";

import React from "react";
import { Home, BarChart2, Radio, Wrench, Calculator, Coins, Crown } from "lucide-react";
import WalletConnectButton from "./WalletConnectButton";

const NAV_TABS = [
  { id: "home", label: "Home", icon: Home },
  { id: "market", label: "Market", icon: BarChart2 },
  { id: "callouts", label: "Callouts", icon: Radio },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "calculators", label: "Simulators", icon: Calculator },
  { id: "portfolio", label: "My Coins", icon: Coins },
];

export default function Navbar({ section, setSection }) {
  return (
    <header className="sticky top-0 z-40 bg-[#050d0a]/95 backdrop-blur-md border-b border-emerald-900/60">
      <div className="max-w-7xl mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => setSection("home")}
          className="flex items-center gap-2 text-left shrink-0 group"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500 group-hover:text-black transition">
            <Crown className="w-4 h-4" />
          </div>
          <div>
            <span className="font-black text-sm text-white tracking-tight block leading-none">
              pump<span className="text-emerald-400">.royal</span>
            </span>
            <span className="text-[9px] font-bold text-emerald-200/50 tracking-widest uppercase">
              Solana Terminal
            </span>
          </div>
        </button>

        {/* Desktop Center Navigation (Home + Market + Callouts + Tools + Simulators + My Coins) */}
        <nav className="hidden md:flex items-center gap-1 bg-[#08130e] border border-emerald-900/60 rounded-xl p-1">
          {NAV_TABS.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition ${
                  active
                    ? "bg-emerald-500 text-black shadow-sm shadow-emerald-500/30"
                    : "text-emerald-200/75 hover:text-white hover:bg-emerald-950/50"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Wallet Connect */}
        <div className="shrink-0">
          <WalletConnectButton />
        </div>
      </div>
    </header>
  );
}
