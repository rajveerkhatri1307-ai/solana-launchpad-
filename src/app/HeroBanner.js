"use client";

import React from "react";
import { Sparkles, ShieldCheck, Zap } from "lucide-react";

export default function HeroBanner({ onOpenCreate, totalCoins = 0 }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#050d0a] px-4 py-7 sm:py-10 mb-4 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[540px] h-[280px] rounded-full animate-pulse"
        style={{
          background:
            "radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(6,78,59,0.14) 45%, rgba(4,10,7,0) 72%)",
        }}
      />

      <div className="relative z-10 max-w-2xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 bg-[#08130e] border border-emerald-500/35 rounded-full px-3 py-1 text-[10px] sm:text-[11px] font-bold text-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
          <span>
            Solana Mainnet • 100% Self-Custodial •{" "}
            {totalCoins > 0 ? `${totalCoins.toLocaleString("en-US")} Live Markets` : "Instant Launch"}
          </span>
        </div>

        <h1 className="font-black text-2xl sm:text-4xl md:text-5xl tracking-tight text-white leading-[1.12]">
          Every Edge.{" "}
          <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-300 bg-clip-text text-transparent">
            One Royal Terminal.
          </span>
        </h1>

        <p className="text-xs sm:text-sm text-emerald-100/70 max-w-lg mx-auto leading-relaxed">
          Launch your own 1,000,000,000 supply Solana SPL token in 60 seconds for a flat{" "}
          <b className="text-white">0.01 SOL</b> fee—with automatic authority revocation and real-time DEX candlesticks.
        </p>

        <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-500/25 transition"
          >
            <Sparkles className="w-4 h-4" /> Create Coin (0.01 SOL)
          </button>

          <div className="inline-flex items-center gap-3 text-[11px] text-emerald-200/70 font-bold px-2">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Authorities Revoked
            </span>
            <span className="inline-flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-yellow-400" /> Zero Bonding Curve
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
