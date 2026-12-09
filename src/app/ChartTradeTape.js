"use client";

import React from "react";

export default function ChartTradeTape({ stats }) {
  if (!stats) return null;

  const buys = Number(stats.buys24 || 0);
  const sells = Number(stats.sells24 || 0);
  const totalTx = buys + sells;
  const buyPct = totalTx > 0 ? Math.round((buys / totalTx) * 100) : 50;

  const fmt = (n) => {
    const v = Number(n || 0);
    if (!v) return "$0";
    if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
    if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
    return "$" + v.toFixed(0);
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
      <div className="grid grid-cols-3 gap-2 text-center font-mono">
        <div className="bg-[#08130e] rounded-lg p-2">
          <div className="text-[9px] uppercase text-emerald-200/50">24H Volume</div>
          <div className="text-xs font-black text-white mt-0.5">{fmt(stats.vol24)}</div>
        </div>
        <div className="bg-[#08130e] rounded-lg p-2">
          <div className="text-[9px] uppercase text-emerald-200/50">Liquidity</div>
          <div className="text-xs font-black text-emerald-300 mt-0.5">{fmt(stats.liq)}</div>
        </div>
        <div className="bg-[#08130e] rounded-lg p-2">
          <div className="text-[9px] uppercase text-emerald-200/50">24H Trades</div>
          <div className="text-xs font-black text-white mt-0.5">{totalTx.toLocaleString("en-US")}</div>
        </div>
      </div>

      {totalTx > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono font-bold">
            <span className="text-emerald-400">BUYS: {buys.toLocaleString("en-US")} ({buyPct}%)</span>
            <span className="text-red-400">SELLS: {sells.toLocaleString("en-US")} ({100 - buyPct}%)</span>
          </div>
          <div className="w-full h-1.5 bg-red-500/40 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${buyPct}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
