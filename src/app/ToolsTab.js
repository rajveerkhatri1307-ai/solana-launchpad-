"use client";

import React, { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ShieldCheck, Flame, Send, Coins, Search, CheckCircle2, AlertTriangle } from "lucide-react";
import ToolsGate from "./ToolsGate";
import { scanMintSafety, executeBurnTokens, executeBulkAirdrop, executeReclaimRent } from "./toolsActions";

export default function ToolsTab() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [scanMint, setScanMint] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);

  const [burnMint, setBurnMint] = useState("");
  const [burnAmount, setBurnAmount] = useState("");
  const [burning, setBurning] = useState(false);

  const [dropMint, setDropMint] = useState("");
  const [dropList, setDropList] = useState("");
  const [dropping, setDropping] = useState(false);

  const [reclaiming, setReclaiming] = useState(false);
  const [reclaimMsg, setReclaimMsg] = useState("");

  const runScan = async (e) => {
    e.preventDefault();
    if (scanMint.trim().length < 32) return alert("Enter a valid Solana Token Mint Address.");
    setScanning(true);
    setScanResult(null);
    try {
      setScanResult(await scanMintSafety(connection, scanMint));
    } catch (err) {
      alert("Scan error: " + (err.message || "Invalid Mint Address"));
    } finally {
      setScanning(false);
    }
  };

  const handleBurn = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your wallet first!");
    if (!burnMint.trim() || Number(burnAmount) <= 0) return alert("Enter a valid Mint Address and amount.");
    setBurning(true);
    try {
      await executeBurnTokens(connection, wallet, burnMint, burnAmount);
      alert(`Burned ${Number(burnAmount).toLocaleString("en-US")} tokens permanently!`);
      setBurnAmount("");
    } catch (err) {
      alert("Burn failed: " + (err.message || "Check token balance"));
    } finally {
      setBurning(false);
    }
  };

  const handleAirdrop = async (e) => {
    e.preventDefault();
    if (!wallet.publicKey) return alert("Connect your wallet first!");
    const lines = dropList.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!dropMint.trim() || lines.length === 0) return alert("Enter Mint Address and recipient lines.");
    if (lines.length > 12) return alert("Max 12 recipients per batch.");
    setDropping(true);
    try {
      await executeBulkAirdrop(connection, wallet, dropMint, lines);
      alert(`Airdrop sent to ${lines.length} wallets!`);
      setDropList("");
    } catch (err) {
      alert("Airdrop failed: " + (err.message || "Check balances"));
    } finally {
      setDropping(false);
    }
  };

  const handleReclaimRent = async () => {
    if (!wallet.publicKey) return alert("Connect your wallet first!");
    setReclaiming(true);
    setReclaimMsg("");
    try {
      setReclaimMsg(await executeReclaimRent(connection, wallet));
    } catch (err) {
      alert("Reclaim failed: " + (err.message || "Try again"));
    } finally {
      setReclaiming(false);
    }
  };

  return (
    <ToolsGate>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="font-black text-sm text-white">Token Safety Scanner</h3>
              <p className="text-[11px] text-emerald-200/60">Verify Mint & Freeze authority revocation on-chain</p>
            </div>
          </div>
          <form onSubmit={runScan} className="flex gap-2">
            <input required value={scanMint} onChange={(e) => setScanMint(e.target.value)} placeholder="Paste Solana Mint Address..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
            <button type="submit" disabled={scanning} className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-3.5 py-2 rounded-xl">
              <Search className="w-3.5 h-3.5" /> {scanning ? "..." : "Scan"}
            </button>
          </form>
          {scanResult && (
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-1.5">
              <div className="flex justify-between"><span className="text-emerald-200/60">Total Supply:</span><b className="text-white">{scanResult.supply}</b></div>
              <div className="flex justify-between items-center"><span className="text-emerald-200/60">Mint Authority:</span>{scanResult.mintRevoked ? <span className="inline-flex items-center gap-1 text-emerald-400 font-black"><CheckCircle2 className="w-3.5 h-3.5" /> Revoked</span> : <span className="inline-flex items-center gap-1 text-red-400 font-black"><AlertTriangle className="w-3.5 h-3.5" /> Active</span>}</div>
              <div className="flex justify-between items-center"><span className="text-emerald-200/60">Freeze Authority:</span>{scanResult.freezeRevoked ? <span className="inline-flex items-center gap-1 text-emerald-400 font-black"><CheckCircle2 className="w-3.5 h-3.5" /> Revoked</span> : <span className="inline-flex items-center gap-1 text-red-400 font-black"><AlertTriangle className="w-3.5 h-3.5" /> Active</span>}</div>
            </div>
          )}
        </div>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center">
              <Flame className="w-4 h-4 text-red-400" />
            </div>
            <div>
              <h3 className="font-black text-sm text-white">Token Supply Burner</h3>
              <p className="text-[11px] text-emerald-200/60">Permanently destroy tokens to reduce supply</p>
            </div>
          </div>
          <form onSubmit={handleBurn} className="space-y-2">
            <input required value={burnMint} onChange={(e) => setBurnMint(e.target.value)} placeholder="Token Mint Address..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
            <div className="flex gap-2">
              <input required type="number" step="any" value={burnAmount} onChange={(e) => setBurnAmount(e.target.value)} placeholder="Amount to burn" className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
              <button type="submit" disabled={burning} className="bg-red-500 hover:bg-red-400 text-white font-black px-4 py-2 rounded-xl disabled:opacity-50">{burning ? "..." : "Burn"}</button>
            </div>
          </form>
        </div>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Send className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="font-black text-sm text-white">Multi-Wallet Airdropper</h3>
              <p className="text-[11px] text-emerald-200/60">Distribute tokens to up to 12 wallets in 1 tx</p>
            </div>
          </div>
          <form onSubmit={handleAirdrop} className="space-y-2">
            <input required value={dropMint} onChange={(e) => setDropMint(e.target.value)} placeholder="Token Mint Address..." className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl px-3 py-2 text-white outline-none" />
            <textarea required rows={2} value={dropList} onChange={(e) => setDropList(e.target.value)} placeholder={"Wallet1,50000\nWallet2,50000"} className="w-full bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 text-white font-mono text-[11px] outline-none" />
            <button type="submit" disabled={dropping} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-2 rounded-xl disabled:opacity-50">{dropping ? "Sending..." : "Send Bulk Airdrop"}</button>
          </form>
        </div>

        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-yellow-400/15 border border-yellow-400/30 flex items-center justify-center">
                <Coins className="w-4 h-4 text-yellow-400" />
              </div>
              <div>
                <h3 className="font-black text-sm text-white">SOL Rent Reclaimer</h3>
                <p className="text-[11px] text-emerald-200/60">Close 0-balance accounts & recover ~0.002 SOL each</p>
              </div>
            </div>
            <p className="text-[11px] text-emerald-100/75 leading-relaxed">Scan your wallet to close empty token accounts and reclaim locked SOL rent instantly.</p>
          </div>
          <div className="space-y-2">
            {reclaimMsg && <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-2 text-emerald-300 font-bold text-[11px]">{reclaimMsg}</div>}
            <button type="button" onClick={handleReclaimRent} disabled={reclaiming} className="w-full bg-yellow-400 hover:bg-yellow-300 text-black font-black py-2 rounded-xl disabled:opacity-50">{reclaiming ? "Scanning..." : "Scan & Reclaim SOL"}</button>
          </div>
        </div>
      </div>
    </ToolsGate>
  );
}
