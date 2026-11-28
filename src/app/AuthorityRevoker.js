"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { createSetAuthorityInstruction, AuthorityType } from "@solana/spl-token";
import { ShieldAlert, CheckCircle } from "lucide-react";

export default function AuthorityRevoker() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [mint, setMint] = useState("");
  const [busy, setBusy] = useState(false);

  const revoke = async (type) => {
    if (!publicKey || !mint.trim()) return alert("Connect your wallet and paste a Mint Address!");
    setBusy(true);
    try {
      const mintPubkey = new PublicKey(mint.trim());
      const authType = type === "mint" ? AuthorityType.MintTokens : AuthorityType.FreezeAccount;
      const tx = new Transaction().add(createSetAuthorityInstruction(mintPubkey, publicKey, authType, null));
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      alert(`${type.toUpperCase()} Authority permanently revoked!`);
    } catch (err) {
      alert("Revoke failed: " + (err.message || "Ensure you are the current authority"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <ShieldAlert className="w-4 h-4" /> STANDALONE AUTHORITY REVOKER (EXISTING TOKENS)
      </div>
      <div className="flex flex-col sm:flex-row gap-2.5 text-xs">
        <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste your SPL Token Mint Address..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
        <button disabled={busy} onClick={() => revoke("mint")} className="flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-4 py-2.5 rounded-xl">
          <CheckCircle className="w-3.5 h-3.5" /> Revoke Mint
        </button>
        <button disabled={busy} onClick={() => revoke("freeze")} className="flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700 text-emerald-300 font-bold px-4 py-2.5 rounded-xl">
          <CheckCircle className="w-3.5 h-3.5" /> Revoke Freeze
        </button>
      </div>
    </div>
  );
}
