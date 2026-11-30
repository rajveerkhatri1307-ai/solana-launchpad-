"use client";

import React, { useState } from "react";
import { Calculator } from "lucide-react";

export default function CoinChartStats({ priceUsd, changes }) {
  const [solInput, setSolInput] = useState("1");
  const solPriceUsd = 180;
  const tokensForSol =
    priceUsd > 0 && Number(solInput) > 0
      ? Math.floor((Number(solInput) * solPriceUsd) / priceUsd).toLocaleString("en-US")
      : "—";

  const periods = [
    { label: "5M", val: changes.m5 },
    { label: "1H", val: changes.h1 },
    { label: "6H", val: changes.h6 },
    { label: "24H", val: changes.h24 },
  ];

  return (
    <div className="space-y-2.5 text-xs">
      <div className="grid grid-cols-4 gap-2">
        {periods.map((p) => {
          const up = p.val >= 0;
          return (
            <div key={p.label} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2 text-center">
              <span className="text-[10px] text-emerald-200/50 block">{p.label} Change</span>
              <b className={up ? "text-emerald-400" : "text-red-400"}>
                {up ? "+" + p.val.toFixed(1) + "%" : p.val.toFixed(1) + "%"}
              </b>
            </div>
          );
        })}
      </div>

      <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-200/80">
          <Calculator className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Quick Swap Estimate:</span>
          <input
            type="number"
            min="0.01"
            step="0.1"
            value={solInput}
            onChange={(e) => setSolInput(e.target.value)}
            className="w-14 bg-[#08130e] border border-emerald-800/70 rounded-lg px-2 py-1 text-white font-bold outline-none"
          />
          <span>SOL ≈</span>
        </div>
        <b className="text-emerald-400 text-xs">{tokensForSol} Tokens</b>
      </div>
    </div>
  );
}
