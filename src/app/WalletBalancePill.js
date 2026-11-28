"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Coins } from "lucide-react";

export default function WalletBalancePill() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [solBal, setSolBal] = useState(null);

  useEffect(() => {
    if (!publicKey) return setSolBal(null);
    connection.getBalance(publicKey).then((lamports) => setSolBal((lamports / LAMPORTS_PER_SOL).toFixed(3))).catch(() => {});
  }, [publicKey, connection]);

  if (!publicKey || solBal === null) return null;

  return (
    <div className="hidden sm:inline-flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 rounded-xl text-xs font-extrabold text-emerald-300">
      <Coins className="w-3.5 h-3.5 text-emerald-400" />
      <span>{solBal} SOL</span>
    </div>
  );
} 
