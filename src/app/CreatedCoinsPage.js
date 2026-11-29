"use client";

import React, { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Copy, Check, ExternalLink, Rocket, Coins } from "lucide-react";

export default function CreatedCoinsPage({ onOpenCreate }) {
  const { publicKey } = useWallet();
  const [coins, setCoins] = useState(new Array());
  const [copiedMint, setCopiedMint] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pump_royal_created_coins") || "[]");
      const addr = publicKey ? publicKey.toString() : "";
      setCoins(addr ? saved.filter((c) => c.creator === addr) : saved);
    } catch {
      setCoins(new Array());
    }
  }, [publicKey]);

  const copyAddr = (mint) => {
    navigator.clipboard.writeText(mint);
    setCopiedMint(mint);
    setTimeout(() => setCopiedMint(""), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#08130e] border border-emerald-500/40 rounded-2xl p-5">
        <div>
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Launched Coins Portfolio
          </h2>
          <p className="text-xs text-emerald-100/70 mt-0.5">
            Every 1,000,000,000-supply token you created on <b>pump.royal</b> with instant liquidity pool & Solscan shortcuts.
          </p>
        </div>
        <button type="button" onClick={onOpenCreate} className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl">
          <Rocket className="w-4 h-4" /> Create New Coin (0.01 SOL)
        </button>
      </div>

      {coins.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-black text-white">No coins launched from this browser yet</p>
          <p className="text-xs text-emerald-200/70 max-w-md mx-auto">
            Click <b>Create New Coin</b> to mint your first 1B-supply Solana token for 0.01 SOL—it will automatically appear here!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {coins.map((c) => (
            <div key={c.mint} className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <img src={c.image || "https://placehold.co"} alt={c.symbol} className="w-12 h-12 rounded-xl object-cover border border-emerald-500/40" />
                <div>
                  <h3 className="font-black text-sm text-white">{c.name} <span className="text-emerald-400">(${c.symbol})</span></h3>
                  <span className="text-[11px] text-emerald-200/60">Supply: 1,000,000,000 • Revoked</span>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-950 rounded-xl p-2 text-[11px]">
                <span className="truncate flex-1 text-emerald-200/80">{c.mint}</span>
                <button type="button" onClick={() => copyAddr(c.mint)} className="bg-emerald-500 text-black font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                  {copiedMint === c.mint ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedMint === c.mint ? "Copied" : "CA"}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                <a href={"https://solscan.io" + c.mint} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-800/60 text-emerald-300 py-2 rounded-xl">
                  Solscan <ExternalLink className="w-3 h-3" />
                </a>
                <a href="https://meteora.ag" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-emerald-500 text-black py-2 rounded-xl font-black">
                  Meteora <ExternalLink className="w-3 h-3" />
                </a>
                <a href="https://raydium.io" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-800/60 text-white py-2 rounded-xl">
                  Raydium <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
