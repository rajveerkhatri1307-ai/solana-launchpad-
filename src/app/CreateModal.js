"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { X, ShieldCheck, Lock } from "lucide-react";
import { launchSolanaToken } from "./mintToken";
import LogoPickerBox from "./LogoPickerBox";
import MintSuccessView from "./MintSuccessView";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [desc, setDesc] = useState("");
  const [twitter, setTwitter] = useState("");
  const [website, setWebsite] = useState("");
  const [telegram, setTelegram] = useState("");

  const [logoFile, setLogoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [minting, setMinting] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState(null);

  const handleLaunch = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your Solana wallet first!");
    if (!name.trim() || !symbol.trim()) return alert("Please enter Coin Name and Ticker.");
    if (!logoFile) return alert("Please Add Photo or click Auto-Generate at the bottom.");

    setMinting(true);
    setStatus("Pinning metadata & logo to IPFS...");
    try {
      const minted = await launchSolanaToken({
        connection,
        wallet,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        description: desc.trim(),
        twitter: twitter.trim(),
        website: website.trim(),
        telegram: telegram.trim(),
        imageFile: logoFile,
        onStatus: setStatus,
      });

      try {
        const prev = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
        const entry = {
          name: name.trim(),
          symbol: symbol.trim().toUpperCase(),
          mint: minted.mintAddress,
          supply: "1,000,000,000",
          createdAt: Date.now(),
        };
        localStorage.setItem("pumproyal_created_coins", JSON.stringify([entry, ...prev]));
      } catch {}

      setResult(minted);
    } catch (err) {
      alert("Launch failed: " + (err.message || "Check SOL balance (~0.03 SOL needed)"));
    } finally {
      setMinting(false);
      setStatus("");
    }
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl text-xs my-auto">
        <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div>
            <h3 className="font-black text-sm text-emerald-400">[start a new coin]</h3>
            <span className="text-[10px] text-emerald-200/60">0.01 SOL Flat Fee • 100% Self-Custody</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-4">
          {result ? (
            <MintSuccessView result={result} name={name} symbol={symbol.toUpperCase()} onClose={onClose} />
          ) : (
            <form onSubmit={handleLaunch} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <input required maxLength={28} value={name} onChange={(e) => setName(e.target.value)} placeholder="Coin Name *" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-white font-bold outline-none" />
                <input required maxLength={10} value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="Ticker ($SYMBOL) *" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-emerald-400 font-black outline-none" />
              </div>

              <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl px-3 py-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-emerald-200/75 font-bold"><Lock className="w-3.5 h-3.5 text-emerald-400" /> Fixed Supply:</span>
                <b className="text-white">1,000,000,000 (6 Decimals)</b>
              </div>

              <textarea rows={2} maxLength={240} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Coin story..." className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl p-2.5 text-white outline-none" />

              <div>
                <span className="text-[10px] font-bold text-emerald-300/75 block mb-1.5">Optional Social Links (Saved on IPFS)</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="X / Twitter" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-2.5 py-2 text-white outline-none" />
                  <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-2.5 py-2 text-white outline-none" />
                  <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-2.5 py-2 text-white outline-none" />
                </div>
              </div>

              <LogoPickerBox symbol={symbol} previewUrl={previewUrl} onSelectLogo={(f, url) => { setLogoFile(f); setPreviewUrl(url); }} />

              <div className="flex items-center justify-between text-[11px] text-emerald-200/80 px-1">
                <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Revoke Mint & Freeze Authority</span>
                <b className="text-emerald-400">Included (Free)</b>
              </div>

              <button type="submit" disabled={minting} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl disabled:opacity-50 transition">
                {minting ? status || "Minting Coin..." : "Create Coin Now (0.01 SOL)"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
