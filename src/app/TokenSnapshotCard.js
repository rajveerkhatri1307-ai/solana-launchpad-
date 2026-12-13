"use client";

import React, { useState } from "react";
import { FileCheck, Copy, Check } from "lucide-react";

export default function TokenSnapshotCard() {
  const [name, setName] = useState("Royal Coin");
  const [mint, setMint] = useState("");
  const [copied, setCopied] = useState(false);

  const cert = `🛡️ OFFICIAL SOLANA SPL LAUNCH CERTIFICATE\nToken: ${name}\nMint CA: ${mint || "EnterMintAddress"}\nMint Authority: REVOKED ✅\nFreeze Authority: REVOKED ✅\nVerify: https://solscan.io/token/${mint || ""}`;

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <FileCheck className="w-4 h-4" /> PINNABLE TELEGRAM LAUNCH CERTIFICATE GENERATOR
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token Name" className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2 text-white outline-none" />
        <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Token Mint Address" className="bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2 text-white outline-none" />
      </div>
      <pre className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-emerald-100/85 whitespace-pre-wrap mb-3">{cert}</pre>
      <button onClick={() => { navigator.clipboard.writeText(cert); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="inline-flex items-center gap-1.5 bg-emerald-500 text-black font-black px-4 py-2 rounded-xl">
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Certificate Copied!" : "Copy Telegram Pin"}
      </button>
    </div>
  );
} 
