"use client";

import React from "react";
import { Flame, Sparkles, ShieldCheck } from "lucide-react";

export default function LiveTicker({ coins, onSelectCoin }) {
  const tickerItems = coins.slice(0, 8);

  return (
    <div className="bg-[#05120c] border-b border-emerald-900/60 px-4 py-2 overflow-hidden">
      <div className="max-w-7xl mx-auto flex items-center gap-3 overflow-x-auto no-scrollbar text-xs">
        <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-1 rounded-lg font-black shrink-0 animate-pulse">
          <Flame className="w-3.5 h-3.5 text-emerald-400" /> LIVE FEED
        </span>

        {tickerItems.length === 0 ? (
          <span className="text-emerald-200/60 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Non-Custodial Solana SPL Launchpad • Instant Mint & Authority Revoke
          </span>
        ) : (
          tickerItems.map((coin) => {
            const chg = coin.priceChange?.h24 || 0;
            return (
              <button
                key={coin.baseToken.address}
                onClick={() => onSelectCoin(coin)}
                className="inline-flex items-center gap-2 bg-[#0a1c13] hover:bg-emerald-950/80 border border-emerald-800/60 px-3 py-1 rounded-lg shrink-0 transition"
              >
                <Sparkles className="w-3 h-3 text-emerald-400" />
                <span className="font-bold text-white">${coin.baseToken.symbol}</span>
                <span className={chg >= 0 ? "text-emerald-400 font-extrabold" : "text-red-400 font-extrabold"}>
                  {chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
