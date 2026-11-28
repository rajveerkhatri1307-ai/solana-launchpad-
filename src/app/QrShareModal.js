"use client";

import React, { useState } from "react";
import { QrCode, Copy, Check } from "lucide-react";

export default function QrShareModal() {
  const [mint, setMint] = useState("");
  const [copied, setCopied] = useState(false);

  const clean = mint.trim();
  const solscanUrl = clean ? "https://" + "solscan.io/token/" + clean : "";
  const qrImg = clean ? "https://" + "://qrserver.com" + encodeURIComponent(solscanUrl) : "";

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <QrCode className="w-4 h-4" /> MOBILE QR CODE & VIRAL LINK GENERATOR
      </div>
      <div className="flex flex-col sm:flex-row gap-4 items-center text-xs">
        <div className="flex-1 w-full space-y-2.5">
          <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste Token Mint Address to generate QR..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
          {clean && (
            <button onClick={() => { navigator.clipboard.writeText(solscanUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="inline-flex items-center gap-1.5 bg-emerald-500 text-black font-black px-4 py-2 rounded-xl">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Solscan Link Copied" : "Copy Shareable Link"}
            </button>
          )}
        </div>
        {qrImg && <img src={qrImg} alt="Token QR" className="w-28 h-28 rounded-xl border-2 border-emerald-400 bg-white p-1.5 shrink-0" />}
      </div>
    </div>
  );
}
