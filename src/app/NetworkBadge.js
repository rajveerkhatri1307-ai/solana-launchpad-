"use client";

import React from "react";
import { useConnection } from "@solana/wallet-adapter-react";

export default function NetworkBadge() {
  const { connection } = useConnection();
  const isDevnet = connection.rpcEndpoint.includes("devnet");

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${
        isDevnet
          ? "bg-yellow-500/15 text-yellow-300 border-yellow-500/40"
          : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
      }`}
    >
      ● {isDevnet ? "Devnet Test Mode" : "Solana Mainnet"}
    </span>
  );
} 
