"use client";

import React, { useState } from "react";
import { Calculator, Coins } from "lucide-react";
import FaqAndWhySection from "./FaqAndWhySection";

export default function CalculatorsTab() {
  const [buySol, setBuySol] = useState("2");
  const [solPrice, setSolPrice] = useState("75");
  const [entryMc, setEntryMc] = useState("25000");
  const [exitMc, setExitMc] = useState("250000");

  const investedUsd = (Number(buySol) || 0) * (Number(solPrice) || 75);
  const ratio = (Number(entryMc) || 0) > 0 ? (Number(exitMc) || 0) / Number(entryMc) : 0;
  const payoutUsd = investedUsd * ratio;
  const netProfit = payoutUsd - investedUsd;

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
        <h2 className="font-black text-sm text-white flex items-center gap-1.5">
          <Calculator className="w-4 h-4 text-emerald-400" /> Trade ROI &amp; Profit Simulator
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <span className="text-[10px] text-emerald-200/60">Buy Amount (SOL)</span>
            <input type="number" step="any" value={buySol} onChange={(e) => setBuySol(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-2.5 py-2 text-white font-bold outline-none mt-1" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">SOL Price ($)</span>
            <input type="number" value={solPrice} onChange={(e) => setSolPrice(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-2.5 py-2 text-white font-bold outline-none mt-1" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">Entry MCap ($)</span>
            <input type="number" value={entryMc} onChange={(e) => setEntryMc(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-2.5 py-2 text-white font-bold outline-none mt-1" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">Exit MCap ($)</span>
            <input type="number" value={exitMc} onChange={(e) => setExitMc(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-2.5 py-2 text-white font-bold outline-none mt-1" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-center">
          <div>
            <span className="text-[10px] text-emerald-200/50 block">Invested</span>
            <b className="text-white text-sm">${investedUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b>
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/50 block">Exit Value ({ratio.toFixed(1)}x)</span>
            <b className="text-emerald-400 text-sm">${payoutUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b>
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/50 block">Net Profit</span>
            <b className={`text-sm ${netProfit >= 0 ? "text-yellow-400" : "text-red-400"}`}>
              {netProfit >= 0 ? "+" : ""}${netProfit.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </b>
          </div>
        </div>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 flex items-center gap-2 text-emerald-200/80">
        <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
        <span><b>MCap Multiplier</b> &amp; <b>Liquidity-to-MCap Health</b> are now inside your <b>24 Pro Tools</b> suite.</span>
      </div>

      <FaqAndWhySection />
    </div>
  );
}
