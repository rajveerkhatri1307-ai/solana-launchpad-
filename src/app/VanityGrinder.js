"use client";

import React, { useState } from "react";
import { Keypair } from "@solana/web3.js";
import { Sparkles, Copy, Check } from "lucide-react";

export default function VanityGrinder() {
  const [prefix, setPrefix] = useState("SOL");
  const [result, setResult] = useState(null);
  const [grinding, setGrinding] = useState(false);
  const [copied, setCopied] = useState(false);

  const grindAddress = () => {
    const clean = prefix.trim().slice(0, 3);
    if (!clean) return;
    setGrinding(true);
    setTimeout(() => {
      for (let i = 0; i < 40000; i++) {
        const kp = Keypair.generate();
        const pub = kp.publicKey.toBase58();
        if (pub.startsWith(clean)) {
          setResult({ publicKey: pub, secret: `[${kp.secretKey.toString()}]` });
          setGrinding(false);
          return;
        }
      }
      setGrinding(false);
      alert("Try a 2–3 letter prefix (case-sensitive, e.g., Sol or Pro) and click Grind again!");
    }, 50);
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Sparkles className="w-4 h-4 text-yellow-400" /> BROWSER VANITY SOLANA ADDRESS GENERATOR
      </div>
      <div className="flex flex-col sm:flex-row gap-2.5 text-xs mb-3">
        <input maxLength={3} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Prefix (max 3 chars, e.g. Sol)" className="w-full sm:w-56 bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
        <button onClick={grindAddress} disabled={grinding} className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-5 py-2.5 rounded-xl">
          {grinding ? "Grinding Keypair..." : "Generate Custom Address"}
        </button>
      </div>
      {result && (
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-emerald-400 font-bold">{result.publicKey}</span>
            <button onClick={() => { navigator.clipboard.writeText(result.secret); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="flex items-center gap-1 bg-emerald-500 text-black font-bold px-2.5 py-1 rounded-lg shrink-0">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? "Secret Copied" : "Copy Secret Key"}
            </button>
          </div>
          <p className="text-[11px] text-emerald-200/50">100% generated locally in your browser—import the secret array into Phantom anytime.</p>
        </div>
      )}
    </div>
  );
}
