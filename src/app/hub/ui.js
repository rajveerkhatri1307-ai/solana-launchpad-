"use client";

// The Pro Hub's shared look: one kind of panel, one way to write a move, a price or an amount.
import React from "react";
import { fmtPct, pctTitle } from "../pctFormat";
import { formatExactPrice } from "../chartHelpers";
import { compact } from "../vizKit";
import { cv, cs, curCode, shortNum } from "../currency";
import TokenLogo from "../TokenLogo";

export const has = (v) => v != null && Number.isFinite(Number(v));
// a dollar amount in the visitor's currency (currency.js): $12.3K, €11.4K, ₹10.5 L
const short = (a) => (curCode() === "INR" && a >= 1e5 ? shortNum(a) : compact(a));
export const usd = (v) => (has(v) ? `${v < 0 ? "-" : ""}${cs()}${short(Math.abs(cv(Number(v))))}` : "—");
export const signedUsd = (v) => (has(v) ? `${v > 0 ? "+" : v < 0 ? "-" : ""}${cs()}${short(Math.abs(cv(Number(v))))}` : "—");
// $61.2000 → $61.20: zeros nobody quoted are left out, real digits never
export const price = (v) => (Number(v) > 0 ? formatExactPrice(v).replace(/(\.\d\d\d*?)0+$/, (m, a) => (Number(v) >= 1 ? a : m)) : "—");
export const inr = (v) => {
  if (!has(v)) return "—";
  const a = Math.abs(v);
  return `${v < 0 ? "-" : ""}₹${a >= 1e7 ? `${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${(a / 1e5).toFixed(2)} L` : a.toLocaleString("en-IN", { maximumFractionDigits: a < 1 ? 6 : a < 100 ? 2 : 0 })}`;
};
export const tone = (v) => (!has(v) || Math.abs(v) < 0.005 ? "text-emerald-100/70" : v > 0 ? "text-emerald-400" : "text-red-400");

/** A % move, coloured, always written the same way. */
export function Move({ v, span, className = "" }) {
  return (
    <span title={pctTitle(v, span)} className={`tabular-nums font-bold ${tone(v)} ${className}`}>
      {fmtPct(v)}
    </span>
  );
}

export function Panel({ title, note, right, children, className = "" }) {
  return (
    <section className={`bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 sm:p-4 min-w-0 ${className}`}>
      {(title || right) && (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 mb-3">
          <div className="min-w-[12rem] flex-1 basis-0">
            <h3 className="text-[15px] font-black text-white leading-tight">{title}</h3>
            {note && <p className="text-[12px] text-emerald-200/60 mt-0.5 max-w-2xl leading-snug">{note}</p>}
          </div>
          {right && <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 max-w-full">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** One choice out of a few. options: [[id, label], …] */
export function Seg({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto no-scrollbar rounded-lg border border-emerald-900/70 bg-[#040a07] p-0.5">
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={`px-2.5 py-1 rounded-md text-[12px] font-bold whitespace-nowrap transition-colors ${value === id ? "bg-emerald-500 text-black" : "text-emerald-200/70 hover:text-white"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** An on/off choice. */
export function Toggle({ on, onClick, children, title }) {
  return (
    <button type="button" aria-pressed={on} title={title} onClick={onClick} className={`px-2.5 py-1 rounded-lg border text-[12px] font-bold whitespace-nowrap transition-colors ${on ? "border-emerald-500/70 bg-emerald-500/15 text-emerald-300" : "border-emerald-900/70 bg-[#040a07] text-emerald-200/60 hover:text-white"}`}>
      {children}
    </button>
  );
}

export function Btn({ children, onClick, title, disabled, strong }) {
  return (
    <button type="button" title={title} aria-label={React.Children.toArray(children).some((x) => typeof x === "string" && x.trim()) ? undefined : title} disabled={disabled} onClick={onClick} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-bold whitespace-nowrap transition-colors disabled:opacity-40 ${strong ? "bg-emerald-500 text-black hover:bg-emerald-400" : "border border-emerald-900/70 bg-[#040a07] text-emerald-200/80 hover:text-white hover:border-emerald-500/60"}`}>
      {children}
    </button>
  );
}

/** Logo, ticker and name of a coin; tap opens its page. */
export function Coin({ c, onOpen, sub, size = "w-6 h-6" }) {
  const b = c.baseToken || {};
  const body = (
    <>
      <TokenLogo src={c.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass={size} />
      <span className="min-w-0 text-left">
        <span className="block font-black text-white text-[13px] leading-tight truncate">{b.symbol}</span>
        {sub !== null && <span className="block text-[11px] text-emerald-200/55 leading-tight truncate">{sub ?? b.name}</span>}
      </span>
    </>
  );
  return onOpen ? (
    <button type="button" onClick={() => onOpen(c)} className="flex items-center gap-2 min-w-0 max-w-full hover:opacity-85">
      {body}
    </button>
  ) : (
    <span className="flex items-center gap-2 min-w-0">{body}</span>
  );
}

/** One figure with its name; `sub` says what it means. */
export function Stat({ label, value, sub, children }) {
  return (
    <div className="min-w-0 px-3 py-2.5">
      <div className="text-[11.5px] font-bold text-emerald-200/60 truncate">{label}</div>
      <div className={`${String(value).length > 7 ? "text-[15.5px]" : "text-[19px]"} sm:text-[21px] leading-tight font-black text-white tabular-nums truncate`}>{value}</div>
      {sub && <div className="text-[11.5px] text-emerald-200/60 leading-snug mt-0.5">{sub}</div>}
      {children}
    </div>
  );
}

export const Wait = ({ h = 160, text = "Loading real figures…" }) => (
  <div className="flex items-center justify-center rounded-xl bg-[#040a07] text-[12px] font-bold text-emerald-200/45" style={{ minHeight: h }}>
    {text}
  </div>
);
export const Nothing = ({ children }) => <p className="py-6 text-center text-[12.5px] text-emerald-200/60">{children}</p>;

export const agoText = (t) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
/** Where the figures come from and how old they are. */
export const Source = ({ children, at }) => (
  <p className="mt-2.5 text-[11px] text-emerald-200/45 leading-snug">
    {children}
    {at ? ` · read ${agoText(at)}` : ""}
  </p>
);

/** A table that scrolls sideways on small screens; head: [[label, align?, title?], …] */
export function Table({ head, children, min = 640 }) {
  return (
    <div className="overflow-x-auto -mx-3 sm:-mx-4 px-3 sm:px-4">
      <table className="w-full text-[13px] border-collapse" style={{ minWidth: min }}>
        <thead>
          <tr className="text-[11.5px] font-bold text-emerald-200/55 border-b border-emerald-900/60">
            {head.map((h, i) => (
              <th key={i} title={h[2]} className={`py-2 px-2 first:pl-0 last:pr-0 font-bold whitespace-nowrap ${h[1] === "r" ? "text-right" : "text-left"}`}>
                {h[0]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, r, className = "" }) => <td className={`py-2 px-2 first:pl-0 last:pr-0 ${r ? "text-right" : ""} ${className}`}>{children}</td>;
// a row with onClick opens what it is about: the whole row is the button (Enter / Space from the keyboard too)
export const Tr = ({ children, onClick, label }) =>
  onClick ? (
    <tr
      tabIndex={0}
      aria-label={label}
      onClick={(e) => {
        // a button or link inside the row (Compare, a coin's name…) does only its own job
        if (e.target.closest?.("button, a, input, select, textarea, label")) return;
        onClick();
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        onClick();
      }}
      className="border-b border-emerald-900/35 last:border-0 hover:bg-emerald-500/[0.07] cursor-pointer focus:outline-none focus-visible:bg-emerald-500/[0.1]"
    >
      {children}
    </tr>
  ) : (
    <tr className="border-b border-emerald-900/35 last:border-0 hover:bg-emerald-500/[0.04]">{children}</tr>
  );
