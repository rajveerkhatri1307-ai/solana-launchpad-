"use client";

import React, { useState } from "react";
import { Sparkles, Copy, Check } from "lucide-react";

export default function TokenBioGenerator() {
  const [name, setName] = useState("Royal Cat");
  const [ticker, setTicker] = useState("RCAT");
  const [vibe, setVibe] = useState("community-driven memecoin");
  const [copied, setCopied] = useState(false);

  const bio = `${name} ($${ticker}) is a 100% fair-launch ${vibe} on Solana. Mint & Freeze authorities permanently revoked, 96% liquidity deployed on Raydium CPMM, built for fast community momentum.`;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Sparkles className="w-4 h-4 text-yellow-400" /> INSTANT TOKEN DESCRIPTION & DEX BIO GENERATOR
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name" className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
        <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="Ticker" className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
        <input value={vibe} onChange={(e) => setVibe(e.target.value)} placeholder="Theme (e.g. AI agent)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
      </div>
      <p className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-emerald-100/85 mb-3">{bio}</p>
      <button onClick={() => { navigator.clipboard.writeText(bio); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="inline-flex items-center gap-1.5 bg-emerald-500 text-black font-black px-4 py-2 rounded-xl">
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Bio Copied!" : "Copy Token Bio"}
      </button>
    </div>
  );
} 
