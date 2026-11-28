"use client";

import React from "react";
import { Compass } from "lucide-react";

export default function KeyboardShortcutsBar({ activeSection, setActiveSection }) {
  const tabs = [
    { id: "market", label: "🔥 Live Market & Charts" },
    { id: "tools", label: "🛠️ On-Chain Creator Tools" },
    { id: "calculators", label: "📊 Simulators & Launch Guides" },
  ];

  return (
    <div className="mb-8 flex flex-wrap items-center gap-2 bg-[#07150f] border border-emerald-800/60 p-2 rounded-2xl">
      <span className="px-3 py-1.5 text-[11px] font-black text-emerald-400 flex items-center gap-1">
        <Compass className="w-3.5 h-3.5" /> WORKSPACE:
      </span>
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => setActiveSection(t.id)}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
            activeSection === t.id
              ? "bg-emerald-500 text-black shadow-md shadow-emerald-500/20"
              : "text-emerald-100/75 hover:bg-emerald-950/70"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
