"use client";

import React, { useState } from "react";
import { Scale } from "lucide-react";

export default function TokenAgeFilter() {
  const [mcap, setMcap] = useState(50000);
  const [liq, setLiq] = useState(12000);
  const ratio = mcap > 0 ? ((liq / mcap) * 100).toFixed(1) : "0";

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Scale className="w-4 h-4" /> LIQUIDITY-TO-MARKET-CAP HEALTH CHECKER
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Token Market Cap ($)</span>
          <input type="number" value={mcap} onChange={(e) => setMcap(Math.max(1, Number(e.target.value)))} className="w-full bg-transparent text-white font-black text-base outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Pool Liquidity ($)</span>
          <input type="number" value={liq} onChange={(e) => setLiq(Math.max(0, Number(e.target.value)))} className="w-full bg-transparent text-white font-black text-base outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Liquidity Health Score</span>
          <b className={Number(ratio) >= 15 ? "text-emerald-400 text-base" : "text-yellow-400 text-base"}>
            {ratio}% ({Number(ratio) >= 15 ? "Healthy Depth" : "Thin Pool"})
          </b>
        </div>
      </div>
    </div>
  );
}
