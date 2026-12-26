"use client";

// Pro Hub → Market: the whole market in pages, one open at a time (each one's code and data load when it is opened).
// A grouped rail on wide screens, chips that stay in reach on phones, and "Find a feature" across every card.
// Link: ?hub=market&desk=cycle (&f=halving opens one card).
import React, { useEffect, useRef, useState } from "react";
import { LayoutDashboard, CandlestickChart, Radar, Coins, ArrowLeftRight, LineChart, Shapes, IndianRupee, Dices, Pin, HeartPulse, Sparkles, Trophy, Ruler, Bitcoin, CalendarDays, Layers, Globe2, Zap, Search, X, Diamond } from "lucide-react";
import { lazyPart } from "../lazyPart";
import { Wait } from "./ui";
import { CARDS, findCards } from "./cards/catalog";

const Loading = () => <Wait h={360} text="Opening…" />;
const P = (f) => lazyPart(f, Loading);
const count = (page) => CARDS.filter((c) => c.page === page).length;
const GROUPS = [
  ["Start", [
    ["overview", "Overview", LayoutDashboard, "The day in one screen", P(() => import("./Overview"))],
    ["mine", "My desk", Pin, "Your pinned cards", P(() => import("./cards/MyDesk"))],
    ["charts", "Charts", CandlestickChart, "Wall and compare", P(() => import("./ChartsDesk"))],
    ["scan", "Scanner", Radar, "12 filters, all chains", P(() => import("./Scanner"))],
  ]],
  ["Big coins", [
    ["big", "Big coins", Coins, "Trend and extremes", P(() => import("./BigCoins"))],
    ["health", "Market health", HeartPulse, `${count("health")} ways to see it`, P(() => import("./cards/Health"))],
    ["rare", "Rare today", Sparkles, "Records and streaks", P(() => import("./cards/Rare"))],
    ["strength", "Strength", Trophy, "Leaders and laggards", P(() => import("./cards/Strength"))],
    ["levels", "Levels", Ruler, "Highs, lows, breaks", P(() => import("./cards/Levels"))],
  ]],
  ["Time", [
    ["cycle", "Bitcoin cycle", Bitcoin, "Halvings, tops, miners", P(() => import("./cards/Cycle"))],
    ["seasons", "Seasons", CalendarDays, "Months, days, hours", P(() => import("./cards/Seasons"))],
  ]],
  ["Bets", [
    ["futures", "Futures", LineChart, "Funding and open bets", P(() => import("./cards/FuturesPage"))],
    ["options", "Options", Layers, "What options expect", P(() => import("./cards/Options"))],
    ["odds", "Odds", Dices, "What people bet on", P(() => import("./OddsDesk"))],
  ]],
  ["Money", [
    ["money", "Money flow", ArrowLeftRight, "Chains, apps, dollars", P(() => import("./cards/MoneyPage"))],
    ["themes", "Themes", Shapes, "What is in fashion", P(() => import("./ThemesDesk"))],
    ["world", "World markets", Globe2, "Gold, shares, news", P(() => import("./cards/World"))],
    ["solana", "Solana", Zap, "Its coins all at once", P(() => import("./cards/Solana"))],
    ["eth", "Ethereum", Diamond, "Gas, burn, cheapest hours", P(() => import("./cards/Ethereum"))],
    ["india", "India", IndianRupee, "Rupee prices and past", P(() => import("./cards/IndiaPage"))],
  ]],
];
const DESKS = GROUPS.flatMap((g) => g[1]);
const PAGES = DESKS.map(([id, name, , note]) => ({ id, name, note }));
const KEY = "pr_hub_desk";

function Find({ go, onDone }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);
  const l = findCards(q, PAGES);
  const open = (x) => {
    if (!x) return;
    // a Radar card lives in its own Pro Hub tab
    if (x.page === "radar") {
      window.__prRadarCard = x.id;
      window.dispatchEvent(new CustomEvent("pr:hubtab", { detail: "radar" }));
      return onDone();
    }
    if (!x.isPage) window.__prHubCard = x.id;
    go(x.page);
    if (!x.isPage) setTimeout(() => window.dispatchEvent(new CustomEvent("pr:hubcard", { detail: x.id })), 60);
    onDone();
  };
  const pageName = (id) => PAGES.find((p) => p.id === id)?.name;
  return (
    <div className="rounded-2xl border border-emerald-700/60 bg-[#08130e] p-2 shadow-2xl">
      <label className="flex items-center gap-2 rounded-xl bg-[#040a07] border border-emerald-900/60 px-3 py-2">
        <Search className="w-4 h-4 text-emerald-300 shrink-0" />
        <input ref={ref} value={q} onChange={(e) => (setQ(e.target.value), setI(0))} onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setI((v) => Math.min(l.length - 1, v + 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setI((v) => Math.max(0, v - 1)));
          else if (e.key === "Enter") open(l[i]);
          else if (e.key === "Escape") onDone();
        }} placeholder={`Find a feature: halving, funding, Diwali… (${CARDS.length} cards)`} aria-label="Find a feature" className="flex-1 min-w-0 bg-transparent text-[13.5px] text-white placeholder:text-emerald-200/40 outline-none" />
        <button type="button" onClick={onDone} aria-label="Close" className="text-emerald-200/60 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </label>
      {q && (
        <ul className="mt-1.5 max-h-[60vh] overflow-y-auto" role="listbox">
          {l.length ? (
            l.map((x, k) => (
              <li key={(x.isPage ? "p" : "c") + (x.id || x.page)}>
                <button type="button" role="option" aria-selected={k === i} onMouseEnter={() => setI(k)} onClick={() => open(x)} className={`w-full text-left rounded-xl px-3 py-2 ${k === i ? "bg-emerald-500/15" : ""}`}>
                  <span className="block text-[13.5px] font-black text-white">
                    {x.name} <span className="text-[11px] font-bold text-emerald-300/70">{x.isPage ? "page" : pageName(x.page)}</span>
                  </span>
                  <span className="block text-[12px] text-emerald-200/60 leading-snug line-clamp-2">{x.note}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-[12.5px] text-emerald-200/60">Nothing by that name. Try a simpler word: gold, funding, month…</li>
          )}
        </ul>
      )}
    </div>
  );
}

export default function HubMarket({ coins, watchlist, onChart, onAnalyst }) {
  const [desk, setDeskState] = useState("overview");
  const [find, setFind] = useState(false);
  useEffect(() => {
    try {
      const v = new URLSearchParams(window.location.search).get("desk") || sessionStorage.getItem(KEY);
      if (DESKS.some((d) => d[0] === v)) setDeskState(v);
    } catch {}
    // the most used pages' code comes in while the visitor reads the first one, the rest a little later
    const t = [setTimeout(() => DESKS.slice(0, 9).forEach((d) => d[4].preload?.()), 4000), setTimeout(() => DESKS.forEach((d) => d[4].preload?.()), 12000)];
    const key = (e) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !/input|textarea|select/i.test(e.target?.tagName || "") && !e.target?.isContentEditable && !document.querySelector("[data-lab-search]"))) {
        e.preventDefault();
        setFind(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => (t.forEach(clearTimeout), window.removeEventListener("keydown", key));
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
  const Chip = ({ d: [id, name, I, note] }) => (
    <li className="shrink-0">
      <button type="button" title={note} aria-current={desk === id ? "page" : undefined} onClick={() => go(id)} className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 lg:py-1.5 text-left transition-colors ${desk === id ? "bg-emerald-500 text-black" : "text-emerald-100/75 hover:text-white hover:bg-emerald-500/10"}`}>
        <I className="w-4 h-4 shrink-0" />
        <span className="min-w-0">
          <span className="block text-[13px] font-black whitespace-nowrap leading-tight">{name}</span>
          <span className={`hidden xl:block text-[10.5px] leading-tight whitespace-nowrap ${desk === id ? "text-black/65" : "text-emerald-200/45"}`}>{note}</span>
        </span>
      </button>
    </li>
  );
  return (
    <div id="hub-desk" className="scroll-mt-20 lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] xl:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-3 min-w-0">
      <nav aria-label="Market pages" className="sticky top-[3.6rem] lg:top-20 z-20 -mx-1 lg:mx-0 mb-3 lg:mb-0 self-start">
        <ul className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto lg:max-h-[calc(100vh-6rem)] no-scrollbar rounded-2xl border border-emerald-900/60 bg-[#08130e] p-1.5">
          <li className="shrink-0">
            <button type="button" onClick={() => setFind(true)} aria-label="Find a feature" className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 lg:py-1.5 text-left bg-[#040a07] border border-emerald-900/60 text-emerald-200/70 hover:text-white">
              <Search className="w-4 h-4 shrink-0 text-emerald-300" />
              <span className="text-[13px] font-bold whitespace-nowrap">
                Find<span className="hidden lg:inline"> a feature</span>
              </span>
              <kbd className="hidden lg:inline ml-auto text-[10.5px] text-emerald-200/40">/</kbd>
            </button>
          </li>
          {GROUPS.map(([g, l]) => (
            <React.Fragment key={g}>
              <li aria-hidden className="hidden lg:block px-3 pt-2.5 pb-0.5 text-[10.5px] font-black uppercase tracking-wider text-emerald-200/40">{g}</li>
              {l.map((d) => <Chip key={d[0]} d={d} />)}
            </React.Fragment>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 relative">
        {find && (
          <div className="sticky top-[7.2rem] lg:top-20 z-30 h-0">
            <Find go={go} onDone={() => setFind(false)} />
          </div>
        )}
        <Open coins={coins} watchlist={watchlist} onChart={onChart} onAnalyst={onAnalyst} onTrade={trade} go={go} />
      </div>
    </div>
  );
}
