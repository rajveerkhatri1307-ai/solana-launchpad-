"use client";

import React from "react";
import { CheckCircle2, Flame, Shield, HelpCircle } from "lucide-react";
import SimulatorTools from "./SimulatorTools";

const REASONS = [
  { title: "0.01 SOL Flat Fee", desc: "10x–30x cheaper than other SPL creators with permanent IPFS logo hosting included." },
  { title: "100% of 1B Supply Yours", desc: "All 1,000,000,000 tokens land directly in your wallet—zero bonding-curve sniper bots." },
  { title: "Free Authority Revocation", desc: "Mint & Freeze authorities revoked automatically for free + 1-click Meteora (~0.02 SOL) handoff." },
];

const CHECKLIST = [
  "Create a bold square logo (512×512) or use our 1-click Auto-Generate Logo inside the form",
  "Pick a short, memorable 3–6 letter ticker ($SYMBOL) and clear coin story",
  "Mint your 1B fixed-supply token on pump.royal (0.01 SOL) with Mint & Freeze revoked",
  "Pair 960,000,000 tokens (96%) + starting SOL on Meteora (~0.02 SOL) and keep 40,000,000 (4%)",
  "Share your Mint Address, Solscan proof, and X tweet immediately after pool creation",
];

const GOLDEN_RULES = [
  { num: "01", title: "Never Hold Over 5% Supply", desc: "Keep 4% (40M) and put 96% (960M) in Meteora so traders trust your holder distribution." },
  { num: "02", title: "Always Revoke Authorities", desc: "Revoked Mint & Freeze authorities prove you cannot print extra tokens or freeze wallets." },
  { num: "03", title: "Lock or Burn LP Tokens", desc: "Locking or burning your Meteora liquidity position signals long-term commitment to buyers." },
];

const FAQS = [
  { q: "How much does creating a coin cost?", a: "Our platform fee is just 0.01 SOL flat (plus ~0.015 SOL in mandatory Solana blockchain rent)." },
  { q: "Where do my tokens go after minting?", a: "100% of the 1,000,000,000 tokens go straight into your connected Phantom or Solflare wallet." },
  { q: "How do I make my coin tradeable?", a: "Copy your Mint Address from '💼 My Coins' and open a liquidity pool on Meteora (~0.02 SOL fee)." },
];

export default function CalculatorsTab() {
  return (
    <div className="space-y-6">
      <SimulatorTools />

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-5 space-y-3">
        <h3 className="font-black text-sm text-white flex items-center gap-1.5"><Shield className="w-4 h-4 text-emerald-400" /> Why Creators Choose pump.royal</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {REASONS.map((r) => (
            <div key={r.title} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
              <p className="font-black text-emerald-400">{r.title}</p>
              <p className="text-[11px] text-emerald-100/75 mt-1">{r.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-5 space-y-2.5">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-400" /> Viral Coin Launch Checklist</h3>
          {CHECKLIST.map((item, i) => (
            <div key={i} className="flex items-start gap-2 bg-[#040a07] border border-emerald-950 rounded-xl p-2.5 text-[11px] text-emerald-100/85">
              <span className="text-emerald-400 font-black">✓</span><span>{item}</span>
            </div>
          ))}
        </div>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-5 space-y-2.5">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5"><Flame className="w-4 h-4 text-yellow-400" /> 3 Golden Rules of Solana Launches</h3>
          {GOLDEN_RULES.map((g) => (
            <div key={g.num} className="bg-[#040a07] border border-emerald-950 rounded-xl p-3">
              <p className="font-black text-yellow-400 text-xs">Rule #{g.num}: {g.title}</p>
              <p className="text-[11px] text-emerald-100/75 mt-0.5">{g.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-5 space-y-2.5 text-xs">
        <h3 className="font-black text-sm text-white flex items-center gap-1.5"><HelpCircle className="w-4 h-4 text-emerald-400" /> Frequently Asked Questions (FAQs)</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {FAQS.map((f) => (
            <div key={f.q} className="bg-[#040a07] border border-emerald-950 rounded-xl p-3">
              <p className="font-black text-emerald-300">{f.q}</p>
              <p className="text-[11px] text-emerald-100/75 mt-1">{f.a}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
