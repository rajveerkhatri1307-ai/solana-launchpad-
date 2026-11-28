"use client";

import React, { useEffect, useState } from "react";
import { Star, Plus, Trash2, LineChart } from "lucide-react";

export default function WatchlistBar({ coins, onChart }) {
  const [saved, setSaved] = useState(new Array());
  const [input, setInput] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem("pump_royal_watchlist");
      if (raw) setSaved(JSON.parse(raw));
    } catch {}
  }, new Array());

  const updateList = (next) => {
    setSaved(next);
    try { localStorage.setItem("pump_royal_watchlist", JSON.stringify(next)); } catch {}
  };

  const addMint = (e) => {
    e.preventDefault();
    const val = input.trim();
    if (!val || saved.includes(val)) return;
    updateList([val, ...saved].slice(0, 8));
    setInput("");
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <span className="text-emerald-400 font-black text-sm flex items-center gap-1.5">
          <Star className="w-4 h-4 text-yellow-400" /> YOUR SAVED COIN WATCHLIST ({saved.length}/8)
        </span>
        <form onSubmit={addMint} className="flex gap-2 text-xs">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Save Mint Address..." className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-1.5 text-white outline-none" />
          <button type="submit" className="flex items-center gap-1 bg-emerald-500 text-black font-black px-3 py-1.5 rounded-xl"><Plus className="w-3.5 h-3.5" /> Save</button>
        </form>
      </div>
      {saved.length === 0 ? (
        <p className="text-xs text-emerald-200/50">No saved tokens yet—paste any Mint Address above to track it anytime.</p>
      ) : (
        <div className="flex flex-wrap gap-2 text-xs">
          {saved.map((mint) => {
            const match = coins.find((c) => c.baseToken.address === mint);
            return (
              <div key={mint} className="inline-flex items-center gap-2 bg-[#040a07] border border-emerald-900/60 px-3 py-1.5 rounded-xl">
                <span className="font-bold text-white">{match ? "$" + match.baseToken.symbol : mint.slice(0, 5) + "..." + mint.slice(-4)}</span>
                <button onClick={() => onChart(match || { baseToken: { address: mint, name: "Token", symbol: mint.slice(0, 4) } })} className="text-emerald-400 hover:text-white"><LineChart className="w-3.5 h-3.5" /></button>
                <button onClick={() => updateList(saved.filter((x) => x !== mint))} className="text-red-400/70 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
