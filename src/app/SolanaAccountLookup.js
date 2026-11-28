"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Search, UserCheck } from "lucide-react";

export default function SolanaAccountLookup() {
  const { connection } = useConnection();
  const [addr, setAddr] = useState("");
  const [resData, setResData] = useState(null);
  const [loading, setLoading] = useState(false);

  const lookup = async (e) => {
    e.preventDefault();
    if (!addr.trim()) return;
    setLoading(true);
    try {
      const info = await connection.getAccountInfo(new PublicKey(addr.trim()));
      if (!info) return setResData({ sol: "0", type: "Unfunded / New Wallet" });
      setResData({
        sol: (info.lamports / LAMPORTS_PER_SOL).toFixed(4),
        type: info.executable ? "Smart Contract / Program" : "Wallet / Token Account",
      });
    } catch {
      alert("Invalid Solana address.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <UserCheck className="w-4 h-4" /> LIVE SOLANA WALLET & CONTRACT INSPECTOR
      </div>
      <form onSubmit={lookup} className="flex flex-col sm:flex-row gap-2.5 mb-3">
        <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Paste any Solana Wallet or Mint Address..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2 text-white outline-none" />
        <button type="submit" disabled={loading} className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 text-black font-black px-4 py-2 rounded-xl">
          <Search className="w-3.5 h-3.5" /> {loading ? "Scanning..." : "Check Address"}
        </button>
      </form>
      {resData && (
        <div className="grid grid-cols-2 gap-3 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <div><span className="text-emerald-200/50 block">Live SOL Balance</span><b className="text-emerald-400 text-sm">{resData.sol} SOL</b></div>
          <div><span className="text-emerald-200/50 block">On-Chain Account Type</span><b className="text-white text-sm">{resData.type}</b></div>
        </div>
      )}
    </div>
  );
}
