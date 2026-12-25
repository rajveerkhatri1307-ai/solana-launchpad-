"use client";

// Small shared pieces of Chart Lab's tools: how a price, a move, a time and a track record are written.
import React from "react";
import { formatExactPrice } from "../chartHelpers";
import { fmtPct } from "../pctFormat";

export const fp = (v) => (Number.isFinite(v) && v > 0 ? formatExactPrice(v) : "—");
export const pc = (v, d = 1) => (v == null || !Number.isFinite(v) ? "—" : Math.abs(v) >= 100 ? fmtPct(v) : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
export const tone = (v) => (v > 0 ? "text-emerald-300" : v < 0 ? "text-red-300" : "text-emerald-100");
/** A candle's moment in the visitor's time; a daily candle is a UTC day and has no clock time. */
export const when = (t, step) =>
  step >= 86400
    ? new Date(t * 1000).toLocaleDateString(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })
    : new Date(t * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const inputCls = "w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-[13px] text-white outline-none focus:border-emerald-400";

export const Note = ({ children }) => <p className="text-[11.5px] leading-snug text-emerald-200/50">{children}</p>;
export const Need = ({ n, have }) => <p className="py-4 text-[12.5px] text-emerald-200/60">This needs at least {n} real candles; the chart has {have}. Try a shorter candle size.</p>;
export const Head = ({ children, right }) => (
  <div className="flex items-baseline justify-between gap-2">
    <h4 className="text-[12.5px] font-black text-white">{children}</h4>
    {right && <span className="text-[11.5px] text-emerald-200/50">{right}</span>}
  </div>
);
export function Row({ l, children, onClick, on, title }) {
  const cls = `w-full flex items-center justify-between gap-3 py-1.5 border-b border-emerald-900/35 last:border-0 text-[12.5px] text-left ${onClick ? "hover:bg-emerald-500/[0.06] cursor-pointer" : ""} ${on ? "bg-emerald-500/10" : ""}`;
  const body = (
    <>
      <span className="min-w-0 text-emerald-200/70">{l}</span>
      <span className="shrink-0 text-right text-white tabular-nums">{children}</span>
    </>
  );
  return onClick ? (
    <button type="button" title={title} onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <div title={title} className={cls}>
      {body}
    </div>
  );
}
export function Tile({ l, v, sub, cls = "text-white" }) {
  return (
    <div className="min-w-0 rounded-xl bg-[#040a07] px-2.5 py-2">
      <p className="text-[11.5px] text-emerald-200/60 truncate">{l}</p>
      <p className={`${String(v).length > 16 ? "text-[13px]" : "text-[15px]"} leading-tight font-black tabular-nums break-words ${cls}`}>{v}</p>
      {sub && <p className="text-[11px] text-emerald-200/50 leading-snug mt-0.5">{sub}</p>}
    </div>
  );
}

/**
 * How often something went its way before going as far the other way, beside a coin toss (the tick at half).
 * s = { n, won, rate }
 */
export function Record({ s, name, hint }) {
  const few = !s || s.n < 10;
  return (
    <div className="py-1.5 border-b border-emerald-900/35 last:border-0" title={hint}>
      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="min-w-0 text-emerald-200/75">{name}</span>
        <span className="shrink-0 tabular-nums font-bold text-white">{s?.n ? `${s.won} of ${s.n}${few ? "" : ` · ${Math.round(s.rate)}%`}` : "never here"}</span>
      </div>
      {s?.n > 0 && (
        <div className="relative mt-1 h-1.5 rounded-full bg-emerald-950 overflow-hidden" role="img" aria-label={`${Math.round(s.rate)}%, a coin toss is 50%`}>
          <span className={`absolute inset-y-0 left-0 rounded-full ${few ? "bg-emerald-200/25" : "bg-[#5b8def]"}`} style={{ width: `${s.rate}%` }} />
          <span className="absolute inset-y-0 left-1/2 w-px bg-white/80" />
        </div>
      )}
    </div>
  );
}
export const RecordNote = () => <Note>&ldquo;Went its way&rdquo; = price moved that far in the expected direction before moving as far against it, so a coin toss gets about half (the white mark). Under 10 cases is too few to judge.</Note>;
