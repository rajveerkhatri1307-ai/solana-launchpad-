"use client";

import React from "react";
import { Crown, LineChart, Wallet, Users } from "lucide-react";

export default function KingSpotlight({ king, formatMoney, onChart, onWallet }) {
  if (!king || !king.baseToken) return null;
  const chg = king.priceChange?.h24 || 0;
  const solscanUrl = "https" + "://solscan.io/token/" + king.baseToken.address + "#holders";

  return (
    <div className="mb-8 rounded-2xl bg-gradient-to-r from-[#081710] via-[#0c271b] to-[#06120c] border-2 border-emerald-500/50 p-5 md:p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl shadow-emerald-950/60">
      <div className="flex items-center gap-4">
        <img
          src={king.info?.imageUrl || "https://placehold.co"}
          alt={king.baseToken.name}
          className="w-16 h-16 md:w-20 md:h-20 rounded-2xl object-cover border-2 border-emerald-400 shadow-lg"
        />
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300 bg-emerald-500/20 px-2.5 py-0.5 rounded-full mb-1.5">
            <Crown className="w-3.5 h-3.5 text-yellow-400" /> KING OF THE HILL
          </div>
          <h2 className="text-xl md:text-2xl font-black text-white">
            {king.baseToken.name} <span className="text-emerald-400/80 text-sm">(${king.baseToken.symbol})</span>
          </h2>
          <div className="flex flex-wrap gap-3 text-xs text-emerald-100/80 mt-1.5">
            <span>Price: <b className="text-white">${Number(king.priceUsd || 0).toFixed(6)}</b></span>
            <span>MCap: <b className="text-emerald-400">{formatMoney(king.marketCap || king.fdv)}</b></span>
            <span>Vol: <b className="text-white">{formatMoney(king.volume?.h24)}</b></span>
            <span className={chg >= 0 ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>
              {chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 w-full md:w-auto">
        <button onClick={() => onChart(king)} className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700/60 text-emerald-300 text-xs font-bold px-4 py-3 rounded-xl transition">
          <LineChart className="w-4 h-4" /> Chart
        </button>
        <a href={solscanUrl} target="_blank" rel="noreferrer" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700/60 text-emerald-300 text-xs font-bold px-4 py-3 rounded-xl transition">
          <Users className="w-4 h-4" /> Holders
        </a>
        <button onClick={() => onWallet(king)} className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black px-5 py-3 rounded-xl shadow-lg shadow-emerald-500/25 transition">
          <Wallet className="w-4 h-4" /> Wallet
        </button>
      </div>
    </div>
  );
}
