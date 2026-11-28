"use client";

import React from "react";
import { Zap, Shield, BarChart2 } from "lucide-react";

const CARDS = [
  { icon: Zap, title: "10-Second SPL Mint", desc: "Deploy your token directly to your Phantom wallet with custom supply and 6 decimals in one signature." },
  { icon: Shield, title: "1-Click Authority Revoke", desc: "Permanently revoke Mint & Freeze authorities during creation so buyers see green safety badges on Solscan." },
  { icon: BarChart2, title: "Live Market Terminal", desc: "Track top Solana movers, live candlestick charts, holder distributions, and Raydium liquidity metrics." },
];

export default function FeatureHighlightsGrid() {
  return (
    <div className="my-8 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
      {CARDS.map((c) => {
        const Icon = c.icon;
        return (
          <div key={c.title} className="bg-[#07150f] border border-emerald-800/60 hover:border-emerald-400/60 rounded-2xl p-5 transition">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-3">
              <Icon className="w-4 h-4" />
            </div>
            <h3 className="font-black text-sm text-white mb-1">{c.title}</h3>
            <p className="text-emerald-100/70 leading-relaxed">{c.desc}</p>
          </div>
        );
      })}
    </div>
  );
} 
