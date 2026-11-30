"use client";

import React, { useState, useEffect } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Crown, LineChart, ExternalLink, X } from "lucide-react";

const TREASURY = process.env.NEXT_PUBLIC_TREASURY_WALLET || "";
const DEX_TOKEN_API = "https" + "://api." + "://dexscreener.com";

export default function KingSpotlight({ defaultKing, formatMoney, onChart }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [mintInput, setMintInput] = useState("");
  const [paying, setPaying] = useState(false);
  const [paidKing, setPaidKing] = useState(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pump_royal_king_override") || "null");
      if (saved && saved.expiresAt > Date.now()) setPaidKing(saved);
    } catch {}
  }, []);

  const claimCrown = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your Phantom or Solflare wallet first!");
    const cleanMint = mintInput.trim();
    if (cleanMint.length < 32) return alert("Paste a valid Solana Mint Address!");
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

      let pairData = null;
      try {
        const res = await fetch(DEX_TOKEN_API + cleanMint);
        const json = await res.json();
        pairData = (json.pairs || []).find((p) => p.chainId === "solana") || null;
      } catch {}

      const override = { mint: cleanMint, pair: pairData, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
      localStorage.setItem("pump_royal_king_override", JSON.stringify(override));
      setPaidKing(override);
      setOpen(false);
    } catch (err) {
      alert("Payment failed: " + (err.message || "Check SOL balance"));
    } finally {
      setPaying(false);
    }
  };

  const activeCoin = paidKing?.pair || defaultKing;
  const customMint = paidKing && !paidKing.pair ? paidKing.mint : "";
  if (!activeCoin && !customMint) return null;

  return (
    <div className="mb-4">
      <div className="rounded-2xl bg-gradient-to-r from-[#1a1505] via-[#0a1f15] to-[#08130e] border border-yellow-500/50 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
        {activeCoin ? (
          <div className="flex items-center gap-3 min-w-0">
            <img src={activeCoin.info?.imageUrl || "https://placehold.co"} alt={activeCoin.baseToken.symbol} className="w-11 h-11 rounded-xl object-cover border-2 border-yellow-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 bg-yellow-400 text-black font-black text-[10px] px-2 py-0.5 rounded-md">
                  <Crown className="w-3 h-3" /> {paidKing ? "PROMOTED KING" : "KING OF THE HILL"}
                </span>
                <span className="text-[11px] font-black text-emerald-400">+{(activeCoin.priceChange?.h24 || 0).toFixed(1)}%</span>
              </div>
              <h3 className="font-black text-sm text-white truncate mt-0.5">
                {activeCoin.baseToken.name} <span className="text-yellow-300">(${activeCoin.baseToken.symbol})</span>
              </h3>
              <p className="text-[11px] text-emerald-100/75">
                MCap: <b className="text-white">{formatMoney(activeCoin.marketCap || activeCoin.fdv)}</b> • 24h Vol: <b className="text-emerald-300">{formatMoney(activeCoin.volume?.h24)}</b>
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1 bg-yellow-400 text-black font-black text-[10px] px-2 py-1 rounded-md">
              <Crown className="w-3 h-3" /> PROMOTED KING
            </span>
            <span className="text-white font-bold">CA: <b className="text-yellow-300">{customMint.slice(0, 8)}...{customMint.slice(-8)}</b></span>
          </div>
        )}

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {activeCoin && (
            <button type="button" onClick={() => onChart(activeCoin)} className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700/60 text-emerald-300 font-bold text-[11px] px-3 py-2 rounded-xl">
              <LineChart className="w-3.5 h-3.5" /> Chart
            </button>
          )}
          <a href={"https://solscan.io" + (activeCoin ? activeCoin.baseToken.address : customMint)} target="_blank" rel="noreferrer" className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700/60 text-white font-bold text-[11px] px-3 py-2 rounded-xl">
            Solscan <ExternalLink className="w-3 h-3" />
          </a>
          <button type="button" onClick={() => setOpen(true)} className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[11px] px-3.5 py-2 rounded-xl transition">
            <Crown className="w-3.5 h-3.5" /> Claim Crown (0.25 SOL)
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#08130e] border border-yellow-500/50 rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-2.5">
              <h3 className="font-black text-sm text-yellow-400 flex items-center gap-1.5"><Crown className="w-4 h-4" /> Take Over King of the Hill</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-emerald-100/80">Paste your token's Mint Address and pay <b>0.25 SOL</b> to replace the current King of the Hill card on the homepage for 24 hours.</p>
            <form onSubmit={claimCrown} className="space-y-3">
              <input required value={mintInput} onChange={(e) => setMintInput(e.target.value)} placeholder="Paste Token Mint Address..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
              <button type="submit" disabled={paying} className="w-full bg-yellow-400 hover:bg-yellow-300 text-black font-black py-2.5 rounded-xl disabled:opacity-50">
                {paying ? "Confirming in Phantom..." : "Pay 0.25 SOL & Claim Crown"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
