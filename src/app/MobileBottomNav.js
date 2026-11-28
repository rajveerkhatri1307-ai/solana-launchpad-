"use client";

import React from "react";
import { Flame, PlusCircle, Wrench, Calculator } from "lucide-react";

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#040a07]/95 backdrop-blur-md border-t border-emerald-900/70 px-2 py-2 flex items-center justify-around text-[11px] font-bold">
      <button onClick={() => setSection("market")} className={`flex flex-col items-center gap-0.5 ${section === "market" ? "text-emerald-400" : "text-emerald-200/60"}`}>
        <Flame className="w-4 h-4" /> Market
      </button>
      <button onClick={onOpenCreate} className="flex flex-col items-center gap-0.5 text-emerald-400 font-black">
        <PlusCircle className="w-5 h-5" /> Launch
      </button>
      <button onClick={() => setSection("tools")} className={`flex flex-col items-center gap-0.5 ${section === "tools" ? "text-emerald-400" : "text-emerald-200/60"}`}>
        <Wrench className="w-4 h-4" /> Tools
      </button>
      <button onClick={() => setSection("calculators")} className={`flex flex-col items-center gap-0.5 ${section === "calculators" ? "text-emerald-400" : "text-emerald-200/60"}`}>
        <Calculator className="w-4 h-4" /> Simulators
      </button>
    </nav>
  );
} 
