"use client";

import React, { useState } from "react";
import { PieChart } from "lucide-react";

export default function AirdropCalculator() {
  const [supply, setSupply] = useState(1000000000);
  const creator4 = Math.floor(supply * 0.04);

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center justify-between mb-3">
        <span className="text-emerald-400 font-black text-sm flex items-center gap-1.5"><PieChart className="w-4 h-4" /> 4% CREATOR ALLOCATION PLANNER</span>
        <input type="number" value={supply} onChange={(e) => setSupply(Number(e.target.value) || 0)} className="w-40 bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1 text-right text-white font-bold outline-none" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <span className="text-emerald-200/50 block">Community Airdrops (2%)</span>
          <b className="text-emerald-400 text-sm">{Math.floor(creator4 * 0.5).toLocaleString()}</b>
        </div>
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <span className="text-emerald-200/50 block">KOL & Promo Giveaways (1%)</span>
          <b className="text-white text-sm">{Math.floor(creator4 * 0.25).toLocaleString()}</b>
        </div>
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <span className="text-emerald-200/50 block">Creator Reserve (1%)</span>
          <b className="text-emerald-300 text-sm">{Math.floor(creator4 * 0.25).toLocaleString()}</b>
        </div>
      </div>
    </div>
  );
}
