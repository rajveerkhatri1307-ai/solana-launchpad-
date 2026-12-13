"use client";

import React, { useState } from "react";
import { Calculator } from "lucide-react";

export default function ChartFooterBar({ coin }) {
  const [usdAmt, setUsdAmt] = useState("100");
  const nowPrice = Number(coin?.priceUsd || 0);
  const c24 = Number(coin?.priceChange?.h24 || 0);
  const c6 = (coin?.priceChange?.h6 == null ? null : Number(coin.priceChange.h6));
  const c1 = (coin?.priceChange?.h1 == null ? null : Number(coin.priceChange.h1));
  const c5m = (coin?.priceChange?.m5 == null ? null : Number(coin.priceChange.m5));
  const symbol = coin?.baseToken?.symbol || "CRYPTO";

  const estTokens =
    nowPrice > 0 && Number(usdAmt) > 0
      ? (Number(usdAmt) / nowPrice).toLocaleString("en-US", { maximumFractionDigits: 2 })
      : "—";

  const periods = [
    { label: "5M", val: c5m },
    { label: "1H", val: c1 },
    { label: "6H", val: c6 },
    { label: "24H", val: c24 },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div className="grid grid-cols-4 gap-1.5">
        {periods.map((p) => (
          <div key={p.label} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2 text-center">
            <span className="text-[10px] text-emerald-200/50 block">{p.label}</span>
            {p.val == null || !Number.isFinite(p.val) ? (
              <b className="text-emerald-200/40">—</b>
            ) : (
              <b className={p.val >= 0 ? "text-emerald-400" : "text-red-400"}>
                {p.val >= 0 ? "+" + p.val.toFixed(1) + "%" : p.val.toFixed(1) + "%"}
              </b>
            )}
          </div>
        ))}
      </div>

      <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-200/80">
          <Calculator className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Value: $</span>
          <input
            type="number"
            min="1"
            value={usdAmt}
            onChange={(e) => setUsdAmt(e.target.value)}
            className="w-16 bg-[#08130e] border border-emerald-800/70 rounded-lg px-2 py-1 text-white font-bold outline-none"
          />
          <span>=</span>
        </div>
        <b className="text-emerald-400 text-xs truncate">{estTokens} {symbol}</b>
      </div>
    </div>
  );
}
