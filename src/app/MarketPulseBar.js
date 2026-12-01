"use client";

import React from "react";
import { Flame, TrendingUp } from "lucide-react";

export default function MarketPulseBar({ allCoins, onSelectCoin }) {
  if (!Array.isArray(allCoins) || allCoins.length === 0) return null;

  const findSym = (sym) =>
    allCoins.find((c) => (c.baseToken?.symbol || "").toUpperCase() === sym);

  const sol = findSym("SOL");
  const btc = findSym("BTC");
  const greenCount = allCoins.filter((c) => (c.priceChange?.h24 || 0) >= 0).length;
  const greenPct = Math.round((greenCount / allCoins.length) * 100);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050d0a] border border-emerald-900/60 rounded-xl px-3 py-2 mb-3 text-[11px]">
      <div className="flex flex-wrap items-center gap-3">
        {sol && (
          <button
            type="button"
            onClick={() => onSelectCoin && onSelectCoin(sol)}
            className="inline-flex items-center gap-1.5 text-emerald-100/80 hover:text-white font-bold"
          >
            <span className="text-emerald-400 font-black">SOL</span>
            <b className="text-white">${Number(sol.priceUsd || 0).toFixed(2)}</b>
            <span className={(sol.priceChange?.h24 || 0) >= 0 ? "text-emerald-400" : "text-red-400"}>
              {(sol.priceChange?.h24 || 0) >= 0 ? "+" : ""}
              {Number(sol.priceChange?.h24 || 0).toFixed(1)}%
            </span>
          </button>
        )}

        {btc && (
          <button
            type="button"
            onClick={() => onSelectCoin && onSelectCoin(btc)}
            className="inline-flex items-center gap-1.5 text-emerald-100/80 hover:text-white font-bold"
          >
            <span className="text-yellow-400 font-black">BTC</span>
            <b className="text-white">${Math.round(Number(btc.priceUsd || 0)).toLocaleString("en-US")}</b>
            <span className={(btc.priceChange?.h24 || 0) >= 0 ? "text-emerald-400" : "text-red-400"}>
              {(btc.priceChange?.h24 || 0) >= 0 ? "+" : ""}
              {Number(btc.priceChange?.h24 || 0).toFixed(1)}%
            </span>
          </button>
        )}
      </div>

      <div className="inline-flex items-center gap-2 font-bold">
        <span className="inline-flex items-center gap-1 text-emerald-300">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          Market Sentiment:{" "}
          <b className={greenPct >= 50 ? "text-emerald-400" : "text-red-400"}>
            {greenPct >= 55 ? "Bullish" : greenPct >= 45 ? "Neutral" : "Bearish"} ({greenPct}% Green)
          </b>
        </span>
        <Flame className="w-3.5 h-3.5 text-yellow-400 hidden sm:inline" />
      </div>
    </div>
  );
}
