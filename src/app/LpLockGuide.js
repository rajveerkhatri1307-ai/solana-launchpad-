"use client";

import React from "react";
import { Lock, ExternalLink } from "lucide-react";

export default function LpLockGuide() {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-1">
          <Lock className="w-4 h-4" /> PROVE 100% RUG-PROOF LIQUIDITY (LP LOCK / BURN)
        </div>
        <p className="text-xs text-emerald-100/75 max-w-2xl">
          After adding liquidity on Raydium CPMM, burn or lock your LP tokens so DexScreener and Photon display a green padlock badge on your coin.
        </p>
      </div>
      <div className="flex gap-2.5 shrink-0 text-xs">
        <a href={"https://" + "raydium.io/portfolio/"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2.5 rounded-xl">
          Raydium LP Lock <ExternalLink className="w-3.5 h-3.5" />
        </a>
        <a href={"https://" + "sol-incinerator.com"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-[#040a07] border border-emerald-700 text-emerald-300 font-bold px-4 py-2.5 rounded-xl">
          Burn LP Tokens <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
} 
