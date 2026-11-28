"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddress, createBurnInstruction, getMint } from "@solana/spl-token";
import { Flame, X } from "lucide-react";

export default function BurnTokensModal({ onClose }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [mint, setMint] = useState("");
  const [amount, setAmount] = useState("");
  const [burning, setBurning] = useState(false);
  const [doneSig, setDoneSig] = useState("");

  const handleBurn = async (e) => {
    e.preventDefault();
    if (!publicKey) return alert("Connect your Phantom/Solflare wallet first!");
    setBurning(true);
    setDoneSig("");
    try {
      const mintPubkey = new PublicKey(mint.trim());
      const mintInfo = await getMint(connection, mintPubkey);
      const ata = await getAssociatedTokenAddress(mintPubkey, publicKey);
      const rawAmount = BigInt(Math.floor(Number(amount) * 10 ** mintInfo.decimals));
      const tx = new Transaction().add(createBurnInstruction(ata, mintPubkey, publicKey, rawAmount));
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      setDoneSig(sig);
    } catch (err) {
      alert("Burn failed: " + (err.message || "Check token balance"));
    } finally {
      setBurning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3 mb-4">
          <span className="font-black text-sm text-emerald-400 flex items-center gap-1.5"><Flame className="w-4 h-4 text-orange-400" /> [SPL Token Incinerator]</span>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        {!doneSig ? (
          <form onSubmit={handleBurn} className="space-y-3 text-xs">
            <input required value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Token Mint Address to Burn" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            <input type="number" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount of Tokens to Burn Permanently" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
            <button type="submit" disabled={burning} className="w-full bg-orange-500 hover:bg-orange-400 text-black font-black py-3 rounded-xl disabled:opacity-50">
              {burning ? "Burning Supply..." : "Burn Tokens Forever"}
            </button>
          </form>
        ) : (
          <div className="text-xs space-y-3">
            <p className="text-emerald-400 font-black">✓ Tokens Permanently Burned!</p>
            <a href={"https://" + "solscan.io/tx/" + doneSig} target="_blank" rel="noreferrer" className="block text-center bg-emerald-500 text-black font-black py-2.5 rounded-xl">Verify Burn on Solscan</a>
          </div>
        )}
      </div>
    </div>
  );
}
