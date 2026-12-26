"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, MapPin, Search, X } from "lucide-react";
import {
  POPULAR,
  countryName,
  currencyName,
  homeCountry,
  homeCurrency,
  knownCodes,
  loadRates,
  rateOf,
  setCurrency,
  symbolOf,
} from "./currency";
import { useCurrency } from "./useCurrency";

// The currency button beside night mode: every amount on the site is shown in the currency picked here (the visitor's own by
// default, from where their device says it is). One list with search: "Auto" first, then the popular ones, then all the others.
export default function CurrencyPicker({ className = "" }) {
  const cur = useCurrency();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef(null);
  const input = useRef(null);
  const sheet = useRef(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    loadRates();
    const t = setTimeout(() => input.current?.focus(), 30);
    const away = (e) => !box.current?.contains(e.target) && !sheet.current?.contains(e.target) && setOpen(false);
    const key = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const home = mounted ? homeCurrency() : "USD";
  const where = mounted ? countryName(homeCountry()) : "";
  const list = useMemo(() => {
    if (!open) return { top: [], rest: [] };
    const all = knownCodes().map((c) => ({ c, n: currencyName(c), s: symbolOf(c).trim() }));
    const s = q.trim().toLowerCase();
    const hit = (x) => !s || x.c.toLowerCase().includes(s) || x.n.toLowerCase().includes(s) || x.s.toLowerCase() === s;
    const by = new Map(all.map((x) => [x.c, x]));
    const top = POPULAR.map((c) => by.get(c)).filter(Boolean).filter(hit);
    const rest = all.filter((x) => !POPULAR.includes(x.c) && hit(x)).sort((a, b) => a.n.localeCompare(b.n));
    return { top, rest };
    // cur.v: the list fills in when the rates arrive
  }, [open, q, cur.v]);

  const pick = (code, auto = false) => {
    setCurrency(code, auto);
    setOpen(false);
    setQ("");
  };
  // dollars until the page is running in the browser: the server wrote the page in dollars
  const shown = mounted ? cur.wanted : "USD";
  const waiting = shown !== "USD" && !rateOf(shown);

  const row = (x) => {
    const on = !cur.auto && shown === x.c;
    return (
      <button
        key={x.c}
        type="button"
        onClick={() => pick(x.c)}
        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition ${on ? "bg-emerald-500/15" : "hover:bg-emerald-500/[0.08]"}`}
      >
        <span className="w-10 shrink-0 text-center text-[13px] font-black text-white truncate">{x.s}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-white leading-tight">{x.c}</span>
          <span className="block text-[11px] text-emerald-200/55 truncate">{x.n}</span>
        </span>
        {on && <Check className="w-4 h-4 text-emerald-300 shrink-0" />}
      </button>
    );
  };

  return (
    <div ref={box} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Currency: ${currencyName(shown)}. Change currency`}
        title={`Prices in ${currencyName(shown)}`}
        className="h-9 min-w-9 px-2 sm:px-2.5 rounded-xl border border-emerald-800 bg-[#08130e] hover:border-emerald-500 flex items-center justify-center gap-1.5 transition-colors"
      >
        <span className="text-[14px] font-black text-emerald-300 leading-none">{symbolOf(shown).trim()}</span>
        <span className="hidden sm:inline text-[12px] font-black text-white leading-none">{shown}</span>
        {waiting && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />}
      </button>

      {open && mounted && createPortal(
        <div
          ref={sheet}
          role="dialog"
          aria-label="Choose a currency"
          style={{ top: Math.round((box.current?.getBoundingClientRect().bottom || 60) + 8) }}
          className="fixed left-2 right-2 sm:left-auto sm:right-4 sm:w-[340px] z-[300] rounded-2xl border border-emerald-800/80 bg-[#06100b] shadow-2xl shadow-black/60 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2">
            <div>
              <p className="text-[14px] font-black text-white">Show prices in</p>
              <p className="text-[11px] text-emerald-200/55">Every price, market cap and total on the site</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-emerald-200/60 hover:text-white hover:bg-emerald-500/10">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="px-3 pb-2">
            <label className="flex items-center gap-2 rounded-xl border border-emerald-900/80 bg-black/30 px-3 py-2 focus-within:border-emerald-500/70">
              <Search className="w-4 h-4 text-emerald-200/50 shrink-0" />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search: rupee, EUR, yen…"
                className="w-full bg-transparent text-[13px] text-white placeholder:text-emerald-200/35 outline-none"
              />
            </label>
          </div>
          <div className="max-h-[min(58vh,420px)] overflow-y-auto overscroll-contain px-2 pb-2">
            {!q && (
              <button
                type="button"
                onClick={() => pick(home, true)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition ${cur.auto ? "bg-emerald-500/15" : "hover:bg-emerald-500/[0.08]"}`}
              >
                <span className="w-10 shrink-0 flex justify-center">
                  <MapPin className="w-4 h-4 text-emerald-300" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold text-white leading-tight">
                    Auto: {home} {symbolOf(home).trim() !== home ? symbolOf(home).trim() : ""}
                  </span>
                  <span className="block text-[11px] text-emerald-200/55 truncate">{where ? `Where you are: ${where}` : "Your device's region"}</span>
                </span>
                {cur.auto && <Check className="w-4 h-4 text-emerald-300 shrink-0" />}
              </button>
            )}
            {list.top.length > 0 && <p className="px-3 pt-2 pb-1 text-[10px] font-black uppercase tracking-wider text-emerald-200/45">Popular</p>}
            {list.top.map(row)}
            {list.rest.length > 0 && <p className="px-3 pt-3 pb-1 text-[10px] font-black uppercase tracking-wider text-emerald-200/45">All currencies</p>}
            {list.rest.map(row)}
            {!list.top.length && !list.rest.length && (
              <p className="px-3 py-6 text-center text-[12.5px] text-emerald-200/55">{knownCodes().length > 1 ? "No currency by that name." : "Loading today's rates…"}</p>
            )}
          </div>
          <p className="px-4 py-2.5 border-t border-emerald-900/60 text-[10.5px] text-emerald-200/45 leading-snug">
            Markets trade in US dollars; amounts are shown at today&apos;s real exchange rate. Trades still use SOL and USDC.
          </p>
        </div>,
        document.body
      )}
    </div>
  );
}