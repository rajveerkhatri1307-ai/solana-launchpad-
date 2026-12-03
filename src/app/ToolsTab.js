"use client";

import React, { useState } from "react";
import { Wrench, Shield, Calculator, Megaphone } from "lucide-react";
import ToolsGate from "./ToolsGate";
import OnChainTools from "./tools/OnChainTools";
import ScannerTools from "./tools/ScannerTools";
import PlannerTools from "./tools/PlannerTools";
import GrowthTools from "./tools/GrowthTools";

const TABS = [
  { id: "onchain", label: "1. On-Chain SPL (6)", icon: Wrench },
  { id: "scanners", label: "2. Whale & Audit (6)", icon: Shield },
  { id: "planners", label: "3. LP & Math (7)", icon: Calculator },
  { id: "growth", label: "4. Launch & Logo Kit (5)", icon: Megaphone },
];

export default function ToolsTab() {
  const [cat, setCat] = useState("onchain");

  return (
    <ToolsGate>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = cat === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCat(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition ${
                    active
                      ? "bg-emerald-500 text-black shadow-md shadow-emerald-500/20"
                      : "bg-[#08130e] border border-emerald-900/60 text-emerald-200/75 hover:text-white"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          <span className="text-[11px] font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
            24 Pro Tools Unlocked
          </span>
        </div>

        {cat === "onchain" && <OnChainTools />}
        {cat === "scanners" && <ScannerTools />}
        {cat === "planners" && <PlannerTools />}
        {cat === "growth" && <GrowthTools />}
      </div>
    </ToolsGate>
  );
}
