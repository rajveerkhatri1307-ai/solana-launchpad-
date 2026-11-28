"use client";

import React from "react";
import { ExternalLink, Globe } from "lucide-react";

const LINKS = [
  { name: "DexScreener Solana", url: "https://" + "://dexscreener.com" },
  { name: "Solscan Block Explorer", url: "https://" + "solscan.io" },
  { name: "Raydium CPMM Pools", url: "https://" + "raydium.io/liquidity/create-pool/" },
  { name: "Birdeye Solana Analytics", url: "https://" + "birdeye.so/?chain=solana" },
];

export default function ExternalDexLinks() {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Globe className="w-4 h-4" /> VERIFIED SOLANA ECOSYSTEM PORTALS
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
        {LINKS.map((l) => (
          <a key={l.name} href={l.url} target="_blank" rel="noreferrer" className="flex items-center justify-between bg-[#040a07] hover:bg-emerald-950 border border-emerald-900/60 px-4 py-3 rounded-xl font-bold text-emerald-200 transition">
            <span>{l.name}</span>
            <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
          </a>
        ))}
      </div>
    </div>
  );
} 
