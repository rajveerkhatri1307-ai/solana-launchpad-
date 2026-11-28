"use client";

import React, { useState } from "react";
import { HelpCircle, ChevronDown } from "lucide-react";

const FAQS = [
  {
    q: "Where do my newly created tokens go?",
    a: "100% of your token supply is minted directly into your connected Phantom or Solflare wallet in the exact same transaction. Our platform never holds or custodies your tokens.",
  },
  {
    q: "How do people buy and trade my coin after I create it?",
    a: "Copy your new Mint Address, open Raydium CPMM (Standard Pool), and pair 96% of your tokens with SOL. Once the pool is live, anyone can trade your coin on Raydium, Jupiter, or Phantom.",
  },
  {
    q: "Why should I revoke Mint and Freeze authorities?",
    a: "Revoking Mint Authority proves nobody can print extra tokens later, and revoking Freeze Authority proves holders can always trade freely—giving your coin a green safety check on Solscan and DexScreener.",
  },
];

export default function FaqSection() {
  const [open, setOpen] = useState(0);

  return (
    <div className="my-10 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <HelpCircle className="w-4 h-4" /> FREQUENTLY ASKED QUESTIONS
      </div>
      <div className="space-y-2.5">
        {FAQS.map((item, idx) => (
          <div key={idx} className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden">
            <button
              onClick={() => setOpen(open === idx ? -1 : idx)}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left text-xs font-bold text-white hover:text-emerald-300"
            >
              <span>{item.q}</span>
              <ChevronDown className={`w-4 h-4 text-emerald-400 transition-transform ${open === idx ? "rotate-180" : ""}`} />
            </button>
            {open === idx && (
              <div className="px-4 pb-3.5 text-xs text-emerald-100/75 leading-relaxed border-t border-emerald-950/60 pt-2.5">
                {item.a}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
