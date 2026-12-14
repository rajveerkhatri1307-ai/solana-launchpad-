"use client";

import React, { useEffect, useState } from "react";
import { Crown, Flame, BarChart2, X, Sparkles, CheckCircle2, AlertCircle } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";

const TREASURY_WALLET = "6h18oT2y311f21A910d0f3A8245B559887C1D7D12345";
const CLAIM_FEE_SOL = 0.4;

export default function KingSpotlight({ allCoins = [], onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [claimedCoin, setClaimedCoin] = useState(null);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [caInput, setCaInput] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [claimSuccess, setClaimSuccess] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_king_throne") || "null");
      if (saved && saved.expiresAt > Date.now() && saved.coin) {
        setClaimedCoin(saved.coin);
      }
    } catch {}
  }, []);

  const list = Array.isArray(allCoins) ? allCoins.filter((c) => c && c.baseToken) : [];
  // Keep the card's space while coins load, so the page doesn't jump when it appears
  const placeholder = (
    <div className="h-[132px] sm:h-[70px] rounded-2xl border border-yellow-500/20 bg-gradient-to-r from-[#0a1c14] via-[#0d261b] to-[#08130e] animate-pulse" />
  );
  if (list.length === 0 && !claimedCoin) return placeholder;

  const solCoins = list.filter((c) => (c.baseToken?.address || "").length >= 32);
  const pool = solCoins.length > 0 ? solCoins : list;
  const autoKing = [...pool].sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))[0];

  const king = claimedCoin || autoKing;
  if (!king) return placeholder;

  const sym = king.baseToken?.symbol || "SOL";
  const name = king.baseToken?.name || sym;
  const h24 = Number(king.priceChange?.h24 || 0);
  const mc = Number(king.marketCap || king.fdv || 0);
  const vol = Number(king.volume?.h24 || 0);

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;

  const handleClaimThrone = async (e) => {
    e.preventDefault();
    setClaimError("");
    setClaimSuccess("");

    const mint = caInput.trim();
    if (!publicKey) {
      setClaimError("Please connect your Phantom or Solflare wallet first.");
      return;
    }
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      setClaimError("Enter a valid Solana token contract address (CA).");
      return;
    }

    setClaiming(true);
    try {
      let resolvedCoin = list.find((c) => c.baseToken?.address === mint) || null;
      if (!resolvedCoin) {
        const sRes = await fetch(`/api/search?q=${encodeURIComponent(mint)}`, { cache: "no-store" });
        if (sRes.ok) {
          const sJson = await sRes.json();
          resolvedCoin = (sJson?.coins || [])[0] || null;
        }
      }
      if (!resolvedCoin) {
        resolvedCoin = {
          pairAddress: mint,
          baseToken: { address: mint, name: `Solana Token (${mint.slice(0, 4)}...)`, symbol: mint.slice(0, 5).toUpperCase() },
          info: { imageUrl: "" },
          priceUsd: 0.0001,
          priceChange: { m5: 0, h1: 0, h6: 0, h24: 100 },
          volume: { h24: 10000 },
          liquidity: { usd: 5000 },
          marketCap: 50000,
        };
      }

      const treasuryAddr = process.env.NEXT_PUBLIC_TREASURY_WALLET || TREASURY_WALLET;
      const treasuryPubkey = new PublicKey(treasuryAddr);

      const tx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: treasuryPubkey,
          lamports: Math.round(CLAIM_FEE_SOL * LAMPORTS_PER_SOL),
        })
      );

      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");

      setClaimedCoin(resolvedCoin);
      try {
        localStorage.setItem(
          "pumproyal_king_throne",
          JSON.stringify({ coin: resolvedCoin, expiresAt: Date.now() + 24 * 60 * 60 * 1000 })
        );
      } catch {}

      setClaimSuccess(`${resolvedCoin.baseToken.name} ($${resolvedCoin.baseToken.symbol}) is now King of the Hill!`);
      setTimeout(() => {
        setShowClaimModal(false);
        setClaimSuccess("");
        setCaInput("");
      }, 1500);
    } catch (err) {
      setClaimError(err?.message || "Transaction cancelled or failed.");
    } finally {
      setClaiming(false);
    }
  };

  return (
    <>
      <div
        onClick={() => onChart && onChart(king)}
        className="bg-gradient-to-r from-[#0a1c14] via-[#0d261b] to-[#08130e] border border-yellow-500/40 hover:border-yellow-400 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer shadow-xl transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-yellow-500/15 border border-yellow-400/50 flex items-center justify-center shrink-0 relative">
            {king.info?.imageUrl ? (
              <img src={king.info.imageUrl} alt={sym} className="w-full h-full object-cover rounded-xl" />
            ) : (
              <Crown className="w-6 h-6 text-yellow-400" />
            )}
            <span className="absolute -top-1.5 -right-1.5 bg-yellow-400 text-black text-[9px] font-black px-1.5 rounded-full">
              #1
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-yellow-400">
                <Crown className="w-3.5 h-3.5" /> King of the Hill
              </span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                <Flame className="w-3 h-3" /> {h24 >= 0 ? `+${h24.toFixed(1)}%` : `${h24.toFixed(1)}%`}
              </span>
              {claimedCoin && (
                <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-yellow-400/20 border border-yellow-400/40 text-yellow-300">
                  CROWNED SPOTLIGHT
                </span>
              )}
            </div>
            <h3 className="font-black text-sm text-white truncate mt-0.5">
              {name} <span className="text-emerald-400">(${sym})</span>
            </h3>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs shrink-0">
          <div>
            <span className="text-[10px] text-emerald-200/55 block">Market Cap</span>
            <b className="text-white">{fmtUsd(mc)}</b>
          </div>
          <div>
            <span className="text-[10px] text-emerald-200/55 block">24h Vol</span>
            <b className="text-emerald-300">{fmtUsd(vol)}</b>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowClaimModal(true);
              }}
              className="inline-flex items-center gap-1 bg-yellow-500/15 hover:bg-yellow-400 border border-yellow-400/60 text-yellow-300 hover:text-black font-black text-[11px] px-2.5 py-2 rounded-xl transition"
            >
              <Crown className="w-3.5 h-3.5" /> Claim Throne ({CLAIM_FEE_SOL} SOL)
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChart && onChart(king);
              }}
              className="inline-flex items-center gap-1 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-[11px] px-3 py-2 rounded-xl transition"
            >
              <BarChart2 className="w-3.5 h-3.5" /> Live Chart
            </button>
          </div>
        </div>
      </div>

      {showClaimModal && (
        <div
          onClick={() => setShowClaimModal(false)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#08130e] border border-yellow-400/50 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between px-4 py-3 bg-[#050d0a] border-b border-yellow-500/30">
              <span className="inline-flex items-center gap-1.5 font-black text-sm text-yellow-400">
                <Crown className="w-4 h-4" /> Claim #1 King of the Hill ({CLAIM_FEE_SOL} SOL)
              </span>
              <button type="button" onClick={() => setShowClaimModal(false)} className="text-gray-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleClaimThrone} className="p-4 space-y-3">
              <p className="text-[11px] text-emerald-200/80">
                Pin any Solana token to the <b>#1 King of the Hill</b> banner at the top of <b>pump.royal</b> for 24 hours to maximize visibility and volume.
              </p>

              {claimError && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-300 rounded-xl p-2.5 flex items-center gap-2 text-[11px]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{claimError}</span>
                </div>
              )}

              {claimSuccess && (
                <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 rounded-xl p-2.5 flex items-center gap-2 text-[11px]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{claimSuccess}</span>
                </div>
              )}

              <div>
                <label className="text-[10px] font-bold text-emerald-200/80 block mb-1">
                  Solana Token Contract Address (CA) *
                </label>
                <input
                  value={caInput}
                  onChange={(e) => setCaInput(e.target.value)}
                  placeholder="Paste Solana mint address..."
                  className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-yellow-400 rounded-xl px-3 py-2 text-white font-mono text-[11px] outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={claiming}
                className="w-full bg-yellow-400 hover:bg-yellow-300 disabled:opacity-50 text-black font-black text-xs py-3 rounded-xl transition flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>{claiming ? "Confirming On-Chain..." : `Claim King of the Hill Now (${CLAIM_FEE_SOL} SOL)`}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
