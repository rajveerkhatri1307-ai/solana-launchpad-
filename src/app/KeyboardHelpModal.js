"use client";

import React from "react";
import { HelpCircle } from "lucide-react";

export default function KeyboardHelpModal({ setSection, onOpenCreate }) {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <span className="text-emerald-200/80 flex items-center gap-2 font-bold">
        <HelpCircle className="w-4 h-4 text-emerald-400" /> Quick Jump:
      </span>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setSection("market")} className="bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 px-3 py-1.5 rounded-lg text-emerald-300 font-bold">Live Movers</button>
        <button onClick={() => setSection("tools")} className="bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 px-3 py-1.5 rounded-lg text-emerald-300 font-bold">Safety & Burn Tools</button>
        <button onClick={() => setSection("calculators")} className="bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 px-3 py-1.5 rounded-lg text-emerald-300 font-bold">Simulators & FAQ</button>
        <button onClick={onOpenCreate} className="bg-emerald-500 text-black px-3 py-1.5 rounded-lg font-black">+ Launch Token</button>
      </div>
    </div>
  );
} 
