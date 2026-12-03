"use client";

import React, { useState } from "react";
import { ShieldCheck, Zap, Sparkles, Lock, ChevronDown, CheckCircle2 } from "lucide-react";

const WHY_CARDS = [
  {
    title: "Flat 0.01 SOL Launch Fee",
    desc: "No hidden bonding curve taxes or revenue cuts. Keep 100% of your 1,000,000,000 token supply at creation.",
    icon: Zap,
  },
  {
    title: "100% Self-Custodial Security",
    desc: "We never touch your private keys or hold user funds. Mint & Freeze authorities are permanently revoked at genesis.",
    icon: ShieldCheck,
  },
  {
    title: "24 Pro Creator & Whale Tools",
    desc: "Scan top-10 whale concentration, burn supply, batch-airdrop to 12 wallets per tx, and reclaim locked SOL rent.",
    icon: Sparkles,
  },
  {
    title: "Institutional Live DEX Charts",
    desc: "Track 2,500+ Solana & global markets with real-time candlesticks, liquidity grades, and instant price alerts.",
    icon: Lock,
  },
];

const FAQS = [
  {
    q: "How much does it cost to create a Solana SPL token on pump.royal?",
    a: "It costs a flat 0.01 SOL platform fee plus ~0.017 SOL in standard Solana network rent (~0.03 SOL total in your wallet). There are zero hidden fees.",
  },
  {
    q: "Are Mint and Freeze authorities automatically revoked?",
    a: "Yes. Every token created on pump.royal permanently revokes both Mint Authority and Freeze Authority inside the exact same atomic transaction—protecting buyers from supply inflation or wallet freezes.",
  },
  {
    q: "How do I add liquidity so people can trade my new coin?",
    a: "Once your 1,000,000,000 tokens land in your wallet, you can pair them with SOL on Raydium or Meteora using our Initial LP & Market Cap Simulator inside the 24 Pro Tools suite.",
  },
  {
    q: "How does the 24 Pro Tools Pass work?",
    a: "You can preview all 24 tools for free and unlock unlimited access for 6 Months (0.015 SOL) or 1 Year (0.02 SOL) directly from your connected Solana wallet.",
  },
  {
    q: "Does pump.royal ever hold my funds or private keys?",
    a: "Never. pump.royal is a 100% non-custodial software interface—every transaction is constructed in your browser and signed directly inside Phantom, Solflare, or Backpack.",
  },
];

export default function FaqAndWhySection() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <section className="space-y-4 pt-2 text-xs">
      {/* Why Choose pump.royal */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-black text-sm text-white flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Why Choose pump.royal?
          </h2>
          <span className="text-[10px] font-bold text-emerald-400">Verified Non-Custodial Studio</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {WHY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <h3 className="font-black text-white text-xs">{card.title}</h3>
                <p className="text-[11px] text-emerald-100/70 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Frequently Asked Questions */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-2.5">
        <h2 className="font-black text-sm text-white">Frequently Asked Questions (FAQ)</h2>
        <div className="divide-y divide-emerald-950/80 border border-emerald-900/60 rounded-xl overflow-hidden bg-[#040a07]">
          {FAQS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-emerald-950/30 transition"
                >
                  <span className="font-bold text-white text-xs">{item.q}</span>
                  <ChevronDown className={`w-4 h-4 text-emerald-400 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="px-3.5 pb-3 text-[11px] text-emerald-100/75 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
