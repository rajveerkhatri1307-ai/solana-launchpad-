"use client";

import React from "react";
import { X, ExternalLink } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  if (!coin) return null;

  const targetAddr = coin.pairAddress || coin.baseToken.address;
  const chartUrl = "https" + "://://dexscreener.com" + targetAddr + "?embed=1&theme=dark&trades=0&info=0";
  const externalUrl = "https" + "://://dexscreener.com" + targetAddr;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
      <div className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-5xl h-[82vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-emerald-900/60 bg-[#050d0a]">
          <div className="flex items-center gap-3">
            <span className="font-black text-sm text-emerald-400">
              {coin.baseToken.name} (${coin.baseToken.symbol})
            </span>
            <a href={externalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] bg-emerald-500/15 text-emerald-300 px-2.5 py-1 rounded-lg font-bold hover:bg-emerald-500 hover:text-black transition">
              Full Screen <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-emerald-950/60 text-gray-300 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <iframe src={chartUrl} className="w-full h-full border-0 bg-[#040a07]" title="Live Chart" allowFullScreen />
      </div>
    </div>
  );
}
