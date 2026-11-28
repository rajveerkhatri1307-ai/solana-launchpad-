"use client";

import React, { useState } from "react";
import { Binary } from "lucide-react";

export default function TokenDecimalsHelper() {
  const [tokens, setTokens] = useState("1000000000");
  const clean = Math.max(0, Math.floor(Number(tokens) || 0));
  const rawUnits = (BigInt(clean) * BigInt(1000000)).toString();

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Binary className="w-4 h-4" /> SOLANA SPL RAW BASE-UNIT CALCULATOR (6 DECIMALS)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Human Token Supply</span>
          <input type="number" value={tokens} onChange={(e) => setTokens(e.target.value)} className="w-full bg-transparent text-white font-black text-sm outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 overflow-x-auto">
          <span className="text-emerald-200/50 block mb-1">On-Chain Raw Lamport Units</span>
          <b className="text-emerald-400 text-sm">{rawUnits}</b>
        </div>
      </div>
    </div>
  );
} 
