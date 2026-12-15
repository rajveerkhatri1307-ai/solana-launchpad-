"use client";

import React from "react";
import { Sparkles, ShieldCheck, Zap, Droplets, Crown, PieChart } from "lucide-react";

// The site's real launch terms (keep in step with the fees in the code and the Copilot facts)
const FACTS = [
  { icon: Sparkles, label: "Create a coin", value: "0.01 SOL", note: "+ ~0.018 SOL Solana rent" },
  { icon: Droplets, label: "Meteora pool fee", value: "0.005 SOL", note: "≈0.045 SOL total with 0.01 SOL liquidity" },
  { icon: PieChart, label: "Supply split", value: "79 / 20 / 1", note: "pool / creator / platform" },
  { icon: Crown, label: "King of the Hill", value: "1 SOL", note: "#1 banner for 24 hours" },
];

export default function HeroBanner({ onOpenCreate }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#050d0a] px-4 sm:px-6 py-4 sm:py-5 mb-3">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/3 -translate-x-1/2 w-[620px] h-[240px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(6,78,59,0.14) 45%, rgba(4,10,7,0) 72%)" }}
      />

      <div className="relative z-10 grid gap-4 lg:gap-6 lg:grid-cols-[1.2fr_1fr] items-center">
        <div className="space-y-2.5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 bg-[#08130e] border border-emerald-500/35 rounded-full px-3 py-1 text-[10px] sm:text-xs font-bold text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            <span>India&apos;s Premier Self-Custodial Solana Studio • Every coin, every chain</span>
          </div>

          <h1 className="font-black text-2xl sm:text-4xl md:text-5xl xl:text-6xl 2xl:text-7xl tracking-tight text-white leading-[1.05]">
            India&apos;s Best{" "}
            <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-300 bg-clip-text text-transparent">Solana Token Launchpad.</span>
          </h1>

          <p className="text-xs sm:text-base 2xl:text-lg text-emerald-100/75 leading-relaxed max-w-2xl mx-auto lg:mx-0">
            Mint your own 1,000,000,000 supply SPL token in 60 seconds for a flat <b className="text-white">0.01 SOL</b> fee—zero coding, instant
            authority revocation, and live DEX charts.
          </p>

          <div className="pt-1 flex flex-wrap items-center justify-center lg:justify-start gap-3">
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-sm sm:text-base px-5 sm:px-6 py-2.5 sm:py-3 rounded-xl shadow-lg shadow-emerald-500/25 transition"
            >
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" /> Create Coin (0.01 SOL)
            </button>
            <div className="inline-flex items-center gap-4 text-[11px] sm:text-sm text-emerald-200/75 font-bold px-1">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" /> Authorities Revoked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-yellow-400" /> Zero Bonding Curve
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
          {FACTS.map(({ icon: Icon, label, value, note }) => (
            <div key={label} className="rounded-xl bg-[#08130e]/90 border border-emerald-800/60 px-3 py-2.5 sm:px-4 sm:py-3 2xl:py-4">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wide text-emerald-300/80">
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" /> {label}
              </div>
              <div className="mt-0.5 font-black text-lg sm:text-2xl 2xl:text-3xl text-white">{value}</div>
              <div className="text-[10px] sm:text-xs text-emerald-200/55 leading-snug">{note}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
