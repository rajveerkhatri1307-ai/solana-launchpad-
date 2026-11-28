"use client";

import React from "react";
import { Radio, ExternalLink } from "lucide-react";

const STATUS_LINKS = [
  { name: "Solana Network Status", url: "https://" + "://solana.com" },
  { name: "SolanaFM Explorer", url: "https://" + "solana.fm" },
  { name: "Metaplex Token Docs", url: "https://" + "://metaplex.com" },
  { name: "Jupiter Token List", url: "https://" + "jup.ag" },
];

export default function SolanaNewsLinks() {
  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Radio className="w-4 h-4" /> LIVE SOLANA NETWORK & INFRASTRUCTURE MONITORS
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {STATUS_LINKS.map((s) => (
          <a key={s.name} href={s.url} target="_blank" rel="noreferrer" className="flex items-center justify-between bg-[#040a07] hover:bg-emerald-950 border border-emerald-900/60 px-3.5 py-2.5 rounded-xl font-bold text-emerald-200 transition">
            <span className="truncate">{s.name}</span>
            <ExternalLink className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </a>
        ))}
      </div>
    </div>
  );
} 
