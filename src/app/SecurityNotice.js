"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";

export default function SecurityNotice() {
  return (
    <div className="my-8 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 p-4 flex items-center gap-3 text-xs text-emerald-100/80">
      <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
      <span>
        <b className="text-white">Security Guarantee:</b> CreateCrypto is 100% non-custodial. We will never ask for your 12-word seed phrase, and every transaction requires your explicit Phantom/Solflare approval.
      </span>
    </div>
  );
} 
