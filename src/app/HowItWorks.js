"use client";

import React, { useState } from "react";
import { Coins, ShieldCheck, ExternalLink } from "lucide-react";

const STEPS = [
  {
    id: 0,
    title: "1. Mint SPL Token",
    badge: "10 Seconds",
    desc: "Upload your coin logo, name, and ticker. 100% of your token supply mints straight to your Phantom wallet in one non-custodial transaction.",
  },
  {
    id: 1,
    title: "2. Revoke Authorities",
    badge: "100% Safe Badge",
    desc: "Automatically revoke Mint & Freeze authorities so buyers see on Solscan that no extra tokens can ever be printed and wallets cannot be frozen.",
  },
  {
    id: 2,
    title: "3. Open Raydium Pool",
    badge: "Live Trading",
    desc: "Copy your new Mint Address, open Raydium CPMM, pair 96% of your tokens with SOL, and watch your live chart and market cap appear worldwide.",
  },
];

export default function HowItWorks() {
  const [active, setActive] = useState(0);

  return (
    <div className="my-10 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <span className="text-sm font-black text-emerald-400 flex items-center gap-2">
          <Coins className="w-4 h-4" /> HOW TO LAUNCH & LIST YOUR COIN
        </span>
        <span className="text-[11px] text-emerald-200/60 flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Non-Custodial Software Utility
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        {STEPS.map((s) => (
          <button
            key={s.id}
            onClick={() => setActive(s.id)}
            className={`text-left p-4 rounded-xl border transition ${
              active === s.id
                ? "bg-emerald-500/15 border-emerald-400 text-white shadow-lg"
                : "bg-[#040a07] border-emerald-900/50 text-emerald-100/70 hover:border-emerald-700"
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-black text-xs text-emerald-400">{s.title}</span>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-bold">{s.badge}</span>
            </div>
            <p className="text-xs leading-relaxed text-emerald-100/80 mt-2">{s.desc}</p>
          </button>
        ))}
      </div>

      <div className="flex justify-end">
        <a href="https://raydium.io" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 hover:underline">
          Preview Raydium CPMM Pool Portal <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
