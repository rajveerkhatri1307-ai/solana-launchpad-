"use client";

import React from "react";
import { Sparkles } from "lucide-react";

const PRESETS = [
  { name: "Pump Standard", supply: "1,000,000,000", decimals: "6 Decimals", note: "Most popular memecoin format on Raydium & DexScreener." },
  { name: "Scarce Supply", supply: "100,000,000", decimals: "6 Decimals", note: "Higher per-token price look for utility & AI agents." },
  { name: "Mega Community", supply: "10,000,000,000", decimals: "6 Decimals", note: "Ideal for large community airdrops & micro-tipping." },
];

export default function SupplyPresets({ onOpenCreate }) {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Sparkles className="w-4 h-4 text-yellow-400" /> RECOMMENDED TOKENOMICS TEMPLATES
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {PRESETS.map((p) => (
          <div key={p.name} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <b className="text-white text-sm block">{p.name}</b>
              <span className="text-emerald-400 font-black block mt-0.5">{p.supply} ({p.decimals})</span>
              <p className="text-emerald-200/65 mt-1.5">{p.note}</p>
            </div>
            <button onClick={onOpenCreate} className="w-full bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black font-bold py-2 rounded-lg transition">
              Use This Template
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
