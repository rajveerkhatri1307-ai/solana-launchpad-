"use client";

import React, { useState } from "react";
import { X, PieChart, Copy, Check, Rocket } from "lucide-react";

export default function TokenomicsModal({ open, onClose, onOpenCreate }) {
  const [name, setName] = useState("Royal Coin");
  const [ticker, setTicker] = useState("ROYAL");
  const [lpPct, setLpPct] = useState(90);
  const [airdropPct, setAirdropPct] = useState(5);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const teamPct = Math.max(0, 100 - lpPct - airdropPct);
  const total = 1000000000;
  const fmt = (pct) => Math.round((total * pct) / 100).toLocaleString("en-US");

  const summaryText =
    `👑 ${name} ($${ticker.toUpperCase()}) Official Tokenomics\n` +
    `• Total Fixed Supply: 1,000,000,000 $${ticker.toUpperCase()}\n` +
    `• Liquidity Pool (${lpPct}%): ${fmt(lpPct)}\n` +
    `• Community Airdrop (${airdropPct}%): ${fmt(airdropPct)}\n` +
    `• Ecosystem & Marketing (${teamPct}%): ${fmt(teamPct)}\n` +
    `• Security: Mint & Freeze Authorities 100% Revoked\n` +
    `• Minted on pump.royal`;

  const copySheet = () => {
    navigator.clipboard.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-md p-5 space-y-3.5 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-2.5">
          <h3 className="font-black text-sm text-white flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-emerald-400" /> 1B Tokenomics Sheet Builder
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-emerald-200/70 block mb-1">Coin Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white font-bold outline-none" />
          </div>
          <div>
            <label className="text-[10px] text-emerald-200/70 block mb-1">Ticker</label>
            <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} maxLength={8} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-emerald-400 font-black outline-none" />
          </div>
        </div>

        <div className="space-y-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <div className="flex justify-between text-[11px]">
            <span className="text-emerald-200/80">Liquidity Pool: <b className="text-white">{lpPct}%</b></span>
            <span className="text-emerald-400 font-bold">{fmt(lpPct)}</span>
          </div>
          <input type="range" min="50" max="98" value={lpPct} onChange={(e) => { const v = Number(e.target.value); setLpPct(v); if (v + airdropPct > 100) setAirdropPct(100 - v); }} className="w-full accent-emerald-500" />

          <div className="flex justify-between text-[11px] pt-1">
            <span className="text-emerald-200/80">Community Airdrop: <b className="text-white">{airdropPct}%</b></span>
            <span className="text-emerald-400 font-bold">{fmt(airdropPct)}</span>
          </div>
          <input type="range" min="0" max={100 - lpPct} value={airdropPct} onChange={(e) => setAirdropPct(Number(e.target.value))} className="w-full accent-emerald-500" />

          <div className="flex justify-between text-[11px] pt-1 border-t border-emerald-900/50">
            <span className="text-emerald-200/80">Ecosystem & Marketing: <b className="text-white">{teamPct}%</b></span>
            <span className="text-yellow-300 font-bold">{fmt(teamPct)}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={copySheet} className="flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700/60 text-emerald-300 font-bold py-2.5 rounded-xl">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied Sheet!" : "Copy Tokenomics"}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              if (onOpenCreate) onOpenCreate();
            }}
            className="flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black py-2.5 rounded-xl"
          >
            <Rocket className="w-3.5 h-3.5" /> Mint Now
          </button>
        </div>
      </div>
    </div>
  );
}
