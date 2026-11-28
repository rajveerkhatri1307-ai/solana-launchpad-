"use client";

import React from "react";
import { Megaphone } from "lucide-react";

export default function CreatorSupportBanner() {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-2">
        <Megaphone className="w-4 h-4" /> 3 GOLDEN RULES FOR A VIRAL SOLANA LAUNCH
      </div>
      <p className="text-emerald-100/75 leading-relaxed">
        1. Always revoke both Mint & Freeze authorities at creation. 2. Put 95%–97% of your tokens into Raydium CPMM and keep only 3%–5% in your wallet. 3. Pin your Solscan verification link and X handle in your Telegram group before sharing your Mint Address.
      </p>
    </div>
  );
} 
