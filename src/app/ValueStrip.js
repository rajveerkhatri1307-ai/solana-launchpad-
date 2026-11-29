"use client";

import React from "react";
import { ShieldCheck, Coins, Zap } from "lucide-react";

export default function ValueStrip() {
  const items = [
    { icon: Zap, title: "0.01 SOL Flat Launch", desc: "10x–30x cheaper than competitors with IPFS logo hosting included." },
    { icon: Coins, title: "100% of 1B Supply Yours", desc: "All 1,000,000,000 tokens land straight in your wallet—zero sniper curves." },
    { icon: ShieldCheck, title: "Free Authority Revoke", desc: "Mint & Freeze revoked free, plus 1-click Meteora & Raydium pool links." },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
      {items.map((it) => (
        <div key={it.title} className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3.5 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <it.icon className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-black text-white">{it.title}</h3>
            <p className="text-[11px] text-emerald-100/70 mt-0.5 leading-snug">{it.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
} 
