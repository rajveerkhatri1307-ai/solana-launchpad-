"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { X, Sparkles, Crown, Globe, Send, AtSign } from "lucide-react";
import { launchSolanaToken } from "./mintToken";
import LogoPickerBox from "./LogoPickerBox";
import MintSuccessView from "./MintSuccessView";

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [twitter, setTwitter] = useState("");
  const [website, setWebsite] = useState("");
  const [telegram, setTelegram] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const [kingSlotEmpty, setKingSlotEmpty] = useState(false);
  const [claimKing, setClaimKing] = useState(false);
  const [status, setStatus] = useState("");
  const [mintResult, setMintResult] = useState(null);

  // Check if King of the Hill spotlight slot is currently empty/expired
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("pumproyal_king_spot") || "null");
      const isOccupied = raw && Number(raw.expiresAt || 0) > Date.now();
      setKingSlotEmpty(!isOccupied);
      if (isOccupied) setClaimKing(false);
    } catch {
      setKingSlotEmpty(true);
    }
  }, new Array());

  const totalFee = kingSlotEmpty && claimKing ? 0.26 : 0.01;

  const handleLaunch = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your Solana wallet first!");
    if (!name.trim() || !symbol.trim()) return alert("Enter a Coin Name and Ticker!");
    if (!imageFile) return alert("Upload a coin image or tap Auto-Generate 3D Logo!");

    try {
      const res = await launchSolanaToken({
        connection,
        wallet,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        description: description.trim(),
        twitter: twitter.trim(),
        website: website.trim(),
        telegram: telegram.trim(),
        imageFile,
        claimKing: kingSlotEmpty && claimKing,
        onStatus: setStatus,
      });

      const createdRecord = {
        mintAddress: res.mintAddress,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        signature: res.signature,
        imageUrl: res.imageUrl || previewUrl,
        createdAt: Date.now(),
      };

      try {
        const prev = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
        localStorage.setItem("pumproyal_created_coins", JSON.stringify([createdRecord, ...prev]));

        // If King of the Hill was claimed at launch, immediately crown this coin for 24h!
        if (kingSlotEmpty && claimKing) {
          localStorage.setItem(
            "pumproyal_king_spot",
            JSON.stringify({
              name: name.trim(),
              symbol: symbol.trim().toUpperCase(),
              mint: res.mintAddress,
              imageUrl: res.imageUrl || previewUrl,
              expiresAt: Date.now() + 86400000,
            })
          );
        }
      } catch {}

      setMintResult(createdRecord);
    } catch (err) {
      alert("Launch failed: " + (err.message || "Check SOL balance"));
    } finally {
      setStatus("");
    }
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 overflow-y-auto">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl text-xs my-auto">
        <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h3 className="font-black text-sm text-white">Launch Solana SPL Token</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mintResult ? (
          <MintSuccessView result={mintResult} onClose={onClose} />
        ) : (
          <form onSubmit={handleLaunch} className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-emerald-200/70 block mb-1">Coin Name *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Royal Pepe" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white font-bold outline-none" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/70 block mb-1">Ticker ($SYMBOL) *</label>
                <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} maxLength={10} placeholder="e.g. RYPE" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-emerald-400 font-black outline-none" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-[11px]">
              <div><span className="text-emerald-200/50 block text-[10px]">Fixed Supply</span><b className="text-white">1,000,000,000</b></div>
              <div><span className="text-emerald-200/50 block text-[10px]">Authorities</span><b className="text-emerald-400">Auto-Revoked</b></div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-emerald-200/70 block mb-1">Coin Story / Description</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What makes your community coin stand out?" className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none" />
            </div>

            {/* Social Links */}
            <div className="grid grid-cols-3 gap-2">
              <div className="relative">
                <AtSign className="w-3.5 h-3.5 text-emerald-400/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input value={twitter} onChange={(e) => setTwitter(e.target.value)} placeholder="X / Twitter" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl pl-7 pr-2 py-1.5 text-[11px] text-white outline-none" />
              </div>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-emerald-400/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Website" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl pl-7 pr-2 py-1.5 text-[11px] text-white outline-none" />
              </div>
              <div className="relative">
                <Send className="w-3.5 h-3.5 text-emerald-400/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl pl-7 pr-2 py-1.5 text-[11px] text-white outline-none" />
              </div>
            </div>

            <LogoPickerBox
              symbol={symbol}
              previewUrl={previewUrl}
              onSelectFile={(file, url) => {
                setImageFile(file);
                setPreviewUrl(url);
              }}
            />

            {/* King of the Hill Upsell — Rendered ONLY if Spotlight Slot is Currently Empty */}
            {kingSlotEmpty && (
              <label
                onClick={() => setClaimKing((v) => !v)}
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                  claimKing
                    ? "bg-yellow-400/15 border-yellow-400 text-white"
                    : "bg-[#040a07] border-yellow-500/40 hover:border-yellow-400/80 text-emerald-100/85"
                }`}
              >
                <input
                  type="checkbox"
                  checked={claimKing}
                  onChange={() => {}}
                  className="mt-0.5 accent-yellow-400 w-4 h-4 shrink-0"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-black text-xs text-yellow-300 inline-flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5 text-yellow-400" /> Crown as King of the Hill (24h)
                    </span>
                    <span className="text-[10px] font-black bg-yellow-400 text-black px-2 py-0.5 rounded">
                      +0.25 SOL
                    </span>
                  </div>
                  <p className="text-[10px] text-emerald-200/70 mt-0.5">
                    Spotlight slot is currently empty! Pin your new coin at the very top of pump.royal immediately upon launch.
                  </p>
                </div>
              </label>
            )}

            <button
              type="submit"
              disabled={Boolean(status)}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-3 rounded-xl text-xs shadow-lg shadow-emerald-500/25 disabled:opacity-50 transition"
            >
              {status || `Launch Coin (${totalFee.toFixed(2)} SOL)`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
