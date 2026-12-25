"use client";

import React from "react";
import { ShieldCheck, Zap } from "lucide-react";
import ContactEmail from "./ContactEmail";

export default function ComplianceFooter() {
  return (
    <footer className="mt-12 border-t border-emerald-900/50 bg-[#030806] py-8 px-4 text-xs text-emerald-200/50">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 font-black text-white text-sm">
          <Zap className="w-4 h-4 text-emerald-400" /> Create<span className="text-emerald-400">Crypto</span>
        </div>
        <p className="text-center md:text-right max-w-2xl text-[11px] leading-relaxed flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          Non-custodial: coins are created and traded from your own wallet (trades routed by Jupiter and LI.FI); we never hold your funds.
        </p>
      </div>
      <div className="max-w-7xl mx-auto mt-3 flex flex-col md:flex-row items-center justify-between gap-2 text-[10px] text-emerald-200/35">
        <ContactEmail className="text-[11px] text-emerald-200/60" label="Contact & reports" />
        <span className="text-center md:text-right">Charts powered by TradingView Lightweight Charts™ · Copyright © TradingView, Inc.</span>
      </div>
    </footer>
  );
} 
