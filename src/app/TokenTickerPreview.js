"use client";

import React, { useState } from "react";
import { Eye, ShieldCheck } from "lucide-react";

export default function TokenTickerPreview() {
  const [name, setName] = useState("Royal Doge");
  const [ticker, setTicker] = useState("RDOGE");

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Eye className="w-4 h-4" /> LIVE COIN CARD & TICKER PREVIEWER
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        <div className="space-y-2.5">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Test Coin Name" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
          <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="Test Ticker" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
        </div>
        <div className="bg-[#040a07] border-2 border-emerald-500/40 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black text-emerald-400 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> VERIFIED SPL PREVIEW</span>
            <b className="text-white text-base block mt-0.5">{name || "Your Coin"} (${ticker || "TICKER"})</b>
            <span className="text-emerald-200/60">1,000,000,000 Supply • 6 Decimals</span>
          </div>
          <span className="bg-emerald-500/20 text-emerald-300 font-black px-2.5 py-1 rounded-lg">+100%</span>
        </div>
      </div>
    </div>
  );
}
