"use client";

import React, { useState } from "react";
import { Calculator, Rocket } from "lucide-react";

export default function TokenomicsSim({ onOpenCreate }) {
  const [solLiquidity, setSolLiquidity] = useState(2);
  const [creatorPct, setCreatorPct] = useState(4);

  const solPriceUsd = 185;
  const poolPct = 100 - creatorPct;
  const totalSupply = 1000000000;
  const poolTokens = (totalSupply * poolPct) / 100;
  const creatorTokens = (totalSupply * creatorPct) / 100;
  const startMarketCap = Math.round((solLiquidity * solPriceUsd) / (poolPct / 100));

  return (
    <div className="my-10 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 shadow-xl">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-4">
        <Calculator className="w-4 h-4" /> INTERACTIVE LAUNCH & MARKET CAP SIMULATOR
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
        <div className="space-y-4 text-xs">
          <div>
            <div className="flex justify-between font-bold mb-1">
              <span className="text-emerald-100/80">Initial Raydium SOL Liquidity:</span>
              <span className="text-emerald-400">{solLiquidity} SOL (~${solLiquidity * solPriceUsd})</span>
            </div>
            <input type="range" min="0.5" max="25" step="0.5" value={solLiquidity} onChange={(e) => setSolLiquidity(Number(e.target.value))} className="w-full accent-emerald-400 cursor-pointer" />
          </div>

          <div>
            <div className="flex justify-between font-bold mb-1">
              <span className="text-emerald-100/80">Creator Supply Kept (Like Pump.fun):</span>
              <span className="text-emerald-400">{creatorPct}% Kept / {poolPct}% Pool</span>
            </div>
            <input type="range" min="1" max="15" step="1" value={creatorPct} onChange={(e) => setCreatorPct(Number(e.target.value))} className="w-full accent-emerald-400 cursor-pointer" />
          </div>
        </div>

        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-4 space-y-2.5 text-xs">
          <div className="flex justify-between">
            <span className="text-emerald-200/60">Estimated Starting Market Cap:</span>
            <span className="font-black text-emerald-400 text-sm">${startMarketCap.toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-200/60">Deposit to Raydium ({poolPct}%):</span>
            <span className="font-bold text-white">{poolTokens.toLocaleString()} Tokens</span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-200/60">Your Wallet Share ({creatorPct}%):</span>
            <span className="font-bold text-emerald-300">{creatorTokens.toLocaleString()} Tokens</span>
          </div>
          <button onClick={onOpenCreate} className="w-full mt-2 flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black py-2.5 rounded-lg transition">
            <Rocket className="w-4 h-4" /> Launch With These Settings (0.04 SOL)
          </button>
        </div>
      </div>
    </div>
  );
}
