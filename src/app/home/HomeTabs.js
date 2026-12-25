"use client";

// The Home section's pages (Home, Markets, Launchpad, Start here; link ?home=) and one search for any coin on any
// chain or exchange (the site's own coin search: coins that fail the scam check never show up).
import React, { useEffect, useRef, useState } from "react";
import { Home, BarChart3, Rocket, GraduationCap, Search, Loader2, X } from "lucide-react";
import TokenLogo from "../TokenLogo";
import { useCoinSearch } from "../useCoinSearch";
import { chainName, coinChain } from "../chains";
import { formatExactPrice } from "../chartHelpers";
import { fmtPct } from "../pctFormat";

export const HOME_PAGES = [
  { id: "home", label: "Home", icon: Home },
  { id: "markets", label: "Markets", icon: BarChart3 },
  { id: "launchpad", label: "Launchpad", short: "Launch", icon: Rocket },
  { id: "start", label: "Start here", short: "Start", icon: GraduationCap },
];

function CoinSearch({ coins, onChart }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const { results, busy } = useCoinSearch(q, coins);
  useEffect(() => {
    const out = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, []);
  // "/" focuses the search
  useEffect(() => {
    const key = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || /input|textarea|select/i.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      e.preventDefault();
      box.current?.querySelector("input")?.focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const pick = (c) => {
    setOpen(false);
    setQ("");
    onChart?.(c);
  };
  const list = results.slice(0, 8);
  return (
    <div ref={box} className="relative w-full md:w-[340px] lg:w-[400px]">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-300/60 pointer-events-none" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && list[0]) pick(list[0]);
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Search any coin: name, ticker or address"
        aria-label="Search any coin"
        className="w-full bg-[#06100b] border border-emerald-900/70 focus:border-emerald-400/70 rounded-xl pl-9 pr-9 py-2 text-[13px] text-white placeholder:text-emerald-200/35 outline-none"
      />
      {busy ? (
        <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-300/70 animate-spin" />
      ) : (
        q && (
          <button type="button" aria-label="Clear" onClick={() => setQ("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-emerald-200/50 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        )
      )}
      {open && q.trim().length >= 1 && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl border border-emerald-800/70 bg-[#06100b] shadow-[0_18px_40px_rgba(0,0,0,0.55)] overflow-hidden">
          {list.length ? (
            list.map((c) => {
              const b = c.baseToken || {};
              const ch = coinChain(c);
              const v = c.priceChange?.h24;
              return (
                <button
                  key={`${ch || "cex"}:${b.address}`}
                  type="button"
                  onClick={() => pick(c)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-emerald-500/[0.08] text-left"
                >
                  <TokenLogo src={c.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass="w-7 h-7 rounded-full text-[9px] shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-black text-white truncate">
                      {b.symbol} <span className="font-bold text-emerald-200/50">{b.name && b.name !== b.symbol ? b.name : ""}</span>
                    </span>
                    <span className="block text-[10.5px] text-emerald-200/45 truncate">
                      {ch ? chainName(ch) : "Exchange coin"}
                      {c.suspect ? " · RISKY" : ""}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block font-mono text-[12px] text-white">{Number(c.priceUsd) > 0 ? formatExactPrice(c.priceUsd) : "—"}</span>
                    {v != null && <span className={`block font-mono text-[11px] font-black ${Number(v) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(v)}</span>}
                  </span>
                </button>
              );
            })
          ) : (
            <p className="px-3 py-3 text-[12px] text-emerald-200/55">{busy || q.trim().length < 2 ? "Searching…" : "No coin found. Try its ticker or paste its address."}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function HomeTabs({ page, onPage, coins, onChart }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center gap-2 mb-3">
      <nav aria-label="Home pages" className="grid grid-cols-4 md:flex gap-1 rounded-xl border border-emerald-900/60 bg-[#06100b] p-1 shrink-0">
        {HOME_PAGES.map(({ id, label, short, icon: Icon }) => {
          const on = page === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => onPage(id)}
              className={`min-w-0 inline-flex items-center justify-center gap-1.5 rounded-lg px-1.5 md:px-3 py-1.5 text-[12px] md:text-[12.5px] font-black transition-colors ${
                on ? "bg-emerald-400 text-black" : "text-emerald-100/70 hover:text-white hover:bg-emerald-500/10"
              }`}
            >
              <Icon className="hidden min-[380px]:block w-3.5 h-3.5 shrink-0" />
              <span className="truncate md:hidden">{short || label}</span>
              <span className="hidden md:inline">{label}</span>
            </button>
          );
        })}
      </nav>
      <div className="md:ml-auto">
        <CoinSearch coins={coins} onChart={onChart} />
      </div>
    </div>
  );
}
