"use client";

import React from "react";
import { Sparkles, ShieldCheck, Zap, Droplets, Crown, PieChart } from "lucide-react";
import { useTheme, cyanize } from "./theme";

// The site's real launch terms (keep in step with the fees in the code and the Copilot facts)
const FACTS = [
  { icon: Sparkles, label: "Launch a coin", value: "≈0.045 SOL", note: "0.01 SOL fee + rent + $1 first buy", tint: "rgba(52,211,153,0.55)" },
  { icon: Droplets, label: "Graduates at", value: "~$10,000", note: "into a locked Meteora pool", tint: "rgba(56,189,248,0.55)" },
  { icon: PieChart, label: "Creator earns", value: "50% fees", note: "+ free 4% at graduation", tint: "rgba(167,139,250,0.55)" },
  { icon: Crown, label: "King of the Hill", value: "₹4,650", note: "#1 banner for 24 hours, paid in SOL", tint: "rgba(250,204,21,0.6)" },
];

// Floating sparks: position, size, delay, duration
const SPARKS = [
  ["8%", "78%", 3, 0, 7], ["22%", "18%", 2, 1.8, 8], ["41%", "84%", 2, 3.1, 6.5], ["57%", "12%", 3, 0.9, 7.5],
  ["69%", "70%", 2, 2.4, 8.5], ["83%", "26%", 3, 4.2, 7], ["93%", "62%", 2, 1.2, 6],
];

// Illumination: a turning light rim around the block, drifting aurora light behind it, a light sweep
// and rising sparks. Every animation moves only transform/opacity, so it costs no repaints.
export default function HeroBanner({ onOpenCreate }) {
  const light = useTheme() === "light";
  const paint = (css) => (light ? cyanize(css) : css);

  return (
    <section className="hero-shell relative rounded-2xl p-[1.5px] mb-3 overflow-hidden">
      {/* turning light rim */}
      <div
        aria-hidden="true"
        className="hero-rim pointer-events-none absolute left-1/2 top-1/2 w-[200%] aspect-square -translate-x-1/2 -translate-y-1/2"
        style={{
          background: paint(
            "conic-gradient(from 0deg, rgba(16,185,129,0) 0deg, rgba(52,211,153,0.95) 40deg, rgba(250,204,21,0.9) 80deg, rgba(16,185,129,0) 130deg, rgba(16,185,129,0) 180deg, rgba(45,212,191,0.9) 220deg, rgba(167,139,250,0.8) 260deg, rgba(16,185,129,0) 310deg)"
          ),
        }}
      />

      <div className="relative overflow-hidden rounded-[15px] bg-[#050d0a] px-4 sm:px-5 py-3 sm:py-4">
        {/* aurora light, drifting */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div
            className="hero-aurora-a absolute -top-28 left-[12%] w-[520px] h-[260px] rounded-full"
            style={{ background: paint("radial-gradient(closest-side, rgba(16,185,129,0.42), rgba(16,185,129,0.12) 55%, rgba(4,10,7,0))") }}
          />
          <div
            className="hero-aurora-b absolute -bottom-32 right-[6%] w-[560px] h-[280px] rounded-full"
            style={{ background: paint("radial-gradient(closest-side, rgba(45,212,191,0.32), rgba(250,204,21,0.08) 60%, rgba(4,10,7,0))") }}
          />
          <div
            className="hero-aurora-c absolute top-[20%] left-[48%] w-[340px] h-[200px] rounded-full"
            style={{ background: "radial-gradient(closest-side, rgba(250,204,21,0.16), rgba(250,204,21,0))" }}
          />
          {/* fine dot grid, fading out from the centre */}
          <div
            className="absolute inset-0 opacity-60"
            style={{
              backgroundImage: paint("radial-gradient(rgba(110,231,183,0.16) 1px, transparent 1.2px)"),
              backgroundSize: "18px 18px",
              WebkitMaskImage: "radial-gradient(ellipse at 35% 40%, #000 20%, transparent 75%)",
              maskImage: "radial-gradient(ellipse at 35% 40%, #000 20%, transparent 75%)",
            }}
          />
          {/* light sweep */}
          <div
            className="hero-sweep absolute -top-1/2 left-0 h-[200%] w-[18%]"
            style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.07) 45%, rgba(253,230,138,0.09) 55%, transparent)" }}
          />
          {SPARKS.map(([l, t, s, d, dur], i) => (
            <span
              key={i}
              className="hero-spark absolute rounded-full"
              style={{
                left: l,
                top: t,
                width: s,
                height: s,
                background: i % 3 === 0 ? "#fde68a" : light ? "#34d399" : "#6ee7b7",
                boxShadow: `0 0 ${s * 4}px ${s}px ${i % 3 === 0 ? "rgba(253,230,138,0.6)" : light ? "rgba(52,211,153,0.6)" : "rgba(110,231,183,0.6)"}`,
                animationDelay: `${d}s`,
                animationDuration: `${dur}s`,
              }}
            />
          ))}
        </div>

        <div className="relative z-10 grid gap-3 lg:gap-5 lg:grid-cols-[1.2fr_1fr] items-center">
          <div className="space-y-2 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 bg-[#08130e]/80 border border-emerald-500/40 rounded-full px-2.5 py-0.5 text-[9px] sm:text-[10px] font-bold text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.18)]">
              <span className="relative flex w-1.5 h-1.5">
                <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping" />
                <span className="relative w-1.5 h-1.5 rounded-full bg-emerald-400" />
              </span>
              <span>India&apos;s Premier Self-Custodial Solana Studio • Every coin, every chain</span>
            </div>

            <h1 className="font-black text-lg sm:text-2xl md:text-3xl xl:text-4xl 2xl:text-5xl tracking-tight text-white leading-[1.05]">
              India&apos;s Best{" "}
              <span className="hero-title relative inline-block">
                <span className="bg-gradient-to-r from-emerald-300 via-yellow-200 to-teal-300 bg-clip-text text-transparent">Solana Token Launchpad.</span>
                {/* glint crossing the words */}
                <span aria-hidden="true" className="hero-glint pointer-events-none absolute inset-y-0 -left-1/4 w-1/4" />
              </span>
            </h1>

            <p className="text-[11px] sm:text-xs 2xl:text-sm text-emerald-100/75 leading-relaxed max-w-2xl mx-auto lg:mx-0">
              Launch a 1,000,000,000 supply coin on a Meteora bonding curve in 60 seconds for about <b className="text-white">0.045 SOL</b>. It trades
              instantly, graduates at ~$10,000 market cap into a locked pool, and you earn half of every trading fee.
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center lg:justify-start gap-3">
              <button
                type="button"
                onClick={onOpenCreate}
                className="hero-cta group relative inline-flex items-center gap-2 overflow-hidden bg-gradient-to-r from-emerald-400 via-emerald-300 to-teal-300 hover:from-emerald-300 hover:to-emerald-200 text-black font-black text-xs px-4 py-2 rounded-lg shadow-[0_0_22px_rgba(52,211,153,0.45)] transition-transform hover:-translate-y-0.5 active:translate-y-0"
              >
                <span aria-hidden="true" className="hero-cta-shine pointer-events-none absolute inset-y-0 -left-1/3 w-1/3" />
                <Sparkles className="relative w-3.5 h-3.5 sm:w-4 sm:h-4" /> <span className="relative">Launch a Coin</span>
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
            {FACTS.map(({ icon: Icon, label, value, note, tint }) => (
              <div
                key={label}
                className="hero-fact group relative overflow-hidden rounded-xl bg-[#08130e]/80 border border-emerald-800/60 hover:border-emerald-500/60 px-3 py-2 sm:px-3.5 sm:py-2.5 2xl:py-3 transition-transform duration-300 hover:-translate-y-0.5"
              >
                {/* top light edge and a soft glow in the card's colour */}
                <span aria-hidden="true" className="absolute inset-x-3 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${paint(tint)}, transparent)` }} />
                <span
                  aria-hidden="true"
                  className="absolute -top-10 -right-10 w-24 h-24 rounded-full opacity-60 group-hover:opacity-100 transition-opacity duration-300"
                  style={{ background: `radial-gradient(closest-side, ${paint(tint).replace(/[\d.]+\)$/, "0.22)")}, transparent)` }}
                />
                <div className="relative flex items-center gap-1.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-emerald-300/80">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md border border-emerald-500/30 bg-emerald-500/10">
                    <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-300" />
                  </span>
                  {label}
                </div>
                <div className="relative mt-0.5 font-black text-sm sm:text-base 2xl:text-xl text-white">{value}</div>
                <div className="relative text-[9px] sm:text-[10px] text-emerald-200/55 leading-snug">{note}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
