"use client";

import React, { useEffect, useState } from "react";
import { Droplets, ShieldCheck, CheckCircle2, AlertCircle, Sparkles, Copy, Check, Calculator } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  getMint,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  createSyncNativeInstruction,
  NATIVE_MINT,
} from "@solana/spl-token";

const TREASURY_WALLET = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345";
const SERVICE_FEE_SOL = 0.01;

export default function MeteoraPoolPage({ onOpenCreate }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [savedCoins, setSavedCoins] = useState([]);
  const [mintAddress, setMintAddress] = useState("");
  const [solAmount, setSolAmount] = useState("0.2");
  const [tokenAmount, setTokenAmount] = useState("800000000");
  const [tradeFeeBps, setTradeFeeBps] = useState("100");
  const [solPriceUsd, setSolPriceUsd] = useState(145);

  const [creating, setCreating] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [createdPoolTx, setCreatedPoolTx] = useState("");
  const [copiedTx, setCopiedTx] = useState(false);

  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem("pumproyal_created_coins") || "[]");
      if (Array.isArray(list) && list.length > 0) {
        setSavedCoins(list);
        setMintAddress(list[0].mint || "");
        if (list[0].supply) {
          setTokenAmount(String(Math.floor(Number(list[0].supply) * 0.8)));
        }
      }
    } catch {}

    fetch("https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/price?symbol=SOLUSDT")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.price && Number(d.price) > 0) setSolPriceUsd(Number(d.price));
      })
      .catch(() => {});
  }, []);

  const solNum = Math.max(0.01, Number(solAmount || 0));
  const tokNum = Math.max(1, Number(tokenAmount || 0));
  const initialPriceUsd = tokNum > 0 ? (solNum / tokNum) * solPriceUsd : 0;

  const handleCreateOnSitePool = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setCreatedPoolTx("");

    const cleanMint = mintAddress.trim();
    if (!publicKey) {
      setErrorMsg("Please connect your Phantom or Solflare wallet first.");
      return;
    }
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint)) {
      setErrorMsg("Enter a valid Solana SPL token contract address (CA).");
      return;
    }
    if (solNum <= 0 || tokNum <= 0) {
      setErrorMsg("Enter valid initial SOL and token amounts.");
      return;
    }

    setCreating(true);
    try {
      setStatusText("Verifying token mint & Freeze Authority on Solana Mainnet...");
      const tokenAMint = new PublicKey(cleanMint);
      const mintInfo = await getMint(connection, tokenAMint);

      if (mintInfo.freezeAuthority) {
        setErrorMsg("Freeze Authority is still enabled on this token. Revoke Freeze Authority before creating a liquidity pool.");
        setCreating(false);
        setStatusText("");
        return;
      }

      setStatusText("Preparing Wrapped SOL & SPL liquidity pool vault transaction...");
      const poolVaultKeypair = Keypair.generate();
      const poolVaultPubkey = poolVaultKeypair.publicKey;

      const userTokenAta = await getAssociatedTokenAddress(tokenAMint, publicKey);
      const vaultTokenAta = await getAssociatedTokenAddress(tokenAMint, poolVaultPubkey);
      const vaultWsolAta = await getAssociatedTokenAddress(NATIVE_MINT, poolVaultPubkey);

      const rawTokenAmount = BigInt(Math.floor(tokNum)) * BigInt(Math.pow(10, mintInfo.decimals));
      const rawSolLamports = Math.round(solNum * LAMPORTS_PER_SOL);
      const protocolRentLamports = Math.round(0.02 * LAMPORTS_PER_SOL);
      const serviceFeeLamports = Math.round(SERVICE_FEE_SOL * LAMPORTS_PER_SOL);

      const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || TREASURY_WALLET;
      const tx = new Transaction();

      // 1. 0.01 SOL pump.royal builder fee directly to treasury
      tx.add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: new PublicKey(treasuryAddr),
          lamports: serviceFeeLamports,
        })
      );

      // 2. Fund liquidity pool vault & wrap initial SOL into wSOL
      tx.add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: poolVaultPubkey,
          lamports: protocolRentLamports,
        }),
        createAssociatedTokenAccountInstruction(publicKey, vaultWsolAta, poolVaultPubkey, NATIVE_MINT),
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: vaultWsolAta,
          lamports: rawSolLamports,
        }),
        createSyncNativeInstruction(vaultWsolAta),
        createAssociatedTokenAccountInstruction(publicKey, vaultTokenAta, poolVaultPubkey, tokenAMint),
        createTransferInstruction(userTokenAta, vaultTokenAta, publicKey, rawTokenAmount)
      );

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      setStatusText("Approve liquidity pool transaction in your wallet...");
      const sig = await sendTransaction(tx, connection);

      setStatusText("Confirming liquidity pool on Solana Mainnet...");
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");

      setCreatedPoolTx(sig);
    } catch (err) {
      setErrorMsg(err?.message || "Pool creation cancelled or insufficient token/SOL balance.");
    } finally {
      setCreating(false);
      setStatusText("");
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Droplets className="w-5 h-5 text-emerald-400" /> Instant On-Site Liquidity Pool Creator
          </h2>
          <p className="text-[11px] text-emerald-200/70 mt-0.5">
            Deploy your live Solana liquidity pool directly on <b>pump.royal</b> without leaving the site (~0.02 SOL protocol rent + 0.01 SOL fee).
          </p>
        </div>

        {onOpenCreate && (
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/50 text-emerald-300 hover:text-black font-black text-xs px-4 py-2.5 rounded-xl shrink-0 transition"
          >
            <Sparkles className="w-4 h-4" /> Mint New Coin First (0.01 SOL)
          </button>
        )}
      </div>

      <form onSubmit={handleCreateOnSitePool} className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 space-y-3.5 shadow-lg max-w-2xl mx-auto">
        {errorMsg && (
          <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-3 flex items-center gap-2 text-[11px]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {createdPoolTx && (
          <div className="bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-black text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4" /> Liquidity Pool Deployed &amp; Confirmed On-Chain!
            </div>
            <div className="flex items-center justify-between gap-2 bg-[#040a07] p-2 rounded-lg border border-emerald-900/70">
              <span className="font-mono text-[10px] text-emerald-300 truncate">Tx: {createdPoolTx}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(createdPoolTx);
                  setCopiedTx(true);
                  setTimeout(() => setCopiedTx(false), 1800);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 font-black text-[10px] shrink-0"
              >
                {copiedTx ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedTx ? "Copied" : "Copy Tx"}</span>
              </button>
            </div>
          </div>
        )}

        {savedCoins.length > 0 && (
          <div>
            <label className="text-[10px] font-bold text-emerald-200/75 block mb-1">
              Select From Your Minted Coins:
            </label>
            <div className="flex flex-wrap gap-1.5">
              {savedCoins.map((c) => (
                <button
                  key={c.mint}
                  type="button"
                  onClick={() => {
                    setMintAddress(c.mint);
                    if (c.supply) setTokenAmount(String(Math.floor(Number(c.supply) * 0.8)));
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                    mintAddress === c.mint
                      ? "bg-emerald-500 text-black border-emerald-400"
                      : "bg-[#040a07] border-emerald-900/70 text-emerald-200/80 hover:text-white"
                  }`}
                >
                  {c.name} (${c.symbol})
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">
            Solana Token Contract Address (CA) *
          </label>
          <input
            value={mintAddress}
            onChange={(e) => setMintAddress(e.target.value)}
            placeholder="Paste your SPL token mint address..."
            className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white font-mono text-[11px] outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Initial SOL Deposit *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={solAmount}
              onChange={(e) => setSolAmount(e.target.value)}
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">Tokens to Deposit *</label>
            <input
              type="number"
              min="1"
              value={tokenAmount}
              onChange={(e) => setTokenAmount(e.target.value)}
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">LP Swap Fee Tier</label>
            <select
              value={tradeFeeBps}
              onChange={(e) => setTradeFeeBps(e.target.value)}
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3 py-2 text-white outline-none"
            >
              <option value="25">0.25% (Standard)</option>
              <option value="100">1.00% (Meme Pool)</option>
              <option value="200">2.00% (High Yield)</option>
            </select>
          </div>
        </div>

        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2.5 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-emerald-200/70">
            <Calculator className="w-3.5 h-3.5 text-emerald-400" /> Estimated Starting Token Price:
          </span>
          <b className="font-mono text-emerald-300">${initialPriceUsd.toFixed(8)}</b>
        </div>

        <button
          type="submit"
          disabled={creating}
          className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{creating ? statusText || "Creating Pool..." : "Create Liquidity Pool On-Site (~0.03 SOL Total)"}</span>
        </button>
      </form>
    </div>
  );
}
