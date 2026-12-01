"use client";

import React from "react";
import { ShieldCheck, Zap, Crown, Coins } from "lucide-react";

export default function PlatformStatsStrip({ totalMarkets = 0, onOpenCreate }) {
  const stats = [
    {
      icon: Zap,
      label: "Flat Launch Fee",
      value: "0.01 SOL",
      sub: "10x–30x cheaper than competitors",
    },
    {
      icon: ShieldCheck,
      label: "Custody & Security",
      value: "100% Non-Custodial",
      sub: "Auto Mint & Freeze Revoke",
    },
    {
      icon: Coins,
      label: "Tracked Markets",
      value: totalMarkets > 0 ? totalMarkets.toLocaleString("en-US") + "+" : "1,800+",
      sub: "Real-time multi-chain & Solana",
    },
    {
      icon: Crown,
      label: "Spotlight Revenue",
      value: "0.25 SOL / 24h",
      sub: "King of the Hill placement",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
      {stats.map((s) => {
        const Icon = s.icon;
        return (
          <button
            key={s.label}
            type="button"
            onClick={onOpenCreate}
            className="bg-[#08130e] hover:bg-emerald-950/40 border border-emerald-900/60 hover:border-emerald-500/50 rounded-xl p-2.5 text-left transition"
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-300/80">
              <Icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{s.label}</span>
            </div>
            <p className="font-black text-xs sm:text-sm text-white mt-1">{s.value}</p>
            <p className="text-[10px] text-emerald-100/60 truncate mt-0.5">{s.sub}</p>
          </button>
        );
      })}
    </div>
  );
}
