"use client";

import React, { useEffect, useState } from "react";
import { Home, BarChart2, Wrench, Coins, Rocket, ArrowLeftRight, Megaphone } from "lucide-react";
import NavWallet from "./NavWallet";
import CreateCoinButton from "./CreateCoinButton";
import ThemeToggle from "./ThemeToggle";
import CurrencyPicker from "./CurrencyPicker";

const NAV_ITEMS = [
  { id: "market", label: "Home", icon: Home },
  { id: "trade", label: "Trade", icon: ArrowLeftRight },
  { id: "home", label: "Pro Hub", icon: BarChart2 },
  { id: "community", label: "Community", icon: Megaphone },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "portfolio", label: "My Coins", icon: Coins },
];

export default function Navbar({ section, setSection, onOpenCreate }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <header className="sticky top-0 z-40 bg-[#050d0a] border-b border-emerald-900/60">
      <div className="max-w-[1880px] mx-auto px-3 sm:px-4 py-1.5 md:py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSection("market")}
          className="flex items-center gap-2 text-left shrink-0"
        >
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400">
            <Rocket className="w-4 h-4" />
          </div>
          <div>
            <span className="font-black text-sm sm:text-base tracking-tight text-white block leading-none">
              Create<span className="text-emerald-400">Crypto</span>
            </span>
            <span className="hidden sm:block text-[9px] font-bold tracking-widest text-emerald-300/60 uppercase">
              Solana Terminal
            </span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-1 bg-[#08130e] border border-emerald-900/60 rounded-xl p-1">
          {NAV_ITEMS.map((item, i) => {
            const Icon = item.icon;
            const active = section === item.id || (item.id === "tools" && section === "calculators");
            return (
              <React.Fragment key={item.id}>
              {i === Math.ceil(NAV_ITEMS.length / 2) && onOpenCreate && (
                <span className="px-1.5 flex items-center">
                  <CreateCoinButton onClick={onOpenCreate} size={29} />
                </span>
              )}
              <button
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 lg:px-4 py-1.5 lg:py-2 rounded-lg text-xs lg:text-sm font-black transition ${
                  active
                    ? "bg-emerald-500 text-black shadow-sm shadow-emerald-500/30"
                    : "text-emerald-200/75 hover:text-white hover:bg-emerald-950/50"
                }`}
              >
                <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                <span>{item.label}</span>
              </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="shrink-0 flex items-center gap-2">
          <CurrencyPicker />
          <ThemeToggle />
          {/* The wallet button depends on the saved wallet in this browser, so it renders after
              load (rendering it on the server made the whole page re-render for returning users) */}
          {mounted ? (
            <NavWallet onMyCoins={() => setSection("portfolio")} />
          ) : (
            <span className="inline-block w-[132px] h-9 rounded-xl bg-emerald-500/80" />
          )}
        </div>
      </div>
    </header>
  );
}
