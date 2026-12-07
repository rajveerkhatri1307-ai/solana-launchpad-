"use client";

import React from "react";
import { Home, BarChart2, Droplets, Wrench, Calculator, Coins, Crown } from "lucide-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

const NAV_ITEMS = [
  { id: "market", label: "Home", icon: Home },
  { id: "home", label: "Pro Hub", icon: BarChart2 },
  { id: "pool", label: "Liquidity Pool", icon: Droplets },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "calculators", label: "Simulators", icon: Calculator },
  { id: "portfolio", label: "My Coins", icon: Coins },
];

export default function Navbar({ section, setSection }) {
  return (
    <header className="sticky top-0 z-40 bg-[#050d0a]/95 backdrop-blur-md border-b border-emerald-900/60">
      <div className="max-w-7xl mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSection("market")}
          className="flex items-center gap-2 text-left shrink-0"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400">
            <Crown className="w-4 h-4" />
          </div>
          <div>
            <span className="font-black text-sm tracking-tight text-white block leading-none">
              pump<span className="text-emerald-400">.royal</span>
            </span>
            <span className="text-[9px] font-bold tracking-widest text-emerald-300/60 uppercase">
              Solana Terminal
            </span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-1 bg-[#08130e] border border-emerald-900/60 rounded-xl p-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition ${
                  active
                    ? "bg-emerald-500 text-black shadow-sm shadow-emerald-500/30"
                    : "text-emerald-200/75 hover:text-white hover:bg-emerald-950/50"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <WalletMultiButton className="!bg-emerald-500 hover:!bg-emerald-400 !text-black !font-black !text-xs !h-9 !px-3.5 !rounded-xl" />
        </div>
      </div>
    </header>
  );
}
