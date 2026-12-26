"use client";

// Shared by the AI Analyst's pages: rupees or dollars (remembered in this browser), the names of the time spans and
// the picker for a big coin.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Search, X } from "lucide-react";
import { cv, cs, curCode, curRate, isUsd, groupNum, shortNum } from "../currency";
import { useCurrency } from "../useCurrency";
import { price as px, inr as rs, Seg } from "../hub/ui";
import { useBoard, useShared, readSaved, save } from "../hub/useHub";
import TokenLogo from "../TokenLogo";

export const DAY = 86400000;
export const SPAN = { 1: "1 day", 3: "3 days", 7: "1 week", 14: "2 weeks", 30: "1 month", 90: "3 months", 180: "6 months", 365: "1 year" };
export const signed = (v, d = 1) => {
  if (v == null || !Number.isFinite(v)) return "—";
  const t = Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(d);
  return /[1-9]/.test(t) ? `${v > 0 ? "+" : ""}${t}%` : `${t.replace("-", "")}%`; // never "-0.0%"
};
export const dateOf = (s, y = true) => new Date(s * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(y ? { year: "numeric" } : {}) });

/** An estimate or a zone in dollars, without digits that mean nothing ($46.31, $40,142, $0.0000412). */
// in the visitor's currency (currency.js): $40,142 · ₹34,15,320 · €38,960
export const about = (v) => {
  if (v == null || !Number.isFinite(v)) return "—";
  const x = cv(v);
  return x >= 1000 ? `${cs()}${groupNum(Math.round(x), 0, 0)}` : x >= 1 ? `${cs()}${x.toFixed(2)}` : px(Number(v.toPrecision(3)));
};

/** One coin's outlook from the market brain robot. */
export const useOutlook = (id) => useShared(id ? `/api/market-brain?id=${encodeURIComponent(id)}` : null, 120000);

/* ---------- the visitor's currency ---------- */
// The site-wide currency (the picker beside night mode, currency.js). `cur` is "usd" or "local" (another currency, `rate` of it
// per dollar, `sym` its sign); amounts typed by the visitor are in it.
export function useMoney() {
  const c = useCurrency();
  return useMemo(
    () => ({
      cur: isUsd() ? "usd" : "local",
      rate: curRate(),
      sym: cs().trim(),
      /** A price or amount given in dollars, written in the visitor's currency. */
      fmt: (v) => (v == null || !Number.isFinite(v) ? "—" : px(v)),
      about: (v) => about(v),
      /** A sum of money (not a price): $1,952 · ₹1.80 L · €1,795. */
      sum: (v) => {
        if (v == null || !Number.isFinite(v)) return "—";
        const x = cv(v);
        const a = Math.abs(x);
        const t = curCode() === "INR" && a >= 1e5 ? shortNum(a) : groupNum(a, 0, a < 1000 ? 2 : 0);
        return `${x < 0 ? "-" : ""}${cs()}${t}`;
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [c.code, c.rate]
  );
}
// the page-level $/₹ switch is gone: the currency picker beside night mode sets the whole site
export function MoneySeg() {
  return null;
}

/* ---------- picking a big coin ---------- */
export function BigCoinPicker({ onPick, onText, placeholder = "Add a coin: BTC, Solana, DOGE…", skip = [], label = "Search a coin" }) {
  const { rows } = useBoard();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const off = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, []);
  const list = useMemo(() => matches(rows, q).filter((r) => !skip.includes(r.id)).slice(0, 8), [rows, q, skip]);
  const pick = (r) => (setQ(""), setOpen(false), onPick(r));
  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <div className="flex items-center gap-2 rounded-xl border border-emerald-800/70 bg-[#040a07] px-3">
        <Search className="w-4 h-4 text-emerald-400/70 shrink-0" />
        <input
          value={q}
          onChange={(e) => (setQ(e.target.value), setOpen(true))}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => (e.key === "Enter" ? (list[0] && q.trim() ? pick(list[0]) : onText && q.trim() ? (setOpen(false), onText(q)) : null) : e.key === "Escape" ? setOpen(false) : null)}
          placeholder={placeholder}
          aria-label={label}
          className="flex-1 min-w-0 bg-transparent py-2 text-[14px] text-white placeholder:text-emerald-100/35 outline-none"
        />
        {q && (
          <button type="button" aria-label="Clear" onClick={() => setQ("")} className="text-emerald-200/60 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {open && list.length > 0 && (
        <ul className="absolute z-30 left-0 right-0 mt-1 max-h-72 overflow-auto rounded-xl border border-emerald-800/70 bg-[#07120d] shadow-2xl p-1">
          {list.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => pick(r)} className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-emerald-500/10">
                <TokenLogo src={r.img} mint={r.id} symbol={r.sym} sizeClass="w-6 h-6" />
                <span className="font-black text-white text-[13px]">{r.sym}</span>
                <span className="text-[12px] text-emerald-200/60 truncate">{r.name}</span>
                <span className="ml-auto text-[12px] text-emerald-100/70 tabular-nums">{px(r.p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
/** Board coins whose ticker or name fits what was typed, exact ones first, then the bigger coins. */
export function matches(rows, q) {
  const s = q.trim().toLowerCase();
  if (!rows) return [];
  if (!s) return rows.slice(0, 8);
  const score = (r) => {
    const a = r.sym.toLowerCase();
    const b = r.name.toLowerCase();
    return a === s || b === s ? 3 : a.startsWith(s) || b.startsWith(s) ? 2 : b.includes(s) ? 1 : 0;
  };
  return rows.map((r) => [score(r), r]).filter((x) => x[0]).sort((a, b) => b[0] - a[0] || (b[1].mcap || 0) - (a[1].mcap || 0)).map((x) => x[1]);
}
