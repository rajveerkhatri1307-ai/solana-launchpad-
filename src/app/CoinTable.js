"use client";

import React from "react";
import { LineChart, Wallet, Users } from "lucide-react";

export default function CoinTable({ list, formatMoney, onChart, onWallet }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-[#08130e]/90 border border-emerald-900/60 text-xs">
      <table className="w-full text-left">
        <thead className="border-b border-emerald-900/60 text-[11px] uppercase text-emerald-200/50 bg-[#050d0a]">
          <tr>
            <th className="py-3 px-4">Token</th>
            <th className="py-3 px-4">Price</th>
            <th className="py-3 px-4">24h %</th>
            <th className="py-3 px-4">Market Cap</th>
            <th className="py-3 px-4">24h Vol</th>
            <th className="py-3 px-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-emerald-950/60">
          {list.map((c) => {
            const chg = c.priceChange?.h24 || 0;
            return (
              <tr key={c.baseToken.address} className="hover:bg-emerald-950/40 transition">
                <td className="py-3 px-4 font-bold text-white flex items-center gap-2.5">
                  <img src={c.info?.imageUrl || "https://placehold.co"} alt={c.baseToken.name} className="w-7 h-7 rounded-lg object-cover border border-emerald-800/60" />
                  <span>{c.baseToken.name} <b className="text-emerald-400">(${c.baseToken.symbol})</b></span>
                </td>
                <td className="py-3 px-4 text-emerald-100/80">${Number(c.priceUsd || 0).toFixed(6)}</td>
                <td className={`py-3 px-4 font-extrabold ${chg >= 0 ? "text-emerald-400" : "text-red-400"}`}>{chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}</td>
                <td className="py-3 px-4 font-bold text-emerald-300">{formatMoney(c.marketCap || c.fdv)}</td>
                <td className="py-3 px-4 text-emerald-100/70">{formatMoney(c.volume?.h24)}</td>
                <td className="py-3 px-4 text-right space-x-1.5">
                  <button onClick={() => onChart(c)} className="inline-flex items-center gap-1 bg-[#040a07] border border-emerald-800 px-2.5 py-1 rounded-lg text-emerald-300 font-bold"><LineChart className="w-3 h-3" /> Chart</button>
                  <a href={"https://" + "solscan.io/token/" + c.baseToken.address + "#holders"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 bg-[#040a07] border border-emerald-800 px-2.5 py-1 rounded-lg text-emerald-300 font-bold"><Users className="w-3 h-3" /></a>
                  <button onClick={() => onWallet(c)} className="inline-flex items-center gap-1 bg-emerald-500 text-black px-2.5 py-1 rounded-lg font-black"><Wallet className="w-3 h-3" /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
