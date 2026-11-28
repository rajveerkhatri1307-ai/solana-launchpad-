"use client";

import React, { useState } from "react";
import { Copy, Check, ListFilter } from "lucide-react";

export default function BulkCaCopier({ coins }) {
  const [copied, setCopied] = useState(false);
  const top10 = coins.slice(0, 10);
  if (top10.length === 0) return null;

  const copyAll = () => {
    const text = top10.map((c, i) => `${i + 1}. $${c.baseToken.symbol}: ${c.baseToken.address}`).join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
      <div className="flex items-center gap-2 font-black text-emerald-400">
        <ListFilter className="w-4 h-4" /> ALPHA CALLER EXPORT: COPY TOP {top10.length} SOLANA CONTRACT ADDRESSES
      </div>
      <button onClick={copyAll} className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2.5 rounded-xl shrink-0">
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? "Copied Top 10 CAs!" : "Copy Top 10 CAs"}
      </button>
    </div>
  );
} 
