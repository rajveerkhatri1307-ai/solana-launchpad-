"use client";

import React, { useState } from "react";
import { TrendingUp, ShieldCheck } from "lucide-react";

export default function SimulatorTools() {
  const [startMcap, setStartMcap] = useState(500);
  const [targetMcap, setTargetMcap] = useState(50000);
  const [myBagPct, setMyBagPct] = useState(4);

  const [liqUsd, setLiqUsd] = useState(1500);
  const [checkMcap, setCheckMcap] = useState(12000);

  const mult = startMcap > 0 ? (targetMcap / startMcap).toFixed(1) : "0";
  const bagValue = ((targetMcap * myBagPct) / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const targetPrice = (targetMcap / 1000000000).toFixed(7);

  const ratio = checkMcap > 0 ? (liqUsd / checkMcap) * 100 : 0;
  const health =
    ratio >= 15
      ? { label: "Healthy & Deep Liquidity", color: "text-emerald-400", tip: "Low slippage—whales can buy and sell smoothly." }
      : ratio >= 5
      ? { label: "Moderate Liquidity", color: "text-yellow-400", tip: "Normal for early memecoins—keep adding pool fees." }
      : { label: "Thin Liquidity (High Slippage)", color: "text-red-400", tip: "Large trades will cause sharp price swings." };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="font-black text-sm text-emerald-400 flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4" /> Market Cap Multiplier & Target Simulator
        </h3>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] text-emerald-200/60 block mb-1">Start MCap ($)</label>
            <input type="number" min="50" value={startMcap} onChange={(e) => setStartMcap(Number(e.target.value) || 0)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white font-bold outline-none" />
          </div>
          <div>
            <label className="text-[10px] text-emerald-200/60 block mb-1">Target MCap ($)</label>
            <input type="number" min="100" value={targetMcap} onChange={(e) => setTargetMcap(Number(e.target.value) || 0)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white font-bold outline-none" />
          </div>
          <div>
            <label className="text-[10px] text-emerald-200/60 block mb-1">Your Bag (%)</label>
            <input type="number" min="0.1" max="100" step="0.5" value={myBagPct} onChange={(e) => setMyBagPct(Number(e.target.value) || 0)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white font-bold outline-none" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-center">
          <div><span className="text-[10px] text-emerald-200/50 block">Multiplier</span><b className="text-sm text-emerald-400">{mult}x</b></div>
          <div><span className="text-[10px] text-emerald-200/50 block">Token Price</span><b className="text-sm text-white">${targetPrice}</b></div>
          <div><span className="text-[10px] text-emerald-200/50 block">Your Bag Value</span><b className="text-sm text-yellow-400">${bagValue}</b></div>
        </div>
      </div>

      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="font-black text-sm text-emerald-400 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" /> Liquidity-to-Market-Cap Health Checker
        </h3>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] text-emerald-200/60 block mb-1">Pool Liquidity ($ USD)</label>
            <input type="number" min="0" value={liqUsd} onChange={(e) => setLiqUsd(Number(e.target.value) || 0)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white font-bold outline-none" />
          </div>
          <div>
            <label className="text-[10px] text-emerald-200/60 block mb-1">Current Market Cap ($ USD)</label>
            <input type="number" min="1" value={checkMcap} onChange={(e) => setCheckMcap(Number(e.target.value) || 0)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white font-bold outline-none" />
          </div>
        </div>
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] text-emerald-200/50 block">Liquidity Ratio: <b className="text-white">{ratio.toFixed(1)}%</b></span>
            <p className={`font-black text-xs mt-0.5 ${health.color}`}>{health.label}</p>
            <p className="text-[11px] text-emerald-100/70 mt-0.5">{health.tip}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
