"use client";

import React from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Wallet, ExternalLink } from "lucide-react";

export default function ConnectBanner() {
  const { publicKey } = useWallet();
  if (publicKey) return null;

  return (
    <div className="mb-8 rounded-2xl bg-[#07150f] border border-emerald-900/70 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
      <span className="text-emerald-100/80 flex items-center gap-2">
        <Wallet className="w-4 h-4 text-emerald-400 shrink-0" /> New to Solana? Install a wallet in 30 seconds to mint & hold tokens:
      </span>
      <div className="flex gap-2 shrink-0">
        <a href={"https://" + "phantom.app"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 font-bold px-3 py-1.5 rounded-lg transition">
          Get Phantom <ExternalLink className="w-3 h-3" />
        </a>
        <a href={"https://" + "solflare.com"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-200 font-bold px-3 py-1.5 rounded-lg transition">
          Get Solflare <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
} 
