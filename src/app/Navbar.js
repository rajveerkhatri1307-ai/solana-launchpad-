"use client";

import React, { useEffect, useState } from "react";
import { Home, BarChart2, Wrench, Calculator, Coins, Crown } from "lucide-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

const NAV_ITEMS = [
  { id: "market", label: "Home", icon: Home },
  { id: "home", label: "Pro Hub", icon: BarChart2 },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "calculators", label: "Simulators", icon: Calculator },
  { id: "portfolio", label: "My Coins & Liquidity", icon: Coins },
];

export default function Navbar({ section, setSection }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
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
          {/* The wallet button depends on the saved wallet in this browser, so it renders after
              load (rendering it on the server made the whole page re-render for returning users) */}
          {mounted ? (
            <WalletMultiButton className="!bg-emerald-500 hover:!bg-emerald-400 !text-black !font-black !text-xs !h-9 !px-3.5 !rounded-xl" />
          ) : (
            <span className="inline-block w-[132px] h-9 rounded-xl bg-emerald-500/80" />
          )}
        </div>
      </div>
    </header>
  );
}
