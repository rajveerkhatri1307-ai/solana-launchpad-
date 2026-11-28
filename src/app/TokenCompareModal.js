"use client";

import React, { useState } from "react";
import { ArrowLeftRight } from "lucide-react";

export default function TokenCompareModal({ coins, formatMoney }) {
  const [idxA, setIdxA] = useState(0);
  const [idxB, setIdxB] = useState(1);
  if (!coins || coins.length < 2) return null;

  const coinA = coins[idxA] || coins;
  const coinB = coins[idxB] || coins;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <ArrowLeftRight className="w-4 h-4" /> SIDE-BY-SIDE LIVE COIN COMPARATOR
      </div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <select value={idxA} onChange={(e) => setIdxA(Number(e.target.value))} className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white font-bold outline-none">
          {coins.slice(0, 15).map((c, i) => <option key={c.baseToken.address} value={i}>${c.baseToken.symbol} — {c.baseToken.name}</option>)}
        </select>
        <select value={idxB} onChange={(e) => setIdxB(Number(e.target.value))} className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white font-bold outline-none">
          {coins.slice(0, 15).map((c, i) => <option key={c.baseToken.address} value={i}>${c.baseToken.symbol} — {c.baseToken.name}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[coinA, coinB].map((c, i) => (
          <div key={i} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3.5 space-y-1">
            <b className="text-emerald-400 text-sm block">${c.baseToken.symbol}</b>
            <span className="block text-emerald-100/80">MCap: <b className="text-white">{formatMoney(c.marketCap || c.fdv)}</b></span>
            <span className="block text-emerald-100/80">24h Vol: <b className="text-white">{formatMoney(c.volume?.h24)}</b></span>
            <span className="block text-emerald-100/80">24h %: <b className={(c.priceChange?.h24 || 0) >= 0 ? "text-emerald-400" : "text-red-400"}>{(c.priceChange?.h24 || 0).toFixed(1)}%</b></span>
          </div>
        ))}
      </div>
    </div>
  );
}
