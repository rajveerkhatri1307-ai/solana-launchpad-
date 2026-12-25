"use client";

// Pro Hub → Market: nine pages of the whole market, one open at a time (each one's code and data load when it is
// opened). A rail on wide screens, chips that stay in reach on phones. Link: ?hub=market&desk=charts.
import React, { useEffect, useState } from "react";
import { LayoutDashboard, CandlestickChart, Radar, Coins, ArrowLeftRight, LineChart, Shapes, IndianRupee, Dices } from "lucide-react";
import { lazyPart } from "../lazyPart";
import { Wait } from "./ui";

const Loading = () => <Wait h={360} text="Opening…" />;
const Overview = lazyPart(() => import("./Overview"), Loading);
const Charts = lazyPart(() => import("./ChartsDesk"), Loading);
const Scanner = lazyPart(() => import("./Scanner"), Loading);
const BigCoins = lazyPart(() => import("./BigCoins"), Loading);
const MoneyFlow = lazyPart(() => import("./MoneyFlow"), Loading);
const FuturesDesk = lazyPart(() => import("./FuturesDesk"), Loading);
const ThemesDesk = lazyPart(() => import("./ThemesDesk"), Loading);
const IndiaDesk = lazyPart(() => import("./IndiaDesk"), Loading);
const OddsDesk = lazyPart(() => import("./OddsDesk"), Loading);

const DESKS = [
  ["overview", "Overview", LayoutDashboard, "The day in one screen", Overview],
  ["charts", "Charts", CandlestickChart, "Wall and compare", Charts],
  ["scan", "Scanner", Radar, "12 filters, all chains", Scanner],
  ["big", "Big coins", Coins, "Trend and extremes", BigCoins],
  ["money", "Money flow", ArrowLeftRight, "Chains, dollars, buyers", MoneyFlow],
  ["futures", "Futures", LineChart, "Funding and open bets", FuturesDesk],
  ["themes", "Themes", Shapes, "What is in fashion", ThemesDesk],
  ["india", "India", IndianRupee, "Rupee price gap", IndiaDesk],
  ["odds", "Odds", Dices, "What people bet on", OddsDesk],
];
const KEY = "pr_hub_desk";

export default function HubMarket({ coins, watchlist, onChart, onAnalyst }) {
  const [desk, setDeskState] = useState("overview");
  useEffect(() => {
    try {
      const v = new URLSearchParams(window.location.search).get("desk") || sessionStorage.getItem(KEY);
      if (DESKS.some((d) => d[0] === v)) setDeskState(v);
    } catch {}
    // the other pages' code comes in while the visitor reads the first one
    const t = setTimeout(() => DESKS.forEach((d) => d[4].preload?.()), 4000);
    return () => clearTimeout(t);
  }, []);
  const go = (id) => {
    setDeskState(id);
    try {
      sessionStorage.setItem(KEY, id);
    } catch {}
    document.getElementById("hub-desk")?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  const Open = DESKS.find((d) => d[0] === desk)[4];
  const trade = () => {
    window.__prOpenTrade = { tab: "futures", at: Date.now() };
    window.dispatchEvent(new CustomEvent("pr:goto", { detail: "trade" }));
    window.dispatchEvent(new CustomEvent("pr:trade"));
  };
  return (
    <div id="hub-desk" className="scroll-mt-20 lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-3 min-w-0">
      <nav aria-label="Market pages" className="sticky top-[3.6rem] lg:top-20 z-20 -mx-1 lg:mx-0 mb-3 lg:mb-0 self-start">
        <ul className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar rounded-2xl border border-emerald-900/60 bg-[#08130e] p-1.5">
          {DESKS.map(([id, name, I, note]) => (
            <li key={id} className="shrink-0">
              <button type="button" aria-current={desk === id ? "page" : undefined} onClick={() => go(id)} className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${desk === id ? "bg-emerald-500 text-black" : "text-emerald-100/75 hover:text-white hover:bg-emerald-500/10"}`}>
                <I className="w-4 h-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[13px] font-black whitespace-nowrap leading-tight">{name}</span>
                  <span className={`hidden lg:block text-[11px] leading-tight ${desk === id ? "text-black/65" : "text-emerald-200/45"}`}>{note}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">
        <Open coins={coins} watchlist={watchlist} onChart={onChart} onAnalyst={onAnalyst} onTrade={trade} go={go} />
      </div>
    </div>
  );
}
