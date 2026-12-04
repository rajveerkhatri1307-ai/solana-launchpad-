"use client";

import React from "react";
import { Crown, Flame, BarChart2 } from "lucide-react";

export default function KingSpotlight({ allCoins = [], onChart }) {
  const list = Array.isArray(allCoins) ? allCoins.filter((c) => c && c.baseToken) : [];
  if (list.length === 0) return null;

  // Pick the hottest Solana runner (or top global gainer if Solana list is still syncing)
  const solCoins = list.filter((c) => (c.baseToken?.address || "").length >= 32);
  const pool = solCoins.length > 0 ? solCoins : list;
  const king = [...pool].sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))[0];

  if (!king) return null;

  const sym = king.baseToken?.symbol || "SOL";
  const name = king.baseToken?.name || sym;
  const h24 = Number(king.priceChange?.h24 || 0);
  const mc = Number(king.marketCap || king.fdv || 0);
  const vol = Number(king.volume?.h24 || 0);

  const fmtUsd = (n) =>
    !n ? "$12.5K" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;

  return (
    <div
      onClick={() => onChart && onChart(king)}
      className="bg-gradient-to-r from-[#0a1c14] via-[#0d261b] to-[#08130e] border border-yellow-500/40 hover:border-yellow-400 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer shadow-xl transition"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-11 h-11 rounded-xl bg-yellow-500/15 border border-yellow-400/50 flex items-center justify-center shrink-0 relative">
          {king.info?.imageUrl ? (
            <img src={king.info.imageUrl} alt={sym} className="w-full h-full object-cover rounded-xl" />
          ) : (
            <Crown className="w-6 h-6 text-yellow-400" />
          )}
          <span className="absolute -top-1.5 -right-1.5 bg-yellow-400 text-black text-[9px] font-black px-1.5 rounded-full">
            #1
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-yellow-400">
              <Crown className="w-3.5 h-3.5" /> King of the Hill
            </span>
            <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
              <Flame className="w-3 h-3" /> {h24 >= 0 ? `+${h24.toFixed(1)}%` : `${h24.toFixed(1)}%`}
            </span>
          </div>
          <h3 className="font-black text-sm text-white truncate mt-0.5">
            {name} <span className="text-emerald-400">(${sym})</span>
          </h3>
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-4 text-xs shrink-0">
        <div>
          <span className="text-[10px] text-emerald-200/55 block">Market Cap</span>
          <b className="text-white">{fmtUsd(mc)}</b>
        </div>
        <div>
          <span className="text-[10px] text-emerald-200/55 block">24h Vol</span>
          <b className="text-emerald-300">{fmtUsd(vol)}</b>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[11px] px-3 py-2 rounded-xl transition"
        >
          <BarChart2 className="w-3.5 h-3.5" /> Live Chart
        </button>
      </div>
    </div>
  );
}
