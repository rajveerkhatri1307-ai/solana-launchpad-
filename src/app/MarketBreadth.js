"use client";

import React, { useMemo } from "react";
import { Activity } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

// Market breadth for the live Solana DEX coins on the page, from their real figures only.
// Shows shares and totals of money, never a coin count.
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);

export default function MarketBreadth({ coins = [], onChart }) {
  const s = useMemo(() => {
    const dex = coins.filter((c) => (c.baseToken?.address || "").length >= 32 && Number(c.priceUsd) > 0);
    const ch = dex.map((c) => num(c.priceChange?.h24)).filter((v) => v != null);
    if (ch.length < 10) return null;
    const up = ch.filter((v) => v > 0).length / ch.length;
    const sorted = [...ch].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    let buys = 0, sells = 0, vol = 0;
    for (const c of dex) {
      buys += Number(c.txns?.h1?.buys || 0);
      sells += Number(c.txns?.h1?.sells || 0);
      vol += num(c.volume?.h24) || 0;
    }
    const withH1 = dex.filter((c) => num(c.priceChange?.h1) != null);
    const best = withH1.sort((a, b) => num(b.priceChange.h1) - num(a.priceChange.h1))[0] || null;
    return { up, median, buyShare: buys + sells > 0 ? buys / (buys + sells) : null, vol, best };
  }, [coins]);

  if (!s) return null;
  const mood = s.up >= 0.55 ? ["Bullish", "text-emerald-400"] : s.up <= 0.4 ? ["Bearish", "text-red-400"] : ["Neutral", "text-amber-300"];
  const Bar = ({ v, label }) => (
    <div className="space-y-1 min-w-0">
      <div className="flex justify-between text-[11px] sm:text-xs sm:text-[11px] font-bold text-emerald-200/60">
        <span>{label}</span>
        <span className="text-white font-mono">{Math.round(v * 100)}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-red-500/60 overflow-hidden">
        <div className="h-full bg-emerald-400 rounded-full transition-all duration-700" style={{ width: `${v * 100}%` }} />
      </div>
    </div>
  );

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 shadow-xl">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-center">
        <div className="flex items-center gap-2">
          <Activity className={`w-5 h-5 ${mood[1]}`} />
          <div>
            <div className="text-[11px] sm:text-xs sm:text-[11px] font-bold text-emerald-200/50">Solana DEX mood</div>
            <div className={`text-sm font-black ${mood[1]}`}>{mood[0]}</div>
          </div>
        </div>
        <Bar v={s.up} label="Coins up 24h" />
        {s.buyShare != null ? <Bar v={s.buyShare} label="Buys vs sells 1h" /> : <div />}
        <div>
          <div className="text-[11px] sm:text-xs sm:text-[11px] font-bold text-emerald-200/50">Median 24h · Volume</div>
          <div className="text-xs font-black font-mono">
            <span className={s.median >= 0 ? "text-emerald-400" : "text-red-400"}>{s.median >= 0 ? "+" : ""}{s.median.toFixed(1)}%</span>
            <span className="text-white"> · {usd(s.vol)}</span>
          </div>
        </div>
        {s.best && (
          <button type="button" onClick={() => onChart?.(s.best)} className="text-left min-w-0">
            <div className="text-[11px] sm:text-xs sm:text-[11px] font-bold text-emerald-200/50">Top 1h mover</div>
            <div className="text-xs font-black text-white truncate">
              ${s.best.baseToken.symbol} <span className="text-emerald-400 font-mono">+{num(s.best.priceChange.h1).toFixed(1)}%</span>
            </div>
            <div className="text-[11px] sm:text-xs sm:text-[11px] font-mono text-emerald-200/60">{formatExactPrice(s.best.priceUsd)}</div>
          </button>
        )}
      </div>
    </div>
  );
}
