"use client";

import React, { useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { CheckCircle2, XCircle } from "lucide-react";

export default function AddressValidator() {
  const [addr, setAddr] = useState("");
  const clean = addr.trim();
  let isValid = false;
  if (clean) {
    try { isValid = PublicKey.isOnCurve(new PublicKey(clean).toBytes()) || Boolean(new PublicKey(clean)); } catch { isValid = false; }
  }

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="font-black text-emerald-400 text-sm mb-3">SOLANA ADDRESS & MINT FORMAT VALIDATOR</div>
      <div className="flex flex-col sm:flex-row gap-3 items-center">
        <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Paste any Solana address to verify Base58 checksum..." className="flex-1 w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
        {clean && (
          <span className={`inline-flex items-center gap-1.5 font-black px-4 py-2.5 rounded-xl shrink-0 ${isValid ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-400"}`}>
            {isValid ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {isValid ? "Valid Solana Address" : "Invalid Address"}
          </span>
        )}
      </div>
    </div>
  );
} 
