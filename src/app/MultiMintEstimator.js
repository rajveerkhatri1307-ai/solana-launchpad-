"use client";

import React, { useState } from "react";
import { Layers } from "lucide-react";

export default function MultiMintEstimator() {
  const [count, setCount] = useState(1);
  const feePerCoin = 0.04;
  const totalSol = (count * feePerCoin).toFixed(2);
  const totalInr = Math.round(count * feePerCoin * 185 * 85);

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
      <div>
        <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-1">
          <Layers className="w-4 h-4" /> MULTI-LAUNCH FEE ESTIMATOR
        </div>
        <p className="text-emerald-100/75">Planning multiple community tokens? Estimate your exact flat creation cost (0.04 SOL per token with revoked authorities).</p>
      </div>
      <div className="flex items-center gap-3 shrink-0 bg-[#040a07] border border-emerald-900/70 px-4 py-2.5 rounded-xl">
        <input type="number" min="1" max="50" value={count} onChange={(e) => setCount(Math.max(1, Number(e.target.value)))} className="w-14 bg-emerald-950/60 border border-emerald-700 rounded-lg px-2 py-1 text-center text-white font-black outline-none" />
        <span className="text-emerald-200/70">Coins = <b className="text-emerald-400">{totalSol} SOL</b> (~₹{totalInr.toLocaleString("en-IN")})</span>
      </div>
    </div>
  );
} 
