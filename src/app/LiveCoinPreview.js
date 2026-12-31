"use client";

// Live, animated preview of the coin being launched: the logo floats, tilts and catches the light
// while rings and sparks orbit it. Animations move only transform/opacity (see globals.css).
// With no logo yet the coin is blank and says "Upload image" (a tap opens the picker when onPick is given).
import React from "react";
import { ImagePlus } from "lucide-react";
import { money } from "./currency";

const SPARKS = [
  { left: "12%", top: "62%", delay: "0s" },
  { left: "84%", top: "58%", delay: "0.9s" },
  { left: "28%", top: "80%", delay: "1.6s" },
  { left: "70%", top: "78%", delay: "0.4s" },
  { left: "50%", top: "86%", delay: "2.1s" },
];

export default function LiveCoinPreview({ logo, name, symbol, accent = "#10b981", ring = "#6ee7b7", startMcap, gradMcap, firstBuyTokens, onPick, compact = false }) {
  const ticker = (symbol || "TICKER").toUpperCase().slice(0, 10);
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-[#0b1f17] to-[#040a07] ${compact ? "p-3" : "p-4"}`}>
      {/* glow behind the coin */}
      <div
        aria-hidden="true"
        className="lc-glow pointer-events-none absolute left-1/2 top-6 -ml-24 h-48 w-48 rounded-full"
        style={{ background: `radial-gradient(circle, ${accent}66 0%, ${accent}22 45%, transparent 70%)` }}
      />
      <div className={`relative mx-auto ${compact ? "h-[7.5rem] w-[7.5rem]" : "h-44 w-44"}`}>
        {/* orbiting rings */}
        <div aria-hidden="true" className="lc-ring absolute inset-0 rounded-full border-2 border-dashed" style={{ borderColor: `${ring}66` }} />
        <div aria-hidden="true" className="lc-ring-rev absolute inset-3 rounded-full border" style={{ borderColor: `${ring}40` }} />
        {/* orbiting dots */}
        <div aria-hidden="true" className="lc-orbit absolute inset-0">
          <span className="absolute left-1/2 top-0 -ml-1.5 h-3 w-3 rounded-full" style={{ background: ring, boxShadow: `0 0 10px ${ring}` }} />
        </div>
        <div aria-hidden="true" className="lc-orbit-slow absolute inset-5">
          <span className="absolute bottom-0 left-1/2 -ml-1 h-2 w-2 rounded-full bg-white/80" />
        </div>
        {/* the coin */}
        <div className={`lc-float absolute ${compact ? "inset-6" : "inset-8"}`}>
          <div className="lc-tilt relative h-full w-full overflow-hidden rounded-[28%] border border-white/15 shadow-2xl shadow-black/60">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="h-full w-full object-cover" />
            ) : (
              <button
                type="button"
                onClick={onPick}
                disabled={!onPick}
                className="flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-[28%] border-2 border-dashed border-emerald-400/40 bg-[#06100b] text-emerald-200/80 hover:text-white disabled:cursor-default"
              >
                <ImagePlus className={compact ? "h-5 w-5" : "h-7 w-7"} />
                <span className={`${compact ? "text-[10px]" : "text-[11px]"} font-black`}>Upload image</span>
              </button>
            )}
            {logo ? <span aria-hidden="true" className="lc-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" /> : null}
          </div>
        </div>
        {SPARKS.map((s, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="lc-spark absolute h-1.5 w-1.5 rounded-full"
            style={{ left: s.left, top: s.top, animationDelay: s.delay, background: ring }}
          />
        ))}
      </div>

      <div className={`relative ${compact ? "mt-1" : "mt-2"} text-center`}>
        <div className={`truncate ${compact ? "text-base" : "text-lg"} font-black text-white`}>{name || "Your Coin"}</div>
        <div className="text-xs font-black tracking-wider" style={{ color: ring }}>${ticker}</div>
      </div>

      {/* the launch path every coin follows (fixed settings, not market data) */}
      <div className={`relative ${compact ? "mt-2 p-2" : "mt-3 p-2.5"} rounded-xl border border-emerald-900/70 bg-black/30`}>
        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-emerald-200/60">
          <span>Launch</span>
          <span>Graduation</span>
        </div>
        <div className="relative my-1.5 h-2 overflow-hidden rounded-full bg-emerald-950">
          <div className="h-full w-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-amber-300 opacity-80" />
          <span aria-hidden="true" className="lc-shine absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
        </div>
        <div className="flex items-center justify-between font-mono text-[11px] text-white">
          <span>~{money(startMcap, { digits: 0 })}</span>
          <span className="text-amber-300">~{money(gradMcap, { digits: 0 })} → Meteora</span>
        </div>
      </div>
      {firstBuyTokens > 0 && (
        <div className={`relative ${compact ? "mt-1.5" : "mt-2"} text-center text-[11px] text-emerald-200/75`}>
          Your first buy: <b className="text-white">~{firstBuyTokens.toLocaleString("en-US")}</b> {ticker}
        </div>
      )}
    </div>
  );
}
