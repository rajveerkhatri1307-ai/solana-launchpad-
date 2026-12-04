"use client";

import React, { useState } from "react";
import { X, Rocket, ShieldCheck, CheckCircle2, Copy, Check, Droplets, ExternalLink, AlertCircle } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  MINT_SIZE,
  createInitializeMintInstruction,
  getMinimumBalanceForRentExemptMint,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  AuthorityType,
} from "@solana/spl-token";
import LogoPickerBox from "./LogoPickerBox";

const TREASURY_WALLET = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345"; // Uses env NEXT_PUBLIC_TREASURY_WALLET if set

export default function CreateModal({ onClose }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [supply, setSupply] = useState("1000000000");
  const [decimals, setDecimals] = useState(6);
  const [revokeMint, setRevokeMint] = useState(true);
  const [revokeFreeze, setRevokeFreeze] = useState(true);
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState("");

  const [launching, setLaunching] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [mintedCoin, setMintedCoin] = useState(null);
  const [copiedMint, setCopiedMint] = useState(false);

  const handleLaunch = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!publicKey) {
      setErrorMsg("Please connect your Phantom or Solflare wallet first.");
      return;
    }
    if (!name.trim() || !symbol.trim()) {
      setErrorMsg("Enter both a token name and ticker symbol.");
      return;
    }
    if (!logoFile) {
      setErrorMsg("Select or auto-generate a coin logo first.");
      return;
    }

    setLaunching(true);
    try {
      setStatusText("Uploading logo & metadata to decentralized IPFS...");
      let metadataUri = "";
      let uploadedImgUrl = logoPreview;

      try {
        const fd = new FormData();
        fd.append("file", logoFile);
        fd.append("name", name.trim());
        fd.append("symbol", symbol.trim().toUpperCase());
        fd.append("description", description.trim() || `${name.trim()} launched on pump.royal`);
        const upRes = await fetch("/api/upload", { method: "POST", body: fd });
        if (upRes.ok) {
          const upJson = await upRes.json();
          metadataUri = upJson.metadataUri || upJson.uri || "";
          if (upJson.imageUrl) uploadedImgUrl = upJson.imageUrl;
        }
      } catch {}

      setStatusText("Building Solana SPL token & 0.01 SOL launch transaction...");
      const mintKeypair = Keypair.generate();
      const mintPubkey = mintKeypair.publicKey;
      const lamports = await getMinimumBalanceForRentExemptMint(connection);
      const userAta = await getAssociatedTokenAddress(mintPubkey, publicKey);

      const cleanSupply = Math.max(1, Math.floor(Number(supply || 1000000000)));
      const rawAmount = BigInt(cleanSupply) * BigInt(Math.pow(10, Number(decimals)));

      const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || TREASURY_WALLET;
      const tx = new Transaction();

      // 1. 0.01 SOL Launchpad Platform Fee
      try {
        const treasuryPubkey = new PublicKey(treasuryAddr);
        tx.add(
          SystemProgram.transfer({
            fromPubkey: publicKey,
            toPubkey: treasuryPubkey,
            lamports: Math.round(0.01 * LAMPORTS_PER_SOL),
          })
        );
      } catch {}

      // 2. Create & Initialize SPL Mint Account
      tx.add(
        SystemProgram.createAccount({
          fromPubkey: publicKey,
          newAccountPubkey: mintPubkey,
          space: MINT_SIZE,
          lamports,
          programId: TOKEN_PROGRAM_ID,
        }),
        createInitializeMintInstruction(mintPubkey, Number(decimals), publicKey, publicKey, TOKEN_PROGRAM_ID),
        createAssociatedTokenAccountInstruction(publicKey, userAta, publicKey, mintPubkey),
        createMintToInstruction(mintPubkey, userAta, publicKey, rawAmount)
      );

      // 3. Optional Mint & Freeze Authority Revokes for A+ Safety Score
      if (revokeMint) {
        tx.add(createSetAuthorityInstruction(mintPubkey, publicKey, AuthorityType.MintTokens, null));
      }
      if (revokeFreeze) {
        tx.add(createSetAuthorityInstruction(mintPubkey, publicKey, AuthorityType.FreezeAccount, null));
      }

      setStatusText("Approve transaction in your Solana wallet...");
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection, { signers: [mintKeypair] });
      setStatusText("Confirming on Solana Mainnet...");
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");

      const mintAddress = mintPubkey.toBase58();
      const createdRecord = {
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        mint: mintAddress,
        supply: cleanSupply,
        logoUrl: uploadedImgUrl,
        metadataUri,
        createdAt: Date.now(),
      };

      // Save immediately to My Coins (localStorage)
      try {
        const existing = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
        const nextList = [createdRecord, ...(Array.isArray(existing) ? existing : [])];
        localStorage.setItem("pumproyal_created_coins", JSON.stringify(nextList));
      } catch {}

      setMintedCoin(createdRecord);
    } catch (err) {
      setErrorMsg(err?.message || "Transaction cancelled or failed. Please try again.");
    } finally {
      setLaunching(false);
      setStatusText("");
    }
  };

  const meteoraUrl = mintedCoin
    ? `https://meteora.ag{encodeURIComponent(mintedCoin.mint)}&tokenB=So11111111111111111111111111111111111111112`
    : "";

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl my-auto">
        <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-2">
            <Rocket className="w-4 h-4 text-emerald-400" />
            <h3 className="font-black text-sm text-white">Launch Solana SPL Token (0.01 SOL)</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mintedCoin ? (
          <div className="p-5 space-y-4 text-center text-xs">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center mx-auto text-emerald-400">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h4 className="font-black text-base text-white">
                {mintedCoin.name} (${mintedCoin.symbol}) Minted!
              </h4>
              <p className="text-[11px] text-emerald-200/70 mt-1">
                100% of your token supply is now in your wallet and saved under <b>My Coins</b>.
              </p>
            </div>

            <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-emerald-300 truncate">{mintedCoin.mint}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(mintedCoin.mint);
                  setCopiedMint(true);
                  setTimeout(() => setCopiedMint(false), 1800);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-black text-[10px] shrink-0"
              >
                {copiedMint ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedMint ? "Copied" : "Copy CA"}</span>
              </button>
            </div>

            {/* Only External Link Allowed: ~0.02 SOL Meteora Pool Creation */}
            <div className="bg-emerald-950/35 border border-emerald-500/40 rounded-xl p-3.5 space-y-2 text-left">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-black text-xs text-white">Next Step: Create ~0.02 SOL Meteora Liquidity Pool</span>
              </div>
              <p className="text-[11px] text-emerald-200/75">
                Pair your new token with SOL on Meteora (~0.02 SOL pool fee) so traders can buy and sell immediately. You can also access this link anytime inside <b>My Coins</b>.
              </p>
              <a
                href={meteoraUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs py-2.5 rounded-xl transition"
              >
                <span>Create ~0.02 SOL Meteora Pool</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLaunch} className="p-4 space-y-3 text-xs">
            {errorMsg && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-2.5 flex items-center gap-2 text-[11px]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Token Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Royal Pepe"
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Ticker Symbol *</label>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  placeholder="e.g. RYPE"
                  maxLength={10}
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white uppercase outline-none"
                />
              </div>
            </div>

            <LogoPickerBox
              symbol={symbol}
              previewUrl={logoPreview}
              onSelectFile={(file, url) => {
                setLogoFile(file);
                setLogoPreview(url);
              }}
            />

            <div>
              <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your token community & roadmap..."
                className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Total Supply</label>
                <input
                  type="number"
                  value={supply}
                  onChange={(e) => setSupply(e.target.value)}
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Decimals</label>
                <input
                  type="number"
                  min={0}
                  max={9}
                  value={decimals}
                  onChange={(e) => setDecimals(Number(e.target.value))}
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 cursor-pointer">
                <input type="checkbox" checked={revokeMint} onChange={(e) => setRevokeMint(e.target.checked)} className="accent-emerald-500" />
                <div>
                  <span className="font-bold text-white block text-[11px]">Revoke Mint</span>
                  <span className="text-[9px] text-emerald-300/70">Fixed supply (+Safety)</span>
                </div>
              </label>

              <label className="flex items-center gap-2 bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 cursor-pointer">
                <input type="checkbox" checked={revokeFreeze} onChange={(e) => setRevokeFreeze(e.target.checked)} className="accent-emerald-500" />
                <div>
                  <span className="font-bold text-white block text-[11px]">Revoke Freeze</span>
                  <span className="text-[9px] text-emerald-300/70">Required for DEX pools</span>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={launching}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{launching ? statusText || "Launching..." : "Mint Coin Now (0.01 SOL)"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
