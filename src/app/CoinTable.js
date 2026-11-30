"use client";

import React from "react";
import { LineChart, ExternalLink } from "lucide-react";

export default function CoinTable({ list, formatMoney, onChart }) {
  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-x-auto touch-pan-x">
      <table className="w-full text-left border-collapse text-xs min-w-[640px]">
        <thead>
          <tr className="border-b border-emerald-900/60 text-[10px] uppercase text-emerald-200/60 bg-[#050d0a]">
            <th className="py-2.5 px-3 sticky left-0 z-10 bg-[#050d0a]">Coin</th>
            <th className="py-2.5 px-2">Price</th>
            <th className="py-2.5 px-2">1H %</th>
            <th className="py-2.5 px-2">24H %</th>
            <th className="py-2.5 px-2">MCap</th>
            <th className="py-2.5 px-2">24H Vol</th>
            <th className="py-2.5 px-2">Liquidity</th>
            <th className="py-2.5 px-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-emerald-950/80">
          {list.map((coin) => {
            const h1 = coin.priceChange?.h1 || 0;
            const h24 = coin.priceChange?.h24 || 0;
            return (
              <tr
                key={coin.baseToken.address}
                onClick={() => onChart && onChart(coin)}
                className="hover:bg-emerald-950/40 active:bg-emerald-950/60 cursor-pointer transition"
              >
                <td className="py-2 px-3 sticky left-0 z-10 bg-[#08130e]">
                  <div className="flex items-center gap-2">
                    <img
                      src={coin.info?.imageUrl || "https://placehold.co" + (coin.baseToken?.symbol || "SOL").slice(0, 3)}
                      alt={coin.baseToken.symbol}
                      className="w-7 h-7 rounded-lg object-cover border border-emerald-500/30 shrink-0"
                    />
                    <div className="min-w-0 max-w-[115px] sm:max-w-[150px]">
                      <p className="font-black text-white truncate">{coin.baseToken.name}</p>
                      <span className="text-[10px] font-bold text-emerald-400">${coin.baseToken.symbol}</span>
                    </div>
                  </div>
                </td>
                <td className="py-2 px-2 font-bold text-white whitespace-nowrap">
                  {coin.priceUsd ? "$" + Number(coin.priceUsd).toFixed(6) : "—"}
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
                <td className="py-2 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChart && onChart(coin)}
                      className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[10px] px-2.5 py-1.5 rounded-md"
                    >
                      <LineChart className="w-3 h-3" /> Chart
                    </button>
                    <a
                      href={"https://solscan.io" + coin.baseToken.address}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 bg-[#040a07] border border-emerald-800/60 text-emerald-300 font-bold text-[10px] px-2 py-1.5 rounded-md"
                    >
                      Scan <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
