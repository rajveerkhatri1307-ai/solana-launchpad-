"use client";

import React from "react";
import { LineChart } from "lucide-react";

export default function CoinTable({ list, formatMoney, onChart }) {
  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-x-auto touch-pan-x">
      <table className="w-full text-left border-collapse text-xs min-w-[600px]">
        <thead>
          <tr className="border-b border-emerald-900/60 text-[10px] uppercase text-emerald-200/60 bg-[#050d0a]">
            <th className="py-2.5 px-3 sticky left-0 z-10 bg-[#050d0a]">Coin</th>
            <th className="py-2.5 px-2">Price</th>
            <th className="py-2.5 px-2">1H %</th>
            <th className="py-2.5 px-2">24H %</th>
            <th className="py-2.5 px-2">MCap</th>
            <th className="py-2.5 px-2">24H Vol</th>
            <th className="py-2.5 px-2">Liquidity</th>
            <th className="py-2.5 px-3 text-right">Chart</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-emerald-950/80">
          {list.map((coin) => {
            const h1 = coin.priceChange?.h1 || 0;
            const h24 = coin.priceChange?.h24 || 0;
            const sym = coin.baseToken?.symbol || "COIN";
            return (
              <tr
                key={coin.baseToken.address}
                onClick={() => onChart && onChart(coin)}
                className="hover:bg-emerald-950/40 active:bg-emerald-950/60 cursor-pointer transition"
              >
                <td className="py-2 px-3 sticky left-0 z-10 bg-[#08130e]">
                  <div className="flex items-center gap-2">
                    {coin.info?.imageUrl ? (
                      <img
                        src={coin.info.imageUrl}
                        alt={sym}
                        onError={(e) => { e.currentTarget.style.display = "none"; }}
                        className="w-7 h-7 rounded-lg object-cover border border-emerald-500/30 shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center font-black text-emerald-400 text-[10px] shrink-0">
                        {sym.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 max-w-[115px] sm:max-w-[150px]">
                      <p className="font-black text-white truncate">{coin.baseToken.name}</p>
                      <span className="text-[10px] font-bold text-emerald-400">${sym}</span>
                    </div>
                  </div>
                </td>
                <td className="py-2 px-2 font-bold text-white whitespace-nowrap">
                  {coin.priceUsd ? "$" + (Number(coin.priceUsd) >= 1 ? Number(coin.priceUsd).toFixed(2) : Number(coin.priceUsd).toFixed(6)) : "—"}
                </td>
                <td className={`py-2 px-2 font-bold whitespace-nowrap ${h1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {h1 >= 0 ? "+" + h1.toFixed(1) + "%" : h1.toFixed(1) + "%"}
                </td>
                <td className={`py-2 px-2 font-black whitespace-nowrap ${h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {h24 >= 0 ? "+" + h24.toFixed(1) + "%" : h24.toFixed(1) + "%"}
                </td>
                <td className="py-2 px-2 font-bold text-white whitespace-nowrap">{formatMoney(coin.marketCap || coin.fdv)}</td>
                <td className="py-2 px-2 font-bold text-emerald-300 whitespace-nowrap">{formatMoney(coin.volume?.h24)}</td>
                <td className="py-2 px-2 text-emerald-100/80 whitespace-nowrap">{formatMoney(coin.liquidity?.usd)}</td>
                <td className="py-2 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onChart && onChart(coin); }}
                    className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[10px] px-2.5 py-1.5 rounded-md"
                  >
                    <LineChart className="w-3 h-3" /> Chart
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
