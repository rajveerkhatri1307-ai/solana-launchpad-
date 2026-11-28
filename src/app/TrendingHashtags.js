"use client";

import React, { useState } from "react";
import { Share2, Copy, Check } from "lucide-react";

export default function TrendingHashtags() {
  const [ticker, setTicker] = useState("ROYAL");
  const [mint, setMint] = useState("");
  const [copied, setCopied] = useState(false);

  const postText = `$${ticker || "COIN"} is now LIVE on Solana!\n\n✅ 100% Mint Authority Revoked\n✅ 100% Freeze Authority Revoked\n✅ 96% Liquidity Pool / 4% Creator\n\nCA: ${mint || "PasteMintAddressHere"}\n\n#Solana #SOL #Memecoin`;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Share2 className="w-4 h-4" /> 1-CLICK VIRAL X / TELEGRAM LAUNCH ANNOUNCEMENT
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="Your Ticker (e.g. ROYAL)" className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2 text-white outline-none" />
        <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Your Token Mint Address..." className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2 text-white outline-none" />
      </div>
      <pre className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-emerald-100/85 whitespace-pre-wrap mb-3">{postText}</pre>
      <button onClick={() => { navigator.clipboard.writeText(postText); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="inline-flex items-center gap-1.5 bg-emerald-500 text-black font-black px-4 py-2 rounded-xl">
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Promo Post Copied!" : "Copy Announcement"}
      </button>
    </div>
  );
} 
