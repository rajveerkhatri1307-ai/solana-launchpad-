"use client";

// Search box that picks any coin (any chain, any exchange): used to change a chart, add one, or add a coin to a
// comparison. Arrow keys and Enter work; Escape closes.
import React, { useEffect, useRef, useState } from "react";
import { Search, Loader2 } from "lucide-react";
import { useCoinSearch, keyOf } from "../useCoinSearch";
import { coinChain, chainLabel } from "../chains";
import TokenLogo from "../TokenLogo";
import { usd, price, Move } from "./ui";

export default function CoinPicker({ coins, onPick, onClose, auto, placeholder = "Search any coin by name, ticker or address", exchangeOnly, taken, seed, slash }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(Boolean(auto));
  const box = useRef(null);
  const input = useRef(null);
  const { results, busy } = useCoinSearch(q, coins);
  const list = results.filter((c) => (!exchangeOnly || !coinChain(c)) && !taken?.(c));
  useEffect(() => {
    if (auto) input.current?.focus({ preventScroll: true });
  }, [auto]);
  useEffect(() => setAt(0), [q]);
  // a page can fill the box: seed = { q, n }
  useEffect(() => {
    if (!seed?.q) return;
    setQ(seed.q);
    setOpen(true);
    box.current?.scrollIntoView({ block: "nearest" });
  }, [seed]);
  // "/" jumps here, as on most trading sites
  useEffect(() => {
    if (!slash) return undefined;
    const go = (e) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable || !input.current?.offsetParent) return;
      e.preventDefault();
      input.current.focus();
    };
    window.addEventListener("keydown", go);
    return () => window.removeEventListener("keydown", go);
  }, [slash]);
  useEffect(() => {
    const away = (e) => {
      if (box.current?.contains(e.target)) return;
      setOpen(false);
      onClose?.();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pick = (c) => {
    setQ("");
    setOpen(false);
    onPick(c);
  };
  const key = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAt((i) => Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && list[at]) pick(list[at]);
    else if (e.key === "Escape") {
      setOpen(false);
      onClose?.();
    }
  };
  return (
    <div ref={box} className="relative w-full min-w-0">
      <label className="flex items-center gap-2 h-9 rounded-xl border border-emerald-900/70 focus-within:border-emerald-400 bg-[#040a07] px-2.5">
        {busy ? <Loader2 className="w-4 h-4 shrink-0 animate-spin text-emerald-400" /> : <Search className="w-4 h-4 shrink-0 text-emerald-300/60" />}
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={key}
          role="combobox"
          aria-expanded={open && q.trim().length > 0}
          aria-label={placeholder}
          placeholder={placeholder}
          className="w-full min-w-0 bg-transparent text-[13px] text-white placeholder:text-emerald-200/40 outline-none"
        />
      </label>
      {open && q.trim().length > 0 && (
        <ul role="listbox" className="absolute z-40 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-xl border border-emerald-500/40 bg-[#07120d] shadow-2xl shadow-black/60 p-1">
          {list.map((c, i) => (
            <li key={keyOf(c)} role="option" aria-selected={i === at}>
              <button type="button" onClick={() => pick(c)} onMouseEnter={() => setAt(i)} className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left ${i === at ? "bg-emerald-500/15" : ""}`}>
                <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-6 h-6" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-black text-white truncate">
                    {c.baseToken.symbol} <span className="font-bold text-emerald-200/55">{c.baseToken.name}</span>
                  </span>
                  <span className="block text-[11px] text-emerald-200/50 truncate">
                    {coinChain(c) ? chainLabel(coinChain(c)) : "Exchange coin"} · {usd(c.marketCap)} market cap{c.suspect ? " · risky" : ""}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-[12px] text-white tabular-nums">{price(c.priceUsd)}</span>
                  <Move v={c.priceChange?.h24} className="text-[11px]" />
                </span>
              </button>
            </li>
          ))}
          {!list.length && <li className="px-3 py-3 text-[12px] text-emerald-200/60">{busy ? "Searching every chain and exchange…" : q.trim().length < 2 ? "Type one more letter." : "No safe coin found with that name."}</li>}
        </ul>
      )}
    </div>
  );
}
