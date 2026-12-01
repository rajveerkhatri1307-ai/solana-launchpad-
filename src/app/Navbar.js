"use client";

import React from "react";
import { Crown, BarChart3, Radio, Wrench, Calculator, Briefcase } from "lucide-react";
import ConnectWalletButton from "./ConnectWalletButton";

export default function Navbar({ section, setSection }) {
  const navItems = [
    { id: "market", label: "Market", icon: BarChart3 },
    { id: "callouts", label: "Callouts", icon: Radio },
    { id: "tools", label: "Tools", icon: Wrench },
    { id: "calculators", label: "Simulators", icon: Calculator },
    { id: "portfolio", label: "My Coins", icon: Briefcase },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#050d0a] border-b border-emerald-900/60">
      <div className="max-w-7xl mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSection("market")}
          className="flex items-center gap-2 text-left shrink-0"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-500 flex items-center justify-center shadow-md shadow-emerald-500/30">
            <Crown className="w-4 h-4 text-black" />
          </div>
          <div>
            <span className="font-black text-sm tracking-tight text-white block leading-none">
              pump<span className="text-emerald-400">.royal</span>
            </span>
            <span className="text-[9px] text-emerald-300/70 font-bold tracking-wider uppercase">
              Solana Terminal
            </span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-1 bg-[#08130e] border border-emerald-900/60 p-1 rounded-xl">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  active ? "bg-emerald-500 text-black" : "text-emerald-100/75 hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <ConnectWalletButton />
        </div>
      </div>
    </header>
  );
}
