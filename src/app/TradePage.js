"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeftRight, TrendingUp, Layers } from "lucide-react";
import TradeSpot from "./TradeSpot";

const Loading = ({ what }) => <p className="text-xs text-emerald-200/50 p-4">Loading {what}…</p>;
const HubFutures = dynamic(() => import("./HubFutures"), { ssr: false, loading: () => <Loading what="futures" /> });
const LighterFutures = dynamic(() => import("./LighterFutures"), { ssr: false, loading: () => <Loading what="Lighter futures" /> });
const TradeOptions = dynamic(() => import("./TradeOptions"), { ssr: false, loading: () => <Loading what="options" /> });

// Trade: Spot (Jupiter / LI.FI), Futures (Hyperliquid or Lighter), Options (live options chain). Only the open tab is drawn.
const TABS = [
  { id: "spot", label: "Spot", icon: ArrowLeftRight, note: "Buy and sell any coin" },
  { id: "futures", label: "Futures", icon: TrendingUp, note: "Long or short with leverage" },
  { id: "options", label: "Options", icon: Layers, note: "Calls, puts and payoffs" },
];
const KEY = "pr_trade_tab";
// Futures exchanges: Hyperliquid (deepest books) or Lighter (0% trading fees). Saved per browser; link ?venue=lighter
const VENUES = [
  { id: "hyperliquid", label: "Hyperliquid", note: "Deepest order books" },
  { id: "lighter", label: "Lighter", note: "0% trading fees" },
];
const VENUE_KEY = "pr_fut_venue_v1";

export default function TradePage({ allCoins = [], onChart }) {
  const [tab, setTabState] = useState("spot");
  const [venue, setVenueState] = useState("hyperliquid");
  useEffect(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      const fromLink = qs.get("trade") || (qs.get("hub") === "futures" ? "futures" : "");
      const saved = fromLink || localStorage.getItem(KEY);
      if (TABS.some((t) => t.id === saved)) setTabState(saved);
      const v = qs.get("venue") || localStorage.getItem(VENUE_KEY);
      if (VENUES.some((x) => x.id === v)) setVenueState(v);
    } catch {}
  }, []);
  const setTab = (id) => {
    setTabState(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };

  const setVenue = (id) => {
    setVenueState(id);
    try {
      localStorage.setItem(VENUE_KEY, id);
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
      {tab === "spot" && <TradeSpot coins={allCoins} onChart={onChart} />}
      {tab === "futures" && (
        <div role="tablist" aria-label="Futures exchange" className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold text-emerald-200/50 mr-1">Exchange</span>
          {VENUES.map((v) => {
            const on = venue === v.id;
            return (
              <button key={v.id} type="button" role="tab" aria-selected={on} onClick={() => setVenue(v.id)} className={`px-3 py-1.5 rounded-xl text-[12.5px] font-black transition ${on ? "bg-white text-black" : "bg-[#08130e] border border-emerald-900/60 text-emerald-200/75 hover:text-white"}`}>
                {v.label} <span className={`font-bold text-[10.5px] ${on ? "text-black/55" : "text-emerald-300/70"}`}>· {v.note}</span>
              </button>
            );
          })}
        </div>
      )}
      {tab === "futures" && (venue === "lighter" ? <LighterFutures /> : <HubFutures />)}
      {tab === "options" && <TradeOptions />}
    </div>
  );
}
