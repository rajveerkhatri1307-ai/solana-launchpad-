"use client";

// The order box's controls, styled like a big exchange's: slanted Long / Short halves, a leverage slider that colours
// with the risk (green → yellow → red) with marks at the usual steps, and a size slider with diamond marks at
// 0/25/50/75/100% and a bubble showing the value while dragging. Only looks: every value still goes through the
// order box's own setters (setSide, setLev, setPctOf), so what is sent to Lighter is unchanged.
import React, { useState } from "react";

const LONG = "#16c784";
const SHORT = "#ea3943";

export function riskOf(lev) {
  if (lev <= 3) return { label: "Low risk", color: LONG };
  if (lev <= 10) return { label: "Medium risk", color: "#f0b90b" };
  if (lev <= 25) return { label: "High risk", color: "#f7931a" };
  return { label: "Extreme risk", color: SHORT };
}

// Long / Short as two slanted halves, the picked one filled with a soft glow
export function SideSwitch({ isLong, onLong, onShort, compact, longLabel = "Buy / Long", shortLabel = "Sell / Short" }) {
  const h = compact ? "h-9 text-[13px]" : "h-11 text-[14.5px]";
  const cut = compact ? 9 : 12;
  return (
    <div className="flex" role="group" aria-label="Side">
      <button
        type="button"
        onClick={onLong}
        aria-pressed={isLong}
        className={`${h} flex-1 font-black tracking-wide transition-[filter,opacity] duration-150 ${isLong ? "text-white" : "text-[#16c784] opacity-80 hover:opacity-100"}`}
        style={{
          clipPath: `polygon(0 0, 100% 0, calc(100% - ${cut}px) 100%, 0 100%)`,
          background: isLong ? `linear-gradient(180deg, #22d993, ${LONG})` : "rgba(22,199,132,0.10)",
          borderRadius: "10px 0 0 10px",
          boxShadow: isLong ? "inset 0 1px 0 rgba(255,255,255,.25)" : undefined,
        }}
      >
        {longLabel}
      </button>
      <button
        type="button"
        onClick={onShort}
        aria-pressed={!isLong}
        className={`${h} flex-1 -ml-[6px] font-black tracking-wide transition-[filter,opacity] duration-150 ${!isLong ? "text-white" : "text-[#ea3943] opacity-80 hover:opacity-100"}`}
        style={{
          clipPath: `polygon(${cut}px 0, 100% 0, 100% 100%, 0 100%)`,
          background: !isLong ? `linear-gradient(180deg, #ff5a66, ${SHORT})` : "rgba(234,57,67,0.10)",
          borderRadius: "0 10px 10px 0",
          boxShadow: !isLong ? "inset 0 1px 0 rgba(255,255,255,.22)" : undefined,
        }}
      >
        {shortLabel}
      </button>
    </div>
  );
}

// A slider drawn by us over a real <input type="range"> (keyboard and screen readers keep working)
export function MarkSlider({ value, min = 0, max = 100, step = 1, onChange, marks = [], color = LONG, gradient = null, format = (v) => `${v}`, disabled, ariaLabel, markLabel = (v) => `${v}` }) {
  const [drag, setDrag] = useState(false);
  const span = max - min || 1;
  const at = (v) => Math.max(0, Math.min(100, ((v - min) / span) * 100));
  const pct = at(value);
  return (
    <div className={`select-none ${disabled ? "opacity-40" : ""}`}>
      <div className="relative h-7">
        {/* track: the full colour ramp, the part past the value covered */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[5px] rounded-full overflow-hidden bg-white/10">
          <div className="absolute inset-0 rounded-full" style={{ background: gradient || color }} />
          <div className="absolute top-0 bottom-0 right-0 bg-[#1a2a22]" style={{ width: `${100 - pct}%` }} />
        </div>
        {marks.map((mk) => {
          const on = value >= mk;
          return (
            <span
              key={mk}
              aria-hidden="true"
              className="absolute top-1/2 w-[11px] h-[11px] rotate-45 rounded-[2px] border-2"
              style={{ left: `${at(mk)}%`, transform: "translate(-50%, -50%) rotate(45deg)", background: on ? (gradient ? "#fff" : color) : "#0b1611", borderColor: on ? (gradient ? "#fff" : color) : "rgba(255,255,255,0.28)" }}
            />
          );
        })}
        <span
          aria-hidden="true"
          className="absolute top-1/2 w-[18px] h-[18px] rounded-full bg-white border-[3px] shadow-[0_0_0_4px_rgba(255,255,255,0.08)]"
          style={{ left: `${pct}%`, transform: "translate(-50%, -50%)", borderColor: color }}
        />
        {drag && !disabled && (
          <span className="absolute -top-6 px-1.5 py-0.5 rounded-md text-[11px] font-black text-black whitespace-nowrap" style={{ left: `${pct}%`, transform: "translateX(-50%)", background: color }}>
            {format(value)}
          </span>
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerDown={() => setDrag(true)}
          onPointerUp={() => setDrag(false)}
          onPointerCancel={() => setDrag(false)}
          onBlur={() => setDrag(false)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </div>
      {marks.length > 0 && (
        <div className="relative h-4">
          {marks.map((mk) => (
            <button
              key={mk}
              type="button"
              disabled={disabled}
              onClick={() => onChange(mk)}
              className={`absolute top-0 text-[10px] font-black ${value >= mk ? "text-white/85" : "text-white/40 hover:text-white"}`}
              style={{ left: `${at(mk)}%`, transform: mk === min ? "none" : mk === max ? "translateX(-100%)" : "translateX(-50%)" }}
            >
              {markLabel(mk)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// the leverage marks for a market whose maximum is `max`: evenly spaced like an exchange's (1×, 10×, 20×… 50×)
export function levMarks(max) {
  if (max <= 1) return [1];
  const parts = max % 4 === 0 ? 4 : max % 5 === 0 ? 5 : 4;
  const out = [1];
  for (let i = 1; i < parts; i++) out.push(Math.max(1, Math.round((max * i) / parts)));
  out.push(max);
  return [...new Set(out)].sort((a, b) => a - b);
}
export const LEV_GRADIENT = `linear-gradient(90deg, ${LONG} 0%, #f0b90b 45%, #f7931a 70%, ${SHORT} 100%)`;
