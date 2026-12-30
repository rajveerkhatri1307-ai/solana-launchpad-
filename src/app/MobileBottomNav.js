"use client";

import React, { useEffect, useRef } from "react";
import { Home, BarChart2, Wrench, Coins, ArrowLeftRight, Megaphone } from "lucide-react";
import CreateCoinButton from "./CreateCoinButton";

// Phone menu: the same sections as the desktop menu, in the same order (the owner's rule: a phone never has fewer):
// Home · Trade · Pro Hub · Create · Community · Tools · My Coins. Each section keeps its own pages inside it (Home's
// Markets / Launchpad / Start here, Trade's Spot / Futures / Options, Pro Hub's four tabs, Community's five categories).
const TABS = [
  ["market", "Home", Home, ["market"]],
  ["trade", "Trade", ArrowLeftRight, ["trade"]],
  ["home", "Pro Hub", BarChart2, ["home"]],
  null, // the create button
  ["community", "Community", Megaphone, ["community"]],
  ["tools", "Tools", Wrench, ["tools", "calculators"]],
  ["portfolio", "My Coins", Coins, ["portfolio", "pool"]],
];

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  // Its real height, for bars that sit just above it (the coin page's Buy / Sell bar, the AI button)
  const navRef = useRef(null);
  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const set = () => document.documentElement.style.setProperty("--mnav-h", `${Math.round(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <nav
      ref={navRef}
      aria-label="Sections"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050d0a] border-t border-emerald-900/70 px-0.5 pt-1"
      style={{ paddingBottom: "max(6px, env(safe-area-inset-bottom))" }}
    >
      <div className="flex items-end">
        {TABS.map((t) => {
          if (!t)
            return (
              <div key="create" className="w-[50px] shrink-0 flex flex-col items-center justify-end pb-0.5">
                <CreateCoinButton onClick={() => onOpenCreate?.()} size={38} raised />
                <span className="mt-0.5 text-[10px] font-black text-yellow-200 leading-none">Create</span>
              </div>
            );
          const [id, label, Icon, ids] = t;
          const active = ids.includes(section);
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              aria-current={active ? "page" : undefined}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 text-[10px] font-black leading-none transition ${
                active ? "text-emerald-300" : "text-emerald-200/60 active:text-white"
              }`}
            >
              <span className={`flex items-center justify-center w-9 h-7 rounded-full mb-1 ${active ? "bg-emerald-500/20" : ""}`}>
                <Icon className="w-[18px] h-[18px]" />
              </span>
              <span className="whitespace-nowrap tracking-tighter">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
