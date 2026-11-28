"use client";

import React from "react";
import { X } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  if (!coin) return null;

  const mcap = coin.marketCap || coin.fdv;
  const formattedMcap = !mcap
    ? "—"
    : mcap >= 1000000
    ? "$" + (mcap / 1000000).toFixed(2) + "M"
    : mcap >= 1000
    ? "$" + (mcap / 1000).toFixed(1) + "K"
    : "$" + mcap.toFixed(0);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-4xl h-[78vh] flex flex-col overflow-hidden shadow-2xl shadow-emerald-950/50">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-emerald-900/60 bg-[#050d0a]">
          <div className="flex items-center gap-3">
            <span className="font-extrabold text-sm text-emerald-400">
              {coin.baseToken.name} (${coin.baseToken.symbol})
            </span>
            <span className="text-xs bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-bold">
              MCap: {formattedMcap}
            </span>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-emerald-400 transition">
            <X className="w-5 h-5" />
          </button>
        </div>
        <iframe
          src={"https://" + "://dexscreener.com" + coin.baseToken.address + "?embed=1&theme=dark&trades=0&info=0"}
          className="w-full h-full border-0"
          title="Live Solana Chart"
        />
      </div>
    </div>
  );
}
