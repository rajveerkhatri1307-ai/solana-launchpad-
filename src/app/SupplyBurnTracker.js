"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { Flame, Search } from "lucide-react";

export default function SupplyBurnTracker() {
  const { connection } = useConnection();
  const [mint, setMint] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const checkBurn = async (e) => {
    e.preventDefault();
    if (!mint.trim()) return;
    setLoading(true);
    try {
      const sup = await connection.getTokenSupply(new PublicKey(mint.trim()));
      const current = sup.value.uiAmount || 0;
      const burned = Math.max(0, 1000000000 - current);
      setData({ current: current.toLocaleString(), burned: burned.toLocaleString() });
    } catch {
      alert("Invalid Mint Address—try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Flame className="w-4 h-4 text-orange-400" /> LIVE BURNED SUPPLY TRACKER (VS. 1B STANDARD)
      </div>
      <form onSubmit={checkBurn} className="flex flex-col sm:flex-row gap-2.5 mb-3">
        <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste Mint Address to check live supply..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2 text-white outline-none" />
        <button type="submit" disabled={loading} className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 text-black font-black px-4 py-2 rounded-xl">
          <Search className="w-3.5 h-3.5" /> {loading ? "Checking..." : "Check Supply"}
        </button>
      </form>
      {data && (
        <div className="grid grid-cols-2 gap-3 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <div><span className="text-emerald-200/50 block">Live Circulating Supply</span><b className="text-white text-sm">{data.current}</b></div>
          <div><span className="text-emerald-200/50 block">Burned (If 1B Initial)</span><b className="text-orange-400 text-sm">{data.burned}</b></div>
        </div>
      )}
    </div>
  );
}
