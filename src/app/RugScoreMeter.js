"use client";

import React, { useState } from "react";
import { ShieldAlert } from "lucide-react";

const CHECKS = [
  { id: "mint", label: "Mint Authority Revoked", pts: 30 },
  { id: "freeze", label: "Freeze Authority Revoked", pts: 30 },
  { id: "lp", label: "Raydium LP Tokens Burned / Locked", pts: 25 },
  { id: "whale", label: "Top Holder Owns Under 10%", pts: 15 },
];

export default function RugScoreMeter() {
  const [active, setActive] = useState(["mint", "freeze"]);
  const toggle = (id) => setActive((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const score = CHECKS.reduce((sum, c) => (active.includes(c.id) ? sum + c.pts : sum), 0);

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center justify-between mb-4">
        <span className="text-emerald-400 font-black text-sm flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> INTERACTIVE TOKEN SAFETY SCORE METER</span>
        <span className={`font-black px-3 py-1 rounded-full ${score >= 85 ? "bg-emerald-500/20 text-emerald-300" : score >= 50 ? "bg-yellow-500/20 text-yellow-300" : "bg-red-500/20 text-red-400"}`}>
          Score: {score}/100
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {CHECKS.map((c) => (
          <button key={c.id} onClick={() => toggle(c.id)} className={`p-3 rounded-xl border text-left font-bold flex justify-between ${active.includes(c.id) ? "bg-emerald-500/15 border-emerald-400 text-white" : "bg-[#040a07] border-emerald-900/60 text-emerald-200/60"}`}>
            <span>{c.label}</span>
            <span className="text-emerald-400">+{c.pts}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
