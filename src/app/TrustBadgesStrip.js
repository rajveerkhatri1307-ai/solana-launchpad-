"use client";

import React from "react";
import { ShieldCheck, Database, Cpu, BarChart3 } from "lucide-react";

const BADGES = [
  { icon: ShieldCheck, title: "Metaplex Standard", sub: "Official SPL Metadata" },
  { icon: Database, title: "Pinata IPFS", sub: "Permanent Logo Hosting" },
  { icon: Cpu, title: "100% Non-Custodial", sub: "Direct Wallet Minting" },
  { icon: BarChart3, title: "DexScreener Live", sub: "Real-Time Market Feed" },
];

export default function TrustBadgesStrip() {
  return (
    <div className="my-8 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
      {BADGES.map((b) => {
        const Icon = b.icon;
        return (
          <div key={b.title} className="bg-[#07150f] border border-emerald-900/60 rounded-xl p-3.5 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 shrink-0">
              <Icon className="w-4 h-4" />
            </div>
            <div>
              <b className="text-white block">{b.title}</b>
              <span className="text-[11px] text-emerald-200/60">{b.sub}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
