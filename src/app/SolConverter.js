"use client";

import React, { useState } from "react";
import { ArrowLeftRight } from "lucide-react";

export default function SolConverter() {
  const [solAmt, setSolAmt] = useState("0.04");
  const solUsd = 185;
  const usdInr = 85;
  const num = Number(solAmt) || 0;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <ArrowLeftRight className="w-4 h-4" /> LAUNCH BUDGET CONVERTER (SOL ↔ USD ↔ INR)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Amount in SOL</span>
          <input type="number" step="0.01" value={solAmt} onChange={(e) => setSolAmt(e.target.value)} className="w-full bg-transparent text-white font-black text-base outline-none" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Estimated USD</span>
          <b className="text-emerald-400 text-base">${(num * solUsd).toFixed(2)}</b>
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3">
          <span className="text-emerald-200/50 block mb-1">Estimated INR (₹)</span>
          <b className="text-white text-base">₹{Math.round(num * solUsd * usdInr).toLocaleString("en-IN")}</b>
        </div>
      </div>
    </div>
  );
}
