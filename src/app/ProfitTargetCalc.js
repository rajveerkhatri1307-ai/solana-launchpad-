"use client";

import React, { useState } from "react";
import { TrendingUp } from "lucide-react";

export default function ProfitTargetCalc() {
  const [entryMcap, setEntryMcap] = useState(10000);
  const [bagUsd, setBagUsd] = useState(100);
  const mults = new Array(2, 5, 10, 50);

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <TrendingUp className="w-4 h-4" /> MARKET CAP MULTIPLIER & TARGET SIMULATOR
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Starting Market Cap ($)</span>
          <input type="number" value={entryMcap} onChange={(e) => setEntryMcap(Math.max(100, Number(e.target.value)))} className="w-full bg-transparent text-white font-black text-sm outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Sample Position Value ($)</span>
          <input type="number" value={bagUsd} onChange={(e) => setBagUsd(Math.max(1, Number(e.target.value)))} className="w-full bg-transparent text-white font-black text-sm outline-none" />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {mults.map((m) => (
          <div key={m} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-center">
            <span className="text-emerald-400 font-black block">{m}x (${((entryMcap * m) / 1000).toFixed(0)}K MCap)</span>
            <b className="text-white text-sm mt-0.5 block">${(bagUsd * m).toLocaleString()}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
