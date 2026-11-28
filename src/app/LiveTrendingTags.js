"use client";

import React from "react";

const TAGS = [
  { label: "All Coins", query: "" },
  { label: "🤖 AI Agents", query: "ai" },
  { label: "🐸 Pepe", query: "pepe" },
  { label: "🐱 Cats", query: "cat" },
  { label: "🐶 Dogs", query: "dog" },
  { label: "⚡ Pump", query: "pump" },
];

export default function LiveTrendingTags({ currentSearch, onSelectTag }) {
  return (
    <div className="flex flex-wrap gap-2 mb-5 text-xs">
      {TAGS.map((t) => (
        <button
          key={t.label}
          onClick={() => onSelectTag(t.query)}
          className={`px-3 py-1.5 rounded-full font-bold border transition ${
            currentSearch.toLowerCase() === t.query
              ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
              : "bg-[#08130e] border-emerald-900/60 text-emerald-200/70 hover:border-emerald-600"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
