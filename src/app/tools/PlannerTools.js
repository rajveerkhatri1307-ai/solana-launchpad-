"use client";

import React, { useState } from "react";
import { Droplets, PieChart, Activity, DollarSign, Fuel } from "lucide-react";

export default function PlannerTools() {
  const [lpSol, setLpSol] = useState("10");
  const [lpTokensPct, setLpTokensPct] = useState("80");
  const [solPrice, setSolPrice] = useState("75");

  const [poolUsd, setPoolUsd] = useState("15000");
  const [buyUsd, setBuyUsd] = useState("1000");

  const [airdropCount, setAirdropCount] = useState("250");

  const totalSupply = 1000000000;
  const lpTokens = (totalSupply * (Number(lpTokensPct) || 80)) / 100;
  const lpUsd = (Number(lpSol) || 0) * (Number(solPrice) || 75);
  const startPrice = lpTokens > 0 ? lpUsd / lpTokens : 0;
  const startMcap = startPrice * totalSupply;

  const pUsd = Math.max(100, Number(poolUsd) || 15000);
  const bUsd = Math.max(1, Number(buyUsd) || 1000);
  const priceImpact = (bUsd / (pUsd + bUsd)) * 100;

  const recipients = Math.max(1, Number(airdropCount) || 250);
  const estGasSol = (recipients * 0.00205).toFixed(3);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
      {/* 13. Raydium / Meteora Initial LP Price Simulator */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <Droplets className="w-4 h-4 text-emerald-400" /> 13. Initial LP & MCap Simulator
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <span className="text-[10px] text-emerald-200/60">SOL Added</span>
            <input type="number" value={lpSol} onChange={(e) => setLpSol(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">LP % Supply</span>
            <input type="number" value={lpTokensPct} onChange={(e) => setLpTokensPct(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">SOL ($)</span>
            <input type="number" value={solPrice} onChange={(e) => setSolPrice(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
        </div>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-0.5">
          <p>Start Price: <b className="text-emerald-400">${startPrice.toFixed(8)}</b></p>
          <p>Initial Market Cap: <b className="text-white">${startMcap.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b></p>
        </div>
      </div>

      {/* 14. AMM Slippage & Price Impact Estimator */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-yellow-400" /> 14. AMM Price Impact Estimator
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[10px] text-emerald-200/60">Pool Liquidity ($)</span>
            <input type="number" value={poolUsd} onChange={(e) => setPoolUsd(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/60">Buy Order ($)</span>
            <input type="number" value={buyUsd} onChange={(e) => setBuyUsd(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2 py-1 text-white font-bold outline-none" />
          </div>
        </div>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px]">
          <p>Est. Price Move: <b className={priceImpact > 10 ? "text-red-400" : "text-emerald-400"}>+{priceImpact.toFixed(2)}%</b></p>
        </div>
      </div>

      {/* 15. Airdrop Gas & ATA Rent Budgeter */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <Fuel className="w-4 h-4 text-emerald-400" /> 15. Airdrop Rent & Gas Budgeter
        </h3>
        <div>
          <span className="text-[10px] text-emerald-200/60">Target Recipient Wallets</span>
          <input type="number" value={airdropCount} onChange={(e) => setAirdropCount(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded px-2.5 py-1.5 text-white font-bold outline-none mt-1" />
        </div>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px]">
          <p>Max ATA Rent + Fees: <b className="text-yellow-400">~{estGasSol} SOL</b> ({Math.ceil(recipients / 12)} tx batches)</p>
        </div>
      </div>

      {/* 16. Recommended 1B Tokenomics Split */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-1.5">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <PieChart className="w-4 h-4 text-emerald-400" /> 16. Fair-Launch 1B Allocation
        </h3>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-1">
          <p>• Liquidity Pool (Burned): <b className="text-emerald-400">{lpTokens.toLocaleString("en-US")} ({lpTokensPct}%)</b></p>
          <p>• Marketing & Airdrops: <b className="text-white">{(totalSupply - lpTokens).toLocaleString("en-US")} ({Math.max(0, 100 - Number(lpTokensPct))}%)</b></p>
        </div>
      </div>

      {/* 17. Creator Launch Cost & Break-Even Summary */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-1.5">
        <h3 className="font-black text-white flex items-center gap-1.5">
          <DollarSign className="w-4 h-4 text-emerald-400" /> 17. Total Launch Budget Check
        </h3>
        <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-1">
          <p>• pump.royal Mint Fee: <b className="text-emerald-400">0.010 SOL</b></p>
          <p>• Solana Metadata Rent: <b className="text-white">~0.017 SOL</b></p>
          <p>• Total Needed to Mint: <b className="text-yellow-400">~0.030 SOL</b></p>
        </div>
      </div>
    </div>
  );
}
