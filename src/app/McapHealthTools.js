"use client";

import React, { useState } from "react";
import { TrendingUp, ShieldCheck } from "lucide-react";

export default function McapHealthTools() {
  const [startMc, setStartMc] = useState("20000");
  const [targetMc, setTargetMc] = useState("2000000");
  const [bagPct, setBagPct] = useState("0.1");

  const [checkLiq, setCheckLiq] = useState("15000");
  const [checkMc, setCheckMc] = useState("120000");

  const totalSupply = 1000000000;
  const sMc = Math.max(1, Number(startMc) || 20000);
  const tMc = Math.max(1, Number(targetMc) || 2000000);
  const mult = tMc / sMc;
  const targetPrice = tMc / totalSupply;
  const bagVal = tMc * ((Number(bagPct) || 0) / 100);

  const lRatio = (Number(checkMc) || 0) > 0 ? ((Number(checkLiq) || 0) / Number(checkMc)) * 100 : 0;
  const liqHealth =
    lRatio >= 20
      ? { label: "Healthy Institutional Pool", desc: "Strong depth—low slippage for buyers.", cls: "text-emerald-400" }
      : lRatio >= 8
      ? { label: "Moderate Liquidity", desc: "Normal for early memecoins—keep adding pool fees.", cls: "text-yellow-400" }
      : { label: "Thin / High-Risk Pool", desc: "High price impact—add LP before marketing.", cls: "text-red-400" };

  return (
    <>
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-emerald-400" /> 13. MCap Multiplier &amp; Target
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <span className="text-[10px] text-emerald-200/60">Start MCap ($)</span>
            <input type="number" value={startMc} onChange={(e) => setStartMc(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">Target MCap ($)</span>
            <input type="number" value={targetMc} onChange={(e) => setTargetMc(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">Your Bag (%)</span>
            <input type="number" step="any" value={bagPct} onChange={(e) => setBagPct(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
        </div>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px] grid grid-cols-3 gap-1 text-center">
          <div><span className="text-[9px] text-emerald-200/50 block">Multiplier</span><b className="text-emerald-400">{mult.toFixed(1)}x</b></div>
          <div><span className="text-[9px] text-emerald-200/50 block">Token Price</span><b className="text-white">${targetPrice.toFixed(7)}</b></div>
          <div><span className="text-[9px] text-emerald-200/50 block">Bag Value</span><b className="text-yellow-400">${bagVal.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b></div>
        </div>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-yellow-400" /> 14. Liquidity-to-MCap Health
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[10px] text-emerald-200/60">Pool Liquidity ($ USD)</span>
            <input type="number" value={checkLiq} onChange={(e) => setCheckLiq(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">Current MCap ($ USD)</span>
            <input type="number" value={checkMc} onChange={(e) => setCheckMc(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
        </div>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px]">
          <p>Liquidity Ratio: <b className={liqHealth.cls}>{lRatio.toFixed(1)}% ({liqHealth.label})</b></p>
          <p className="text-[10px] text-emerald-200/60">{liqHealth.desc}</p>
        </div>
      </div>
    </>
  );
}
