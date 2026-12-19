"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Wrench, Shield, Calculator, FlaskConical, Megaphone, Sparkles, Gauge, Wallet, LineChart, Hammer, Search, Star, X } from "lucide-react";
import ToolsGate from "./ToolsGate";
import CalculatorsTab from "./CalculatorsTab";
import OnChainTools from "./tools/OnChainTools";
import ScannerTools from "./tools/ScannerTools";
import PlannerTools from "./tools/PlannerTools";
import GrowthTools from "./tools/GrowthTools";
import AdvancedTools from "./tools/AdvancedTools";
import ProUtilityTools from "./tools/ProUtilityTools";
import WalletTools from "./tools/WalletTools";
import MarketIntelTools from "./tools/MarketIntelTools";
import UtilityTools from "./tools/UtilityTools";
import { TOOL_LABEL } from "./tools/toolCount";
import { ToolFilter } from "./tools/ui";

const FAV_KEY = "pumproyal_tool_favs_v1";

const TABS = [
  { id: "onchain", label: "Creator Actions (8)", icon: Wrench },
  { id: "scanners", label: "Scan & Audit (6)", icon: Shield },
  { id: "planners", label: "Calculators (7)", icon: Calculator },
  { id: "growth", label: "Launch Kit (6)", icon: Megaphone },
  { id: "advanced", label: "Advanced (12)", icon: Sparkles },
  { id: "pro", label: "Pro Utilities (8)", icon: Gauge },
  { id: "wallet", label: "Wallet (18)", icon: Wallet },
  { id: "intel", label: "Market Intel (18)", icon: LineChart },
  { id: "utils", label: "Calculators & Utilities (18)", icon: Hammer },
];

export default function ToolsTab({ initialCat = "onchain" }) {
  const [cat, setCat] = useState(initialCat);
  useEffect(() => setCat(initialCat), [initialCat]);
  const [query, setQuery] = useState("");
  const [favs, setFavs] = useState(() => new Set());
  useEffect(() => {
    try {
      setFavs(new Set(JSON.parse(localStorage.getItem(FAV_KEY) || "[]")));
    } catch {}
  }, []);
  const toggleFav = (n) =>
    setFavs((prev) => {
      const next = new Set(prev);
      next.has(n) ? next.delete(n) : next.add(n);
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  const onlyFavs = cat === "favs";
  const searching = query.trim().length > 0;
  const filter = useMemo(() => ({ query, onlyFavs, favs, toggleFav }), [query, onlyFavs, favs]);
  // Searching or Favourites: every category is shown and each card filters itself
  const show = (id) => searching || onlyFavs || cat === id;

  const nav = (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => { setCat("sims"); setQuery(""); }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition ${
                cat === "sims"
                  ? "bg-yellow-400 text-black shadow-md shadow-yellow-400/20"
                  : "bg-[#08130e] border border-yellow-400/40 text-yellow-200 hover:text-white"
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Simulators</span>
              <span className={`text-[9px] px-1 rounded ${cat === "sims" ? "bg-black/20" : "bg-yellow-400/15 text-yellow-300"}`}>FREE</span>
            </button>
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
            {TOOL_LABEL} Pro Tools
          </span>
          <div className="w-full flex flex-wrap items-center gap-2">
            <label className="flex-1 min-w-[200px] flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 focus-within:border-emerald-400 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-emerald-300 shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search all tools: holders, burn, airdrop, sniper, tax…"
                className="flex-1 min-w-0 bg-transparent text-sm text-white outline-none placeholder:text-emerald-200/35"
              />
              {searching && (
                <button type="button" onClick={() => setQuery("")} title="Clear search" className="text-emerald-200/60 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => setCat(onlyFavs ? "onchain" : "favs")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap ${onlyFavs ? "bg-amber-400 text-black" : "bg-[#08130e] border border-amber-400/40 text-amber-200 hover:text-white"}`}
            >
              <Star className="w-3.5 h-3.5" /> Favourites ({favs.size})
            </button>
          </div>
          {onlyFavs && favs.size === 0 && <p className="w-full text-[11px] text-emerald-200/55">Tap ☆ on any tool to keep it here.</p>}
        </div>
  );

  // Simulators are free: shown with the tools' tabs but outside the paid pass
  if (cat === "sims" && !searching) {
    return (
      <div className="space-y-3">
        {nav}
        <CalculatorsTab />
      </div>
    );
  }

  return (
    <ToolsGate nav={nav}>
      <ToolFilter.Provider value={filter}>
        <div className="space-y-3">
          {show("onchain") && <OnChainTools />}
          {show("scanners") && <ScannerTools />}
          {show("planners") && <PlannerTools />}
          {show("growth") && <GrowthTools />}
          {show("advanced") && <AdvancedTools />}
          {show("pro") && <ProUtilityTools />}
          {show("wallet") && <WalletTools />}
          {show("intel") && <MarketIntelTools />}
          {show("utils") && <UtilityTools />}
        </div>
      </ToolFilter.Provider>
    </ToolsGate>
  );
}
