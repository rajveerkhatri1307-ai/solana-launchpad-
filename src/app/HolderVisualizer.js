"use client";

import React, { useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { PieChart, Search } from "lucide-react";

export default function HolderVisualizer() {
  const { connection } = useConnection();
  const [mint, setMint] = useState("");
  const [holders, setHolders] = useState(new Array());
  const [loading, setLoading] = useState(false);

  const inspectHolders = async (e) => {
    e.preventDefault();
    if (!mint.trim()) return;
    setLoading(true);
    try {
      const pub = new PublicKey(mint.trim());
      const [top, sup] = await Promise.all([connection.getTokenLargestAccounts(pub), connection.getTokenSupply(pub)]);
      const total = sup.value.uiAmount || 1;
      setHolders(top.value.slice(0, 5).map((h) => ({ addr: h.address.toString(), pct: (((h.uiAmount || 0) / total) * 100).toFixed(2) })));
    } catch {
      alert("Invalid Mint Address or RPC busy—try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <PieChart className="w-4 h-4" /> LIVE TOP-5 HOLDER DISTRIBUTION SCANNER
      </div>
      <form onSubmit={inspectHolders} className="flex flex-col sm:flex-row gap-2.5 mb-4">
        <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste Token Mint Address to scan top holders..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
        <button type="submit" disabled={loading} className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 text-black font-black px-5 py-2.5 rounded-xl">
          <Search className="w-3.5 h-3.5" /> {loading ? "Scanning..." : "Scan Holders"}
        </button>
      </form>
      {holders.length > 0 && (
        <div className="space-y-2">
          {holders.map((h, i) => (
            <div key={h.addr} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5">
              <div className="flex justify-between mb-1">
                <span className="text-emerald-200/80">#{i + 1} {h.addr.slice(0, 6)}...{h.addr.slice(-4)}</span>
                <b className="text-emerald-400">{h.pct}%</b>
              </div>
              <div className="w-full h-1.5 bg-emerald-950 rounded-full"><div className="h-full bg-emerald-400 rounded-full" style={{ width: Math.min(100, Number(h.pct)) + "%" }} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
} 
