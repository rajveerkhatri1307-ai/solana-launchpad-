"use client";

import React from "react";
import { Receipt } from "lucide-react";

const ITEMS = [
  { label: "Base SPL Token Minting", cost: "0.02 SOL", note: "Creates token mint & delivers 100% supply" },
  { label: "Revoke Mint + Freeze Authorities", cost: "0.02 SOL", note: "0.01 SOL each for green safety checkmarks" },
  { label: "Solana On-Chain Metadata Rent", cost: "~0.015 SOL", note: "Paid directly to Solana network validators" },
  { label: "External Raydium CPMM Pool (Optional)", cost: "~0.15 SOL", note: "Paid on Raydium when opening public trading" },
];

export default function SolanaRentBreakdown() {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Receipt className="w-4 h-4" /> TRANSPARENT LAUNCH & NETWORK COST BREAKDOWN
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {ITEMS.map((it) => (
          <div key={it.label} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div>
              <b className="text-white block">{it.label}</b>
              <span className="text-[11px] text-emerald-200/60">{it.note}</span>
            </div>
            <span className="font-black text-emerald-400 shrink-0">{it.cost}</span>
          </div>
        ))}
      </div>
    </div>
  );
} 
