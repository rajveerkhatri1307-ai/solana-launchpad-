"use client";

import React, { useEffect, useState } from "react";
import { X, ExternalLink, TrendingUp } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  const [poolId, setPoolId] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!coin) return;
    setLoading(true);
    setPoolId(null);

    const tokenAddr = coin.baseToken.address;
    const apiUrl = "https" + "://api." + "://geckoterminal.com" + tokenAddr + "/pools?page=1";

    fetch(apiUrl)
      .then((res) => res.json())
      .then((json) => {
        const topPool = json?.data?.at(0)?.attributes?.address;
        setPoolId(topPool || coin.pairAddress || null);
      })
      .catch(() => setPoolId(coin.pairAddress || null))
      .finally(() => setLoading(false));
  }, [coin]);

  if (!coin) return null;

  const targetAddr = poolId || coin.baseToken.address;
  const geckoEmbed = "https" + "://www." + "://geckoterminal.com" + targetAddr + "?embed=1&info=0&swaps=0&grayscale=0&light_chart=0";
  const dexUrl = "https" + "://://dexscreener.com" + targetAddr;
  const c24 = coin.priceChange?.h24 || 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
      <div className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-5xl h-[82vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-emerald-900/60 bg-[#050d0a]">
          <div className="flex items-center gap-3">
            <span className="font-black text-sm text-emerald-400">
              {coin.baseToken.name} (${coin.baseToken.symbol})
            </span>
            <span className={`text-xs font-black px-2 py-0.5 rounded-lg ${c24 >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-400"}`}>
              {c24 >= 0 ? "+" + c24.toFixed(1) + "%" : c24.toFixed(1) + "%"}
            </span>
            <a href={dexUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] bg-emerald-500/15 text-emerald-300 px-2.5 py-1 rounded-lg font-bold hover:bg-emerald-500 hover:text-black transition">
              Open External Chart <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-emerald-950/60 text-gray-300 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center text-emerald-400 font-bold text-xs animate-pulse">
            <TrendingUp className="w-4 h-4 mr-2" /> Locating Solana liquidity pool & loading live chart...
          </div>
        ) : poolId ? (
          <iframe src={geckoEmbed} className="w-full h-full border-0 bg-[#040a07]" title="Live Solana Chart" allow="clipboard-write" allowFullScreen />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3 text-xs">
            <p className="text-emerald-200/80 max-w-md">
              This pool is brand new and still indexing for embedded charts. Click below to view its live chart immediately:
            </p>
            <a href={dexUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-emerald-500 text-black font-black px-5 py-3 rounded-xl">
              Launch Full Live Chart <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
