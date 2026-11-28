"use client";

import React, { useState } from "react";
import { Sliders } from "lucide-react";

export default function PriceImpactSim() {
  const [poolSol, setPoolSol] = useState(5);
  const [buySol, setBuySol] = useState(0.5);
  const impact = ((buySol / (poolSol + buySol)) * 100).toFixed(2);

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Sliders className="w-4 h-4" /> RAYDIUM POOL DEPTH & PRICE IMPACT SIMULATOR
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Your Pool Liquidity (SOL)</span>
          <input type="number" min="0.5" step="0.5" value={poolSol} onChange={(e) => setPoolSol(Math.max(0.1, Number(e.target.value)))} className="w-full bg-transparent text-white font-black text-base outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Sample Trader Buy (SOL)</span>
          <input type="number" min="0.1" step="0.1" value={buySol} onChange={(e) => setBuySol(Math.max(0.1, Number(e.target.value)))} className="w-full bg-transparent text-white font-black text-base outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Estimated Price Pump</span>
          <b className="text-emerald-400 text-base">+{impact}%</b>
        </div>
      </div>
    </div>
  );
}
