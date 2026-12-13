"use client";

import React, { useState } from "react";
import { Sparkles, Copy, Check, MessageSquare, FileText, Share2, Download } from "lucide-react";
import { generateTickerLogo } from "../logoMaker";

export default function GrowthTools() {
  const [name, setName] = useState("Royal Pepe");
  const [sym, setSym] = useState("RYPE");
  const [ca, setCa] = useState("PasteYourMintAddressHere...");
  const [logoUrl, setLogoUrl] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  const copyText = (key, txt) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  const cleanSym = (sym || "ROY").toUpperCase();
  const xThread = `🚀 ${name} ($${cleanSym}) is LIVE on Solana!\n\n✅ 1,000,000,000 Fixed Supply\n✅ Mint & Freeze Authority REVOKED\n✅ 100% Community Fair Launch\n\nCA: ${ca}\nChart: https://dexscreener.com/solana/${ca}\n\n#Solana #Memecoin #$${cleanSym}`;
  const tgPin = `👑 WELCOME TO ${name.toUpperCase()} ($${cleanSym}) 👑\n\n📜 Contract (CA):\n\`${ca}\`\n\n🛡️ Safety Verified:\n• Mint Authority: REVOKED\n• Freeze Authority: REVOKED\n• Supply: 1,000,000,000\n\n📊 Live Chart: https://dexscreener.com/solana/${ca}`;
  const bioCopy = `${name} ($${cleanSym}) — Community-driven Solana SPL token. 1B fixed supply, authorities permanently revoked. CA: ${ca}`;
  const litepaper = `PROJECT: ${name} ($${cleanSym})\nCHAIN: Solana Mainnet (SPL Standard)\nSUPPLY: 1,000,000,000 (6 Decimals)\nSECURITY: Mint & Freeze Authorities Revoked at Genesis\nCONTRACT: ${ca}`;

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name..." className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-white font-bold outline-none" />
        <input value={sym} onChange={(e) => setSym(e.target.value.toUpperCase())} placeholder="Ticker ($SYMBOL)..." className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-emerald-400 font-black outline-none" />
        <input value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Token Contract (CA)..." className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-white font-mono outline-none" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* 18. 3D Coin Emblem & Logo Studio */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2.5">
          <h3 className="font-black text-white flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-yellow-400" /> 18. 3D Emblem Studio (512px)
          </h3>
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <img src={logoUrl} alt={cleanSym} className="w-14 h-14 rounded-xl border border-emerald-400 object-cover shrink-0" />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-emerald-500/15 border border-dashed border-emerald-500/40 flex items-center justify-center text-[10px] text-emerald-300 font-bold shrink-0">
                ${cleanSym}
              </div>
            )}
            <div className="space-y-1.5 flex-1">
              <button type="button" onClick={() => generateTickerLogo(cleanSym, (_, url) => setLogoUrl(url))} className="w-full bg-emerald-500 text-black font-black py-1.5 rounded-lg">
                Generate 3D Badge
              </button>
              {logoUrl && (
                <a href={logoUrl} download={`${cleanSym.toLowerCase()}-royal.png`} className="w-full inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-bold py-1.5 rounded-lg">
                  <Download className="w-3 h-3" /> Download PNG
                </a>
              )}
            </div>
          </div>
        </div>

        {/* 19. Viral X (Twitter) Launch Post */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <h3 className="font-black text-white flex items-center gap-1.5">
              <Share2 className="w-4 h-4 text-emerald-400" /> 19. Viral X / Twitter Post
            </h3>
            <pre className="bg-[#040a07] rounded-lg p-2 text-[10px] text-emerald-100/80 whitespace-pre-wrap font-sans max-h-24 overflow-y-auto">{xThread}</pre>
          </div>
          <button type="button" onClick={() => copyText("x", xThread)} className="w-full inline-flex items-center justify-center gap-1 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black py-2 rounded-lg">
            {copiedKey === "x" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === "x" ? "Copied X Post!" : "Copy X Launch Post"}
          </button>
        </div>

        {/* 20. Telegram Pinned Message */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <h3 className="font-black text-white flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-emerald-400" /> 20. Telegram Pinned Post
            </h3>
            <pre className="bg-[#040a07] rounded-lg p-2 text-[10px] text-emerald-100/80 whitespace-pre-wrap font-sans max-h-24 overflow-y-auto">{tgPin}</pre>
          </div>
          <button type="button" onClick={() => copyText("tg", tgPin)} className="w-full inline-flex items-center justify-center gap-1 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black py-2 rounded-lg">
            {copiedKey === "tg" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === "tg" ? "Copied TG Pin!" : "Copy Telegram Pin"}
          </button>
        </div>

        {/* 21. Investor Litepaper Summary Card */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <h3 className="font-black text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-400" /> 21. Token Litepaper Card
            </h3>
            <pre className="bg-[#040a07] rounded-lg p-2 text-[10px] text-emerald-100/80 whitespace-pre-wrap font-mono max-h-24 overflow-y-auto">{litepaper}</pre>
          </div>
          <button type="button" onClick={() => copyText("lp", litepaper)} className="w-full inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-black py-2 rounded-lg">
            {copiedKey === "lp" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === "lp" ? "Copied Litepaper!" : "Copy Litepaper Specs"}
          </button>
        </div>

        {/* 22. 160-Char DexScreener & X Bio */}
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <h3 className="font-black text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" /> 22. DexScreener & Social Bio
            </h3>
            <p className="bg-[#040a07] rounded-lg p-2 text-[10px] text-emerald-100/80">{bioCopy}</p>
          </div>
          <button type="button" onClick={() => copyText("bio", bioCopy)} className="w-full inline-flex items-center justify-center gap-1 bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-black py-2 rounded-lg">
            {copiedKey === "bio" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === "bio" ? "Copied Bio!" : "Copy Profile Bio"}
          </button>
        </div>
      </div>
    </div>
  );
}
