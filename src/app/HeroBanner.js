"use client";

import React from "react";
import { Sparkles, ShieldCheck, Zap } from "lucide-react";

export default function HeroBanner({ onOpenCreate, totalCoins = 0 }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#050d0a] px-4 py-4 sm:py-6 mb-3 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[440px] h-[200px] rounded-full animate-pulse"
        style={{
          background:
            "radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(6,78,59,0.14) 45%, rgba(4,10,7,0) 72%)",
        }}
      />

      <div className="relative z-10 max-w-2xl mx-auto space-y-2">
        <div className="inline-flex items-center gap-2 bg-[#08130e] border border-emerald-500/35 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
          <span>
            India&apos;s Premier Self-Custodial Solana Studio •{" "}
            {totalCoins > 0 ? `${totalCoins.toLocaleString("en-US")} Live Markets` : "Instant Launch"}
          </span>
        </div>

        <h1 className="font-black text-xl sm:text-3xl md:text-4xl tracking-tight text-white leading-tight">
          India&apos;s Best{" "}
          <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-300 bg-clip-text text-transparent">
            Solana Token Launchpad.
          </span>
        </h1>

        <p className="text-[11px] sm:text-xs text-emerald-100/70 max-w-lg mx-auto leading-relaxed">
          Mint your own 1,000,000,000 supply SPL token in 60 seconds for a flat{" "}
          <b className="text-white">0.01 SOL</b> fee—zero coding, instant authority revocation, and live DEX charts.
        </p>

        <div className="pt-0.5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-400 hover:bg-emerald-300 text-black font-black text-xs px-4 py-2 rounded-xl shadow-lg shadow-emerald-500/25 transition"
          >
            <Sparkles className="w-3.5 h-3.5" /> Create Coin (0.01 SOL)
          </button>

          <div className="inline-flex items-center gap-3 text-[10px] sm:text-[11px] text-emerald-200/70 font-bold px-1">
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
