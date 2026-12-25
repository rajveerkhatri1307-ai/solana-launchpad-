"use client";

import React, { useEffect, useRef } from "react";
import { Home, BarChart2, Wrench, Coins, ArrowLeftRight, Megaphone } from "lucide-react";
import CreateCoinButton from "./CreateCoinButton";

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  // Its real height, for bars that sit just above it (the Futures Long/Short bar)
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
  const items = [
    { id: "market", label: "Home", icon: Home },
    { id: "trade", label: "Trade", icon: ArrowLeftRight },
    { id: "home", label: "Pro Hub", icon: BarChart2 },
    { id: "create", label: "Create", action: onOpenCreate },
    { id: "community", label: "Social", icon: Megaphone },
    { id: "tools", label: "Tools", icon: Wrench },
    { id: "portfolio", label: "My Coins", icon: Coins },
  ];

  const btn = (item) => {
    const Icon = item.icon;
    const active = section === item.id || (item.id === "tools" && section === "calculators");
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setSection(item.id)}
        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-black transition ${
          active ? "bg-emerald-500/20 text-emerald-300" : "text-emerald-200/65 hover:text-white"
        }`}
      >
        <Icon className="w-4 h-4 mb-0.5" />
        <span className="truncate max-w-full">{item.label}</span>
      </button>
    );
  };
  const tabs = items.filter((i) => !i.action);
  const left = tabs.slice(0, Math.ceil(tabs.length / 2));
  const right = tabs.slice(Math.ceil(tabs.length / 2));

  // Two equal halves with the create button exactly in the middle of the bar
  return (
    <nav ref={navRef} className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050d0a] border-t border-emerald-900/70 px-1 py-1.5">
      <div className="flex items-end gap-0.5">
        <div className="flex-1 flex gap-0.5">{left.map(btn)}</div>
        <div className="w-16 shrink-0 flex flex-col items-center justify-end">
          <CreateCoinButton onClick={onOpenCreate} size={38} raised />
          <span className="mt-0.5 text-[10px] font-black text-yellow-200">Create</span>
        </div>
        <div className="flex-1 flex gap-0.5">{right.map(btn)}</div>
      </div>
    </nav>
  );
}
