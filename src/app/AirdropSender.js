"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddress, createAssociatedTokenAccountInstruction, createTransferInstruction, getMint } from "@solana/spl-token";
import { Send } from "lucide-react";

export default function AirdropSender() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [mint, setMint] = useState("");
  const [amountEach, setAmountEach] = useState("1000");
  const [walletsText, setWalletsText] = useState("");
  const [sending, setSending] = useState(false);

  const handleAirdrop = async (e) => {
    e.preventDefault();
    if (!publicKey) return alert("Connect your wallet first!");
    setSending(true);
    try {
      const mintPubkey = new PublicKey(mint.trim());
      const mintInfo = await getMint(connection, mintPubkey);
      const sourceAta = await getAssociatedTokenAddress(mintPubkey, publicKey);
      const recipients = walletsText.split("\n").map((w) => w.trim()).filter(Boolean).slice(0, 10);
      const rawAmt = BigInt(Math.floor(Number(amountEach) * 10 ** mintInfo.decimals));
      const tx = new Transaction();

      for (const addr of recipients) {
        const destOwner = new PublicKey(addr);
        const destAta = await getAssociatedTokenAddress(mintPubkey, destOwner);
        const info = await connection.getAccountInfo(destAta);
        if (!info) tx.add(createAssociatedTokenAccountInstruction(publicKey, destAta, destOwner, mintPubkey));
        tx.add(createTransferInstruction(sourceAta, destAta, publicKey, rawAmt));
      }

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      alert("Airdrop sent to " + recipients.length + " wallets!");
    } catch (err) {
      alert("Airdrop failed: " + (err.message || "Check wallet addresses & balance"));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <Send className="w-4 h-4" /> COMMUNITY AIRDROP MULTI-SENDER (UP TO 10 WALLETS)
      </div>
      <form onSubmit={handleAirdrop} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input required value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Your Token Mint Address" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
          <input type="number" required value={amountEach} onChange={(e) => setAmountEach(e.target.value)} placeholder="Tokens Per Wallet" className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
        </div>
        <textarea rows={3} required value={walletsText} onChange={(e) => setWalletsText(e.target.value)} placeholder="Paste Solana wallet addresses (one per line, max 10)..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 text-white outline-none" />
        <button type="submit" disabled={sending} className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-5 py-2.5 rounded-xl">
          {sending ? "Sending Airdrop..." : "Send Multi-Wallet Airdrop"}
        </button>
      </form>
    </div>
  );
}
