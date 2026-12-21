"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Megaphone, Sparkles, ExternalLink, X } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "";

export default function PromotedSpotlight() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [mintInput, setMintInput] = useState("");
  const [paying, setPaying] = useState(false);
  const [featured, setFeatured] = useState(null);

  const handlePromote = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your Phantom or Solflare wallet first!");
    if (!mintInput || mintInput.trim().length < 32) return alert("Paste a valid Solana Mint Address!");
    setPaying(true);
    try {
      const dest = TREASURY && TREASURY.length >= 32 ? new PublicKey(TREASURY) : wallet.publicKey;
      const tx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: dest,
          lamports: Math.round(0.25 * LAMPORTS_PER_SOL),
        })
      );
      const sig = await wallet.sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      setFeatured(mintInput.trim());
      setOpen(false);
    } catch (err) {
      alert("Promotion failed: " + (err.message || "Check SOL balance"));
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="mb-5">
      <div className="rounded-2xl bg-gradient-to-r from-[#141105] via-[#0c2117] to-[#08130e] border border-yellow-500/40 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 bg-yellow-400 text-black font-black px-2.5 py-1 rounded-lg">
            <Sparkles className="w-3.5 h-3.5" /> SPOTLIGHT
          </span>
          {featured ? (
            <span className="text-emerald-100 font-bold">
              Featured Token: <b className="text-yellow-300">{featured.slice(0, 6)}...{featured.slice(-6)}</b>{" "}
              <a href={"https://solscan.io" + featured} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-emerald-400 underline ml-1">
                Solscan <ExternalLink className="w-3 h-3" />
              </a>
            </span>
          ) : (
            <span className="text-emerald-100/90 font-semibold">
              Want massive eyes on your new coin? Pin your token at the top of <b>CreateCrypto</b>!
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs px-4 py-2 rounded-xl transition"
        >
          <Megaphone className="w-3.5 h-3.5" /> Promote Coin (0.25 SOL)
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#08130e] border border-yellow-500/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
              <h3 className="font-black text-sm text-yellow-400">Pin Your Coin to Homepage Spotlight</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-emerald-100/80">Paste your token's Mint Address below and pay a flat <b>0.25 SOL</b> fee to showcase your coin right above the live market.</p>
            <form onSubmit={handlePromote} className="space-y-3">
              <input required value={mintInput} onChange={(e) => setMintInput(e.target.value)} placeholder="Paste Token Mint Address..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 text-white outline-none" />
              <button type="submit" disabled={paying} className="w-full bg-yellow-400 hover:bg-yellow-300 text-black font-black py-3 rounded-xl disabled:opacity-50">
                {paying ? "Confirming in Phantom..." : "Pay 0.25 SOL & Feature Now"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
