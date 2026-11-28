"use client";

import React, { useState } from "react";
import { CheckSquare, Square, Trophy } from "lucide-react";

const TASKS = [
  "Square 512x512 high-contrast meme logo ready",
  "X (Twitter) & Telegram community links created",
  "Mint & Freeze Authorities checked to revoke at launch",
  "96% of supply planned for Raydium CPMM liquidity pool",
  "4% creator share reserved for marketing & community airdrops",
];

export default function SafetyChecklist() {
  const [checked, setChecked] = useState(new Array());
  const toggle = (i) => setChecked((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center justify-between mb-3">
        <span className="text-emerald-400 font-black text-sm flex items-center gap-1.5"><Trophy className="w-4 h-4 text-yellow-400" /> VIRAL COIN LAUNCH CHECKLIST</span>
        <span className="text-xs font-bold text-emerald-300">{checked.length}/{TASKS.length} Ready</span>
      </div>
      <div className="space-y-2 text-xs">
        {TASKS.map((t, i) => (
          <button key={i} onClick={() => toggle(i)} className="w-full flex items-center gap-2.5 bg-[#040a07] border border-emerald-900/50 hover:border-emerald-500/50 p-3 rounded-xl text-left">
            {checked.includes(i) ? <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" /> : <Square className="w-4 h-4 text-emerald-700 shrink-0" />}
            <span className={checked.includes(i) ? "line-through text-emerald-200/50" : "text-white font-semibold"}>{t}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
