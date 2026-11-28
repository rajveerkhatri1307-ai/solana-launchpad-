"use client";

import React, { useState } from "react";
import { Compass, ExternalLink } from "lucide-react";

export default function TokenModalQuickBuy() {
  const [mint, setMint] = useState("");
  const clean = mint.trim();

  const portals = clean
    ? [
        { name: "DexScreener Chart", url: "https://" + "://dexscreener.com" + clean },
        { name: "Solscan Holders", url: "https://" + "solscan.io/token/" + clean + "#holders" },
        { name: "Raydium Pools", url: "https://" + "raydium.io/liquidity-pools/?token=" + clean },
        { name: "Jupiter Info", url: "https://" + "jup.ag/tokens/" + clean },
      ]
    : [];

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Compass className="w-4 h-4" /> 1-CLICK EXTERNAL DEX & EXPLORER ROUTER
      </div>
      <input
        value={mint}
        onChange={(e) => setMint(e.target.value)}
        placeholder="Paste any Solana Token Mint Address to generate instant portal links..."
        className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none mb-3"
      />
      {portals.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {portals.map((p) => (
            <a key={p.name} href={p.url} target="_blank" rel="noreferrer" className="flex items-center justify-between bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 px-3.5 py-2.5 rounded-xl font-bold text-emerald-300 transition">
              <span>{p.name}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
