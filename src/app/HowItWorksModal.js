"use client";

import React from "react";
import { X, Sparkles, ShieldCheck, Rocket, Crown } from "lucide-react";

export default function HowItWorksModal({ open, onClose, onOpenCreate }) {
  if (!open) return null;

  const steps = [
    {
      icon: Sparkles,
      title: "1. Design & Pin Metadata (10 Seconds)",
      desc: "Pick your token Name, $TICKER, and upload or AI-generate a logo. Metadata is permanently pinned on IPFS.",
    },
    {
      icon: ShieldCheck,
      title: "2. Mint 1B Supply for 0.01 SOL Flat",
      desc: "All 1,000,000,000 tokens land 100% in your self-custody wallet with Mint & Freeze authorities revoked automatically.",
    },
    {
      icon: Crown,
      title: "3. Manage & Claim Spotlight",
      desc: "Use free Burn, Airdrop, Safety Scanner & SOL Rent Reclaimer tools in 'Tools', or crown your coin King of the Hill for 24h (in the launch form or My Coins).",
    },
  ];

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <Rocket className="w-4 h-4 text-emerald-400" /> How CreateCrypto Works
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.title} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <p className="font-black text-white text-xs">{s.title}</p>
                  <p className="text-emerald-100/75 mt-0.5 leading-relaxed">{s.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-3 flex items-center justify-between text-[11px]">
          <span className="text-emerald-200/80">Platform Service Fee:</span>
          <b className="text-emerald-400 font-black">0.01 SOL Flat (Zero Sniper Curves)</b>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            if (onOpenCreate) onOpenCreate();
          }}
          className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-2.5 rounded-xl transition"
        >
          Launch Your Token Now (0.01 SOL)
        </button>
      </div>
    </div>
  );
}
