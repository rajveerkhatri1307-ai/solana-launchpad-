"use client";

import React from "react";
import { Sparkles, ShieldCheck, Zap, Droplets, Crown, PieChart } from "lucide-react";

// The site's real launch terms (keep in step with the fees in the code and the Copilot facts)
const FACTS = [
  { icon: Sparkles, label: "Launch a coin", value: "≈0.045 SOL", note: "0.01 SOL fee + rent + $1 first buy" },
  { icon: Droplets, label: "Graduates at", value: "~$2,000", note: "into a locked Meteora pool" },
  { icon: PieChart, label: "Creator earns", value: "50% fees", note: "+ free 2% at graduation" },
  { icon: Crown, label: "King of the Hill", value: "1 SOL", note: "#1 banner for 24 hours" },
];

export default function HeroBanner({ onOpenCreate }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#050d0a] px-4 sm:px-5 py-3 sm:py-4 mb-3">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/3 -translate-x-1/2 w-[500px] h-[190px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(6,78,59,0.14) 45%, rgba(4,10,7,0) 72%)" }}
      />

      <div className="relative z-10 grid gap-3 lg:gap-5 lg:grid-cols-[1.2fr_1fr] items-center">
        <div className="space-y-2 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 bg-[#08130e] border border-emerald-500/35 rounded-full px-2.5 py-0.5 text-[9px] sm:text-[10px] font-bold text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            <span>India&apos;s Premier Self-Custodial Solana Studio • Every coin, every chain</span>
          </div>

          <h1 className="font-black text-lg sm:text-2xl md:text-3xl xl:text-4xl 2xl:text-5xl tracking-tight text-white leading-[1.05]">
            India&apos;s Best{" "}
            <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-300 bg-clip-text text-transparent">Solana Token Launchpad.</span>
          </h1>

          <p className="text-[11px] sm:text-xs 2xl:text-sm text-emerald-100/75 leading-relaxed max-w-2xl mx-auto lg:mx-0">
            Launch a 1,000,000,000 supply coin on a Meteora bonding curve in 60 seconds for about <b className="text-white">0.045 SOL</b>. It trades
            instantly, graduates at ~$2,000 market cap into a locked pool, and you earn half of every trading fee.
          </p>

          <div className="pt-1 flex flex-wrap items-center justify-center lg:justify-start gap-3">
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-xs px-4 py-2 rounded-lg shadow-lg shadow-emerald-500/25 transition"
            >
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> Launch a Coin
            </button>
            <div className="inline-flex items-center gap-3 text-[10px] sm:text-[11px] text-emerald-200/75 font-bold px-1">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> No mint authority
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-yellow-400" /> Locked liquidity
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {FACTS.map(({ icon: Icon, label, value, note }) => (
            <div key={label} className="rounded-xl bg-[#08130e]/90 border border-emerald-800/60 px-3 py-2 sm:px-3.5 sm:py-2.5 2xl:py-3">
              <div className="flex items-center gap-1.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-emerald-300/80">
                <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400" /> {label}
              </div>
              <div className="mt-0.5 font-black text-sm sm:text-base 2xl:text-xl text-white">{value}</div>
              <div className="text-[9px] sm:text-[10px] text-emerald-200/55 leading-snug">{note}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
