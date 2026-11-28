"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createCloseAccountInstruction } from "@solana/spl-token";
import { Coins } from "lucide-react";

export default function CloseEmptyAccounts() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [cleaning, setCleaning] = useState(false);

  const reclaimSol = async () => {
    if (!publicKey) return alert("Connect your Phantom/Solflare wallet first!");
    setCleaning(true);
    try {
      const res = await connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID });
      const empty = res.value.filter((a) => Number(a.account.data.parsed.info.tokenAmount.uiAmount) === 0).slice(0, 10);
      if (empty.length === 0) return alert("No empty token accounts found—your wallet is already clean!");
      const tx = new Transaction();
      empty.forEach((acc) => tx.add(createCloseAccountInstruction(new PublicKey(acc.pubkey), publicKey, publicKey)));
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      alert(`Reclaimed ~${(empty.length * 0.00203).toFixed(4)} SOL from ${empty.length} empty accounts!`);
    } catch (err) {
      alert("Reclaim failed: " + (err.message || "Try again"));
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
      <div>
        <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-1">
          <Coins className="w-4 h-4 text-yellow-400" /> FREE SOL RENT RECLAIMER (CLEAN EMPTY ACCOUNTS)
        </div>
        <p className="text-emerald-100/75">Close unused 0-balance SPL token accounts in your wallet and recover locked SOL rent (~0.002 SOL per account).</p>
      </div>
      <button onClick={reclaimSol} disabled={cleaning} className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-5 py-2.5 rounded-xl shrink-0">
        {cleaning ? "Scanning Wallet..." : "Reclaim Free SOL"}
      </button>
    </div>
  );
}
