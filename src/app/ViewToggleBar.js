"use client";

import React from "react";
import { LayoutGrid, List } from "lucide-react";

export default function ViewToggleBar({ viewMode, setViewMode }) {
  return (
    <div className="inline-flex items-center bg-[#08130e] border border-emerald-900/70 rounded-xl p-1 text-xs">
      <button
        onClick={() => setViewMode("grid")}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
          viewMode === "grid" ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5" /> Cards
      </button>
      <button
        onClick={() => setViewMode("table")}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
          viewMode === "table" ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"
        }`}
      >
        <List className="w-3.5 h-3.5" /> Terminal
      </button>
    </div>
  );
} 
