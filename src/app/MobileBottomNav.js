"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Home, BarChart2, Wrench, Coins, ArrowLeftRight, Megaphone, LayoutGrid, X, TrendingUp, Layers, FlaskConical, Sparkles, Radar,
  AtSign, Camera, Cloud, Newspaper, Rocket, BookOpen,
} from "lucide-react";
import CreateCoinButton from "./CreateCoinButton";

// Phone menu, laid out like the Indian exchange apps: four tabs and the create button in the middle (Home · Trade · Create ·
// Portfolio · More). "More" opens a sheet with every other page, grouped, so nothing is more than two taps away.
const HUB_TAB_KEY = "pr_hub_tab";
const COMM_CAT_KEY = "pr_comm_cat_v1";
const MORE_SECTIONS = ["home", "community", "tools", "calculators"];

export default function MobileBottomNav({ section, setSection, onOpenCreate, onHomePage }) {
  // Its real height, for bars that sit just above it (the coin page's Buy / Sell bar)
  const navRef = useRef(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const set = () => document.documentElement.style.setProperty("--mnav-h", `${Math.round(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // the sheet covers the page: the AI button steps aside while it is open
  useEffect(() => {
    document.body.classList.toggle("mnav-more", more);
    return () => document.body.classList.remove("mnav-more");
  }, [more]);
  useEffect(() => {
    if (!more) return;
    const esc = (e) => e.key === "Escape" && setMore(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [more]);

  // Opening a page inside a section: the section reads its saved tab when it mounts, and an open one hears the event
  const hub = (tab) => () => {
    try { localStorage.setItem(HUB_TAB_KEY, tab); } catch {}
    setSection("home");
    window.dispatchEvent(new CustomEvent("pr:hubtab", { detail: tab }));
  };
  const trade = (tab) => () => {
    window.__prOpenTrade = { tab, at: Date.now() };
    setSection("trade");
    setTimeout(() => window.dispatchEvent(new CustomEvent("pr:trade")), 0);
  };
  const comm = (cat) => () => {
    try { localStorage.setItem(COMM_CAT_KEY, cat); } catch {}
    setSection("community");
    window.dispatchEvent(new CustomEvent("pr:ccat", { detail: cat }));
  };
  const homePage = (p) => () => (onHomePage ? onHomePage(p) : setSection("market"));

  const groups = [
    {
      title: "Markets & trading",
      items: [
        { label: "Markets", icon: BarChart2, go: homePage("markets") },
        { label: "Spot", icon: ArrowLeftRight, go: trade("spot") },
        { label: "Futures", icon: TrendingUp, go: trade("futures") },
        { label: "Options", icon: Layers, go: trade("options") },
      ],
    },
    {
      title: "Pro Hub",
      items: [
        { label: "Market desk", icon: BarChart2, go: hub("market") },
        { label: "Chart Lab", icon: FlaskConical, go: hub("lab") },
        { label: "AI Analyst", icon: Sparkles, go: hub("ai") },
        { label: "Radar", icon: Radar, go: hub("radar") },
      ],
    },
    {
      title: "Community",
      items: [
        { label: "Callouts", icon: Megaphone, go: comm("callouts") },
        { label: "X", icon: AtSign, go: comm("x") },
        { label: "Instagram", icon: Camera, go: comm("insta") },
        { label: "Bluesky", icon: Cloud, go: comm("bsky") },
        { label: "News", icon: Newspaper, go: comm("news") },
      ],
    },
    {
      title: "Build",
      items: [
        { label: "Launch a coin", icon: Rocket, go: () => onOpenCreate?.() },
        { label: "Launchpad", icon: Rocket, go: homePage("launchpad") },
        { label: "Tools", icon: Wrench, go: () => setSection("tools") },
        { label: "Start here", icon: BookOpen, go: homePage("start") },
      ],
    },
  ];

  const tab = (id, label, Icon, onClick, active) => (
    <button
      key={id}
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-black transition ${
        active ? "text-emerald-300" : "text-emerald-200/60 active:text-white"
      }`}
    >
      <span className={`flex items-center justify-center w-10 h-7 rounded-full mb-0.5 ${active ? "bg-emerald-500/20" : ""}`}>
        <Icon className="w-[18px] h-[18px]" />
      </span>
      <span className="truncate max-w-full">{label}</span>
    </button>
  );
  const close = () => setMore(false);
  const pick = (fn) => () => {
    close();
    fn();
  };

  return (
    <>
      {more && (
        <div className="md:hidden fixed inset-0 z-40" onClick={close}>
          <div className="absolute inset-0 bg-black/70" />
          <div
            role="dialog"
            aria-label="All pages"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-emerald-800/70 bg-[#06110c] px-4 pt-3"
            style={{ paddingBottom: "calc(var(--mnav-h, 64px) + 12px)" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-emerald-200/25" />
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[15px] font-black text-white">All pages</span>
              <button type="button" onClick={close} aria-label="Close" className="rounded-full p-1.5 text-emerald-200/70 active:bg-emerald-950">
                <X className="h-5 w-5" />
              </button>
            </div>
            {groups.map((g) => (
              <div key={g.title} className="mb-4">
                <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-emerald-200/50">{g.title}</div>
                <div className="grid grid-cols-4 gap-2">
                  {g.items.map(({ label, icon: Icon, go }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={pick(go)}
                      className="flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-900/60 bg-[#0a1a12] px-1 py-3 text-center active:bg-emerald-900/40"
                    >
                      <Icon className="h-5 w-5 text-emerald-300" />
                      <span className="text-[11px] font-bold leading-tight text-white">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <nav
        ref={navRef}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050d0a] border-t border-emerald-900/70 px-1 pt-1"
        style={{ paddingBottom: "max(6px, env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-end gap-0.5">
          {tab("market", "Home", Home, () => { close(); setSection("market"); }, !more && section === "market")}
          {tab("trade", "Trade", ArrowLeftRight, () => { close(); setSection("trade"); }, !more && section === "trade")}
          <div className="w-16 shrink-0 flex flex-col items-center justify-end pb-1">
            <CreateCoinButton onClick={() => { close(); onOpenCreate?.(); }} size={40} raised />
            <span className="mt-0.5 text-[11px] font-black text-yellow-200">Create</span>
          </div>
          {tab("portfolio", "Portfolio", Coins, () => { close(); setSection("portfolio"); }, !more && (section === "portfolio" || section === "pool"))}
          {tab("more", "More", more ? X : LayoutGrid, () => setMore((v) => !v), more || MORE_SECTIONS.includes(section))}
        </div>
      </nav>
    </>
  );
}
