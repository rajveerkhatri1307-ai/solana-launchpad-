"use client";

import React from "react";
import { BarChart3, Radio, PlusCircle, Wrench, Briefcase } from "lucide-react";

export default function MobileBottomNav({ section, setSection, onOpenCreate }) {
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#050d0a] border-t border-emerald-900/70 px-1 py-1.5 grid grid-cols-5 items-center text-[10px] font-bold">
      <button
        type="button"
        onClick={() => setSection("market")}
        className={`flex flex-col items-center gap-0.5 py-1 ${section === "market" ? "text-emerald-400 font-black" : "text-gray-400"}`}
      >
        <BarChart3 className="w-4 h-4" />
        <span>Market</span>
      </button>

      <button
        type="button"
        onClick={() => setSection("callouts")}
        className={`flex flex-col items-center gap-0.5 py-1 ${section === "callouts" ? "text-emerald-400 font-black" : "text-gray-400"}`}
      >
        <Radio className="w-4 h-4" />
        <span>Callouts</span>
      </button>

      <button
        type="button"
        onClick={onOpenCreate}
        className="flex flex-col items-center gap-0.5 py-1 text-black bg-emerald-500 rounded-xl mx-1 font-black shadow-md shadow-emerald-500/30"
      >
        <PlusCircle className="w-4 h-4" />
        <span>Create</span>
      </button>

      <button
        type="button"
        onClick={() => setSection("tools")}
        className={`flex flex-col items-center gap-0.5 py-1 ${section === "tools" ? "text-emerald-400 font-black" : "text-gray-400"}`}
      >
        <Wrench className="w-4 h-4" />
        <span>Tools</span>
      </button>

      <button
        type="button"
        onClick={() => setSection("portfolio")}
        className={`flex flex-col items-center gap-0.5 py-1 ${section === "portfolio" ? "text-emerald-400 font-black" : "text-gray-400"}`}
      >
        <Briefcase className="w-4 h-4" />
        <span>My Coins</span>
      </button>
    </nav>
  );
}
