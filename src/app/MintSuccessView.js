"use client";

import React, { useState } from "react";
import { Copy, Check, ExternalLink, Share2 } from "lucide-react";

export default function MintSuccessView({ name, symbol, mintAddress }) {
  const [copied, setCopied] = useState(false);
  const shareText = encodeURIComponent(
    `Just launched $${symbol} (${name}) on Solana with 1B fixed supply & 100% revoked authorities! Mint: ${mintAddress}`
  );

  return (
    <div className="space-y-3 text-xs">
      <p className="text-emerald-400 font-black text-sm">✓ Minted 1,000,000,000 {name} (${symbol})!</p>
      <div className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5">
        <span className="truncate flex-1">{mintAddress}</span>
        <button
          type="button"
          onClick={() => { navigator.clipboard.writeText(mintAddress); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          className="flex items-center gap-1 bg-emerald-500 text-black font-bold px-2.5 py-1 rounded-lg"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1 text-emerald-100/80">
        <p className="font-bold text-white">Make Your Coin Tradeable on Meteora (~0.02 SOL Fee):</p>
        <p>1. Deposit <b className="text-emerald-400">960,000,000 {symbol} (96%)</b> + starting SOL on Meteora.</p>
        <p>2. Keep <b className="text-emerald-400">40,000,000 {symbol} (4%)</b> in your wallet.</p>
      </div>
      <a href="https://meteora.ag" target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl">
        Open Meteora Pool (~0.02 SOL) <ExternalLink className="w-4 h-4" />
      </a>
      <div className="grid grid-cols-2 gap-2">
        <a href={"https://solscan.io/token/" + mintAddress + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-emerald-400">
          Solscan Holders <ExternalLink className="w-3.5 h-3.5" />
        </a>
        <a href={"https://x.com/intent/tweet?text=" + shareText} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] border border-emerald-800/60 font-bold py-2.5 rounded-xl text-white">
          Share on X <Share2 className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
}
