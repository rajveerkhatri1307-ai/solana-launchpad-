"use client";

import React, { useEffect, useState } from "react";
import { Coins, PlusCircle, Copy, Check, Droplets, ExternalLink, Sparkles, Flame, Send, Users } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createBurnInstruction,
  createTransferInstruction,
} from "@solana/spl-token";

export default function CreatedCoinsPage({ onOpenCreate }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [createdList, setCreatedList] = useState([]);
  const [copiedMint, setCopiedMint] = useState("");
  const [copiedRef, setCopiedRef] = useState(false);

  const [activeAction, setActiveAction] = useState(null); // { mint, type: "burn" | "airdrop" }
  const [burnAmount, setBurnAmount] = useState("1000000");
  const [airdropWallets, setAirdropWallets] = useState("");
  const [airdropEachAmount, setAirdropEachAmount] = useState("10000");
  const [busy, setBusy] = useState(false);
  const [txMsg, setTxMsg] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(saved)) setCreatedList(saved);
    } catch {}
  }, []);

  const copyAddress = (mint) => {
    if (!mint) return;
    navigator.clipboard.writeText(mint);
    setCopiedMint(mint);
    setTimeout(() => setCopiedMint(""), 1800);
  };

  const handleBurnTokens = async (coin) => {
    if (!publicKey) {
      setTxMsg("Connect your creator wallet first.");
      return;
    }
    const amt = Number(burnAmount || 0);
    if (!amt || amt <= 0) return;

    setBusy(true);
    setTxMsg("Preparing on-chain SPL burn transaction...");
    try {
      const mintPk = new PublicKey(coin.mint);
      const userAta = await getAssociatedTokenAddress(mintPk, publicKey);
      const dec = Number(coin.decimals || 6);
      const rawAmt = BigInt(Math.floor(amt)) * BigInt(Math.pow(10, dec));

      const tx = new Transaction().add(createBurnInstruction(userAta, mintPk, publicKey, rawAmt));
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setTxMsg(`Successfully burned ${amt.toLocaleString("en-US")} $${coin.symbol} permanently on-chain!`);
    } catch (err) {
      setTxMsg(err?.message || "Burn cancelled or failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleBatchAirdrop = async (coin) => {
    if (!publicKey) {
      setTxMsg("Connect your creator wallet first.");
      return;
    }
    const lines = airdropWallets
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s))
      .slice(0, 12);

    const perAmt = Number(airdropEachAmount || 0);
    if (lines.length === 0 || perAmt <= 0) {
      setTxMsg("Paste at least 1 valid Solana wallet address and token amount.");
      return;
    }

    setBusy(true);
    setTxMsg(`Building batch airdrop for ${lines.length} wallets...`);
    try {
      const mintPk = new PublicKey(coin.mint);
      const sourceAta = await getAssociatedTokenAddress(mintPk, publicKey);
      const dec = Number(coin.decimals || 6);
      const rawEach = BigInt(Math.floor(perAmt)) * BigInt(Math.pow(10, dec));

      const tx = new Transaction();
      for (const destStr of lines) {
        const destPk = new PublicKey(destStr);
        const destAta = await getAssociatedTokenAddress(mintPk, destPk);
        const info = await connection.getAccountInfo(destAta);
        if (!info) {
          tx.add(createAssociatedTokenAccountInstruction(publicKey, destAta, destPk, mintPk));
        }
        tx.add(createTransferInstruction(sourceAta, destAta, publicKey, rawEach));
      }

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      setTxMsg(`Sent ${perAmt.toLocaleString("en-US")} $${coin.symbol} each to ${lines.length} community wallets!`);
    } catch (err) {
      setTxMsg(err?.message || "Airdrop failed or cancelled.");
    } finally {
      setBusy(false);
    }
  };

  const referralUrl =
    typeof window !== "undefined" && publicKey
      ? `${window.location.origin}/?ref=${publicKey.toBase58()}`
      : "";

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-400" /> My Launched SPL Coins &amp; Creator Suite ({createdList.length})
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Launch your ~0.02 SOL Meteora pool, burn supply permanently on-chain, or airdrop tokens to community wallets.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-2.5 rounded-xl shrink-0 transition"
        >
          <PlusCircle className="w-4 h-4" /> Create New Coin (0.01 SOL)
        </button>
      </div>

      {/* 50% On-Chain Referral Partner Banner */}
      {referralUrl && (
        <div className="bg-gradient-to-r from-[#091c14] to-[#08130e] border border-emerald-500/40 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <span className="font-black text-xs text-white block">Your 50% Instant SOL Referral Link</span>
              <span className="text-[10px] text-emerald-200/70">
                Share your link—every coin minted through it sends <b>0.005 SOL</b> directly to your connected wallet automatically.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(referralUrl);
              setCopiedRef(true);
              setTimeout(() => setCopiedRef(false), 2000);
            }}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/50 text-emerald-300 hover:text-black font-black text-[11px] px-3.5 py-2 rounded-xl shrink-0 transition"
          >
            {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedRef ? "Referral Link Copied!" : "Copy Partner Link"}</span>
          </button>
        </div>
      )}

      {txMsg && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 rounded-xl p-3 font-bold text-[11px]">
          {txMsg}
        </div>
      )}

      {createdList.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-10 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-emerald-400 mx-auto" />
          <h3 className="font-black text-sm text-white">No Coins Launched Yet</h3>
          <p className="text-[11px] text-emerald-200/65 max-w-md mx-auto">
            Launch your own Solana SPL token in 30 seconds for 0.01 SOL. Once minted, your token, ~0.02 SOL Meteora Pool link, On-Chain Burn tool, and Batch Airdrop sender will appear right here.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-5 py-2.5 rounded-xl transition"
          >
            <PlusCircle className="w-4 h-4" /> Launch Your First Coin
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {createdList.map((item, idx) => {
            const mint = item.mint || "";
            const meteoraCreateUrl = `https://meteora.ag{encodeURIComponent(mint)}&tokenB=So11111111111111111111111111111111111111112`;
            const isBurnOpen = activeAction?.mint === mint && activeAction?.type === "burn";
            const isDropOpen = activeAction?.mint === mint && activeAction?.type === "airdrop";

            return (
              <div
                key={mint || idx}
                className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.logoUrl ? (
                      <img src={item.logoUrl} alt={item.symbol} className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40 shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-400 text-sm shrink-0">
                        {(item.symbol || "SP").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-black text-sm text-white truncate">
                        {item.name || "Solana Token"} <span className="text-emerald-400">(${item.symbol || "SPL"})</span>
                      </h3>
                      <span className="text-[10px] text-emerald-200/60 block">
                        Supply: {Number(item.supply || 1000000000).toLocaleString("en-US")} • 100% Ownership
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyAddress(mint)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white shrink-0"
                  >
                    {copiedMint === mint ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedMint === mint ? "Copied" : `${mint.slice(0, 4)}...${mint.slice(-4)}`}</span>
                  </button>
                </div>

                {/* ~0.02 SOL Meteora Pool Link */}
                <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-black text-[11px] text-white block">Add Liquidity (~0.02 SOL)</span>
                      <span className="text-[10px] text-emerald-200/60">Open Meteora SOL trading pool</span>
                    </div>
                  </div>

                  <a
                    href={meteoraCreateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[11px] px-3 py-2 rounded-lg shrink-0 transition"
                  >
                    <span>Create 0.02 SOL Pool</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* Built-in Creator Suite Actions: 1-Click Burn & Multi-Wallet Airdrop */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveAction(isBurnOpen ? null : { mint, type: "burn" })}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border font-black text-[11px] transition ${
                      isBurnOpen
                        ? "bg-red-500 text-white border-red-400"
                        : "bg-[#040a07] border-emerald-900/70 text-red-300 hover:border-red-400/60"
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" /> Burn Supply
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveAction(isDropOpen ? null : { mint, type: "airdrop" })}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border font-black text-[11px] transition ${
                      isDropOpen
                        ? "bg-emerald-500 text-black border-emerald-400"
                        : "bg-[#040a07] border-emerald-900/70 text-emerald-300 hover:border-emerald-400/60"
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" /> Batch Airdrop
                  </button>
                </div>

                {isBurnOpen && (
                  <div className="bg-[#040a07] border border-red-500/40 rounded-xl p-3 space-y-2">
                    <span className="font-black text-[11px] text-red-300 block">Permanently Burn ${item.symbol} Tokens</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={burnAmount}
                        onChange={(e) => setBurnAmount(e.target.value)}
                        className="flex-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleBurnTokens(item)}
                        className="bg-red-500 hover:bg-red-400 text-white font-black px-3 py-1.5 rounded-lg shrink-0"
                      >
                        {busy ? "Burning..." : "Burn Now"}
                      </button>
                    </div>
                  </div>
                )}

                {isDropOpen && (
                  <div className="bg-[#040a07] border border-emerald-500/40 rounded-xl p-3 space-y-2">
                    <span className="font-black text-[11px] text-emerald-300 block">Airdrop ${item.symbol} to Up to 12 Wallets</span>
                    <textarea
                      rows={2}
                      value={airdropWallets}
                      onChange={(e) => setAirdropWallets(e.target.value)}
                      placeholder="Paste Solana wallet addresses (comma or new line separated)..."
                      className="w-full bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none resize-none"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={airdropEachAmount}
                        onChange={(e) => setAirdropEachAmount(e.target.value)}
                        placeholder="Tokens per wallet"
                        className="flex-1 bg-[#08130e] border border-emerald-900/70 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleBatchAirdrop(item)}
                        className="bg-emerald-500 hover:bg-emerald-400 text-black font-black px-3 py-1.5 rounded-lg shrink-0"
                      >
                        {busy ? "Sending..." : "Send Airdrop"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
