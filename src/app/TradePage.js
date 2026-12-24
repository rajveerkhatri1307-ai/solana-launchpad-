"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeftRight, TrendingUp, Layers } from "lucide-react";
import TradeSpot from "./TradeSpot";

const Loading = ({ what }) => <p className="text-xs text-emerald-200/50 p-4">Loading {what}…</p>;
const LighterFutures = dynamic(() => import("./LighterFutures"), { ssr: false, loading: () => <Loading what="Lighter futures" /> });
const TradeOptions = dynamic(() => import("./TradeOptions"), { ssr: false, loading: () => <Loading what="options" /> });

// Trade: Spot (Jupiter / LI.FI), Futures (Lighter, 0% fees), Options (live options chain). Only the open tab is drawn.
const TABS = [
  { id: "spot", label: "Spot", icon: ArrowLeftRight, note: "Buy and sell any coin" },
  { id: "futures", label: "Futures", icon: TrendingUp, note: "Long or short with leverage" },
  { id: "options", label: "Options", icon: Layers, note: "Calls, puts and payoffs" },
];
const KEY = "pr_trade_tab";

export default function TradePage({ allCoins = [], onChart, watchlist = [], onToggleWatch }) {
  const [tab, setTabState] = useState("spot");
  useEffect(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      const fromLink = qs.get("trade") || (qs.get("hub") === "futures" ? "futures" : "");
      const saved = fromLink || localStorage.getItem(KEY);
      if (TABS.some((t) => t.id === saved)) setTabState(saved);
    } catch {}
  }, []);
  // "Open BTC futures" on a coin's page
  useEffect(() => {
    const want = () => {
      const w = window.__prOpenTrade;
      if (w && Date.now() - w.at < 15000 && TABS.some((t) => t.id === w.tab)) setTabState(w.tab);
    };
    want();
    window.addEventListener("pr:trade", want);
    return () => window.removeEventListener("pr:trade", want);
  }, []);
  const setTab = (id) => {
    setTabState(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };

  return (
    <div className="space-y-3">
      <div role="tablist" className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1.5 bg-[#08130e] border border-emerald-900/60 rounded-2xl shadow-xl">
        {TABS.map((t) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-1 sm:px-4 py-2 sm:py-3 transition ${on ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20" : "text-emerald-200/75 hover:text-white hover:bg-emerald-500/10"}`}
            >
              <t.icon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span className="text-center sm:text-left min-w-0">
                <span className="block font-black text-[12px] sm:text-sm whitespace-nowrap">{t.label}</span>
                <span className={`hidden md:block text-[10.5px] font-bold truncate ${on ? "text-black/65" : "text-emerald-200/45"}`}>{t.note}</span>
              </span>
            </button>
          );
        })}
      </div>
      {tab === "spot" && <TradeSpot coins={allCoins} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />}
      {tab === "futures" && <LighterFutures />}
      {tab === "options" && <TradeOptions />}
    </div>
  );
}
