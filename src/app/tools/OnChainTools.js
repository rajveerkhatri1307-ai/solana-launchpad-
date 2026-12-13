"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ShieldCheck, Flame, Send, Coins, Wallet, FileText } from "lucide-react";
import { scanMintSafety as inspectTokenSafety, executeBurnTokens, executeBulkAirdrop, executeReclaimRent } from "../toolsActions";
import { inspectWalletHoldings } from "./rpcScanners";

export default function OnChainTools() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [scanMint, setScanMint] = useState("");
  const [scanOut, setScanOut] = useState(null);
  const [burnMint, setBurnMint] = useState("");
  const [burnAmt, setBurnAmt] = useState("");
  const [dropMint, setDropMint] = useState("");
  const [dropList, setDropList] = useState("");
  const [inspectAddr, setInspectAddr] = useState("");
  const [walletOut, setWalletOut] = useState(null);
  const [busy, setBusy] = useState("");

  const run = async (tag, fn) => {
    setBusy(tag);
    try { await fn(); } catch (e) { alert(e.message || "Action failed"); } finally { setBusy(""); }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
      {/* 1. Token Safety Scanner */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2.5">
        <h3 className="font-black text-white flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-400" /> 1. Token Safety Scanner</h3>
        <input value={scanMint} onChange={(e) => setScanMint(e.target.value)} placeholder="Paste Token Mint (CA)..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-2 text-white outline-none" />
        <button type="button" disabled={busy === "scan"} onClick={() => run("scan", async () => setScanOut(await inspectTokenSafety(connection, scanMint)))} className="w-full bg-emerald-500 text-black font-black py-2 rounded-lg">
          {busy === "scan" ? "Scanning..." : "Verify Authorities"}
        </button>
        {scanOut && (
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px] space-y-1">
            <p>Mint Auth: <b className={scanOut.mintRevoked ? "text-emerald-400" : "text-red-400"}>{scanOut.mintRevoked ? "REVOKED (Safe)" : "ACTIVE"}</b></p>
            <p>Freeze Auth: <b className={scanOut.freezeRevoked ? "text-emerald-400" : "text-red-400"}>{scanOut.freezeRevoked ? "REVOKED (Safe)" : "ACTIVE"}</b></p>
          </div>
        )}
      </div>

      {/* 2. Token Supply Burner */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2.5">
        <h3 className="font-black text-white flex items-center gap-1.5"><Flame className="w-4 h-4 text-red-400" /> 2. Token Supply Burner</h3>
        <p className="text-[10px] text-emerald-200/60">Permanently burns tokens strictly from your connected wallet balance.</p>
        <input value={burnMint} onChange={(e) => setBurnMint(e.target.value)} placeholder="Token Mint (CA)..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none" />
        <input type="number" value={burnAmt} onChange={(e) => setBurnAmt(e.target.value)} placeholder="Amount to Burn..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none" />
        <button type="button" disabled={busy === "burn"} onClick={() => run("burn", async () => { await executeBurnTokens(connection, wallet, burnMint, burnAmt); alert("Tokens permanently burned!"); })} className="w-full bg-red-500 text-white font-black py-2 rounded-lg">
          {busy === "burn" ? "Burning..." : "Burn From My Wallet"}
        </button>
      </div>

      {/* 3. Multi-Wallet Airdropper */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5"><Send className="w-4 h-4 text-emerald-400" /> 3. Batch Airdropper (12/tx)</h3>
        <input value={dropMint} onChange={(e) => setDropMint(e.target.value)} placeholder="Token Mint (CA)..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none" />
        <textarea rows={2} value={dropList} onChange={(e) => setDropList(e.target.value)} placeholder="walletAddress, amount (one per line)" className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg p-2 text-white outline-none" />
        <button type="button" disabled={busy === "drop"} onClick={() => run("drop", async () => { await executeBulkAirdrop(connection, wallet, dropMint, dropList.split("\n").map((l) => l.trim()).filter(Boolean)); alert("Batch airdrop sent!"); })} className="w-full bg-emerald-500 text-black font-black py-2 rounded-lg">
          {busy === "drop" ? "Sending..." : "Send Batch Airdrop"}
        </button>
      </div>

      {/* 4. SOL Rent Reclaimer */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2.5 flex flex-col justify-between">
        <div className="space-y-1.5">
          <h3 className="font-black text-white flex items-center gap-1.5"><Coins className="w-4 h-4 text-yellow-400" /> 4. SOL Rent Reclaimer</h3>
          <p className="text-[11px] text-emerald-200/70">Closes empty 0-balance SPL token accounts in your wallet to recover ~0.002039 SOL per account.</p>
        </div>
        <button type="button" disabled={busy === "rent"} onClick={() => run("rent", async () => { const n = await executeReclaimRent(connection, wallet); alert(`Reclaimed rent from ${n} empty accounts!`); })} className="w-full bg-yellow-400 text-black font-black py-2 rounded-lg">
          {busy === "rent" ? "Reclaiming..." : "Reclaim Empty Account SOL"}
        </button>
      </div>

      {/* 5. Live Wallet Holdings Inspector */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2">
        <h3 className="font-black text-white flex items-center gap-1.5"><Wallet className="w-4 h-4 text-emerald-400" /> 5. Wallet Holdings Scanner</h3>
        <input value={inspectAddr} onChange={(e) => setInspectAddr(e.target.value)} placeholder="Any Solana Wallet Address..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none" />
        <button type="button" disabled={busy === "wal"} onClick={() => run("wal", async () => setWalletOut(await inspectWalletHoldings(connection, inspectAddr || wallet.publicKey?.toString())))} className="w-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black py-2 rounded-lg">
          {busy === "wal" ? "Scanning..." : "Scan Wallet Balances"}
        </button>
        {walletOut && (
          <div className="bg-[#040a07] rounded-lg p-2 text-[11px]">
            <p>SOL: <b className="text-emerald-400">{walletOut.sol.toFixed(4)} SOL</b> • Token Accts: <b>{walletOut.totalAccounts}</b></p>
          </div>
        )}
      </div>

      {/* 6. Quick Authority Revoke Verifier */}
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
        <div className="space-y-1">
          <h3 className="font-black text-white flex items-center gap-1.5"><FileText className="w-4 h-4 text-emerald-400" /> 6. LP & Mint Audit Badge</h3>
          <p className="text-[11px] text-emerald-200/70">Verify any SPL contract address before adding liquidity or sharing with DexScreener.</p>
        </div>
        <button type="button" onClick={() => { if (!scanMint) return alert("Enter a CA in Tool #1 first"); run("scan", async () => setScanOut(await inspectTokenSafety(connection, scanMint))); }} className="w-full bg-[#040a07] border border-emerald-700/70 text-emerald-300 font-black py-2 rounded-lg">
          Run Instant Contract Audit
        </button>
      </div>
    </div>
  );
}
