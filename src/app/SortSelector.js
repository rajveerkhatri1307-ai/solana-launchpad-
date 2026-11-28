"use client";

import React from "react";
import { ArrowUpDown } from "lucide-react";

export default function SortSelector({ sortBy, setSortBy }) {
  return (
    <div className="inline-flex items-center gap-2 bg-[#08130e] border border-emerald-900/70 rounded-xl px-3 py-2 text-xs">
      <ArrowUpDown className="w-3.5 h-3.5 text-emerald-400" />
      <select
        value={sortBy}
        onChange={(e) => setSortBy(e.target.value)}
        className="bg-transparent text-emerald-100 font-bold outline-none cursor-pointer"
      >
        <option value="default" className="bg-[#040a07]">Default Feed</option>
        <option value="mcap" className="bg-[#040a07]">Highest Market Cap</option>
        <option value="vol" className="bg-[#040a07]">Highest 24h Volume</option>
        <option value="gainers" className="bg-[#040a07]">Top 24h % Gainers</option>
      </select>
    </div>
  );
} 
