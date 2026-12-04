"use client";

import React, { useEffect, useState } from "react";
import { Coins, PlusCircle, Copy, Check, Droplets, ExternalLink, Sparkles } from "lucide-react";

export default function CreatedCoinsPage({ onOpenCreate }) {
  const [createdList, setCreatedList] = useState([]);
  const [copiedMint, setCopiedMint] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(saved)) setCreatedList(saved);
    } catch {}
  }, []);

  const copyAddress = (mint) => {
    if (!mint) return;
    navigator.clipboard.writeText(mint);
    setCopiedMint(mint);
    setTimeout(() => setCopiedMint(""), 1800);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Launched SPL Coins ({createdList.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Manage every token you minted on pump.royal and launch your ~0.02 SOL Meteora liquidity pool to go live for trading.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl shrink-0 transition"
        >
          <PlusCircle className="w-4 h-4" /> Create New Coin (0.01 SOL)
        </button>
      </div>

      {createdList.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-emerald-400 mx-auto" />
          <h3 className="font-black text-sm text-white">No Coins Launched Yet</h3>
          <p className="text-[11px] text-emerald-200/65 max-w-md mx-auto">
            Launch your own Solana SPL token in 30 seconds for 0.01 SOL. Once minted, your token and its ~0.02 SOL Meteora Pool creation link will appear right here.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Launch Your First Coin
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {createdList.map((item, idx) => {
            const mint = item.mint || "";
            const meteoraCreateUrl = `https://meteora.ag{encodeURIComponent(mint)}&tokenB=So11111111111111111111111111111111111111112`;

            return (
              <div
                key={mint || idx}
                className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.logoUrl ? (
                      <img
                        src={item.logoUrl}
                        alt={item.symbol}
                        className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-400 text-sm shrink-0">
                        {(item.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-black text-sm text-white truncate">
                        {item.name || "Solana Token"} <span className="text-emerald-400">(${item.symbol || "SPL"})</span>
                      </h3>
                      <span className="text-[10px] text-emerald-200/60 block">
                        Supply: {Number(item.supply || 1000000000).toLocaleString("en-US")} • 100% Ownership
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyAddress(mint)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white shrink-0"
                  >
                    {copiedMint === mint ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedMint === mint ? "Copied" : `${mint.slice(0, 4)}...${mint.slice(-4)}`}</span>
                  </button>
                </div>

                <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-black text-[11px] text-white block">Add Liquidity (~0.02 SOL)</span>
                      <span className="text-[10px] text-emerald-200/60">Create Meteora SOL pool so anyone can buy &amp; sell</span>
                    </div>
                  </div>

                  <a
                    href={meteoraCreateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-2 rounded-lg shrink-0 transition"
                  >
                    <span>Create 0.02 SOL Pool</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
