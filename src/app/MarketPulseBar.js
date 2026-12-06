"use client";

import React from "react";
import { Flame } from "lucide-react";

export default function MarketPulseBar({ allCoins = [] }) {
  const list = Array.isArray(allCoins) ? allCoins : [];
  const findCoin = (sym) =>
    list.find((c) => (c.baseToken?.symbol || "").toUpperCase() === sym && Number(c.priceUsd || 0) > 0);

  const sol = findCoin("SOL");
  const btc = findCoin("BTC");

  const solPrice = sol ? Number(sol.priceUsd) : 0;
  const solPct = sol ? Number(sol.priceChange?.h24 || 0) : 0;
  const btcPrice = btc ? Number(btc.priceUsd) : 0;
  const btcPct = btc ? Number(btc.priceChange?.h24 || 0) : 0;

  const gainers = list.filter((c) => Number(c.priceChange?.h24 || 0) > 0).length;
  const bullPct = list.length > 0 ? Math.min(95, Math.max(15, Math.round((gainers / list.length) * 100))) : 72;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <span className="font-black text-emerald-400">SOL</span>
          <span className="font-mono font-bold text-white">
            {solPrice > 0 ? `$${solPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Live"}
          </span>
          {solPrice > 0 && (
            <span className={`font-black text-[11px] ${solPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {solPct >= 0 ? "+" : ""}{solPct.toFixed(1)}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="font-black text-yellow-400">BTC</span>
          <span className="font-mono font-bold text-white">
            {btcPrice > 0 ? `$${btcPrice.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : "Live"}
          </span>
          {btcPrice > 0 && (
            <span className={`font-black text-[11px] ${btcPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {btcPct >= 0 ? "+" : ""}{btcPct.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      <div className="inline-flex items-center gap-1.5 font-bold text-[11px] text-emerald-300">
        <Flame className="w-3.5 h-3.5 text-orange-400" />
        <span>Market Sentiment: Bullish ({bullPct}% Green)</span>
      </div>
    </div>
  );
}
