"use client";

import React from "react";
import { Flame, Wrench, PlusCircle, Calculator, Coins } from "lucide-react";

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  const item = (id, label, Icon) => (
    <button
      type="button"
      onClick={() => setSection(id)}
      className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[10px] font-extrabold active:scale-95 transition ${
        section === id ? "text-emerald-400" : "text-emerald-100/60"
      }`}
    >
      <Icon className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050d0a]/95 backdrop-blur-md border-t border-emerald-900/70 grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
      {item("market", "Market", Flame)}
      {item("portfolio", "My Coins", Coins)}
      <button
        type="button"
        onClick={onOpenCreate}
        className="flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[10px] font-black text-emerald-400 active:scale-95 transition"
      >
        <PlusCircle className="w-5 h-5" />
        <span>Create</span>
      </button>
      {item("tools", "Tools", Wrench)}
      {item("calculators", "Simulators", Calculator)}
    </nav>
  );
}
