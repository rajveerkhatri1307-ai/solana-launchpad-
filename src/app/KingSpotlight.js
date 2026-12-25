"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Crown, Flame, BarChart2, X, Sparkles, CheckCircle2, AlertCircle, Clock } from "lucide-react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction, LAMPORTS_PER_SOL, ComputeBudgetProgram } from "@solana/web3.js";
import { TREASURY_ADDRESS } from "./treasury";
import { genuineNow } from "./liveQuotes";
import TokenLogo from "./TokenLogo";
import { coinChain } from "./chains";
import { lifeAge } from "./lifeAge";
import { useCoinCheck } from "./priceVerifier";
import { fmtPct } from "./pctFormat";

// King of the Hill: the #1 banner on the Market page and the Pro Hub.
// A paid claim (1 SOL, verified on-chain by /api/king-throne) shows to every visitor for 24h;
// with no paid claim, the banner shows the top real 24h gainer.
export const CLAIM_FEE_SOL = 1;
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function throneMemoIx(payer, mint) {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    data: new TextEncoder().encode(`pumproyal-throne:${mint}`),
  });
}

const fmtUsd = (n) => {
  const v = Number(n);
  if (n == null || !Number.isFinite(v) || v <= 0) return "—";
  return v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;
};
const fmtLeft = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

function useThrone() {
  const [st, setSt] = useState(null);
  const load = useCallback(() => {
    fetch("/api/king-throne", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSt(d))
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [load]);
  return [st, setSt, load];
}

export default function KingSpotlight({ allCoins = [], onChart }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [throne, setThrone] = useThrone();
  const [now, setNow] = useState(() => Date.now());

  const [showClaimModal, setShowClaimModal] = useState(false);
  const [caInput, setCaInput] = useState("");
  const [preview, setPreview] = useState(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [claimSuccess, setClaimSuccess] = useState("");

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const list = useMemo(() => (Array.isArray(allCoins) ? allCoins.filter((c) => c && c.baseToken) : []), [allCoins]);

  // Top real 24h gainers among genuine Solana coins with trading behind it: the first one is the king
  const contenders = useMemo(() => {
    const out = [];
    for (const c of list) {
      if ((c.baseToken?.address || "").length < 32) continue;
      // the throne is a Solana feature (claims are Solana payments for Solana coins)
      if (coinChain(c) !== "solana") continue;
      const h = Number(c.priceChange?.h24);
      if (c.priceChange?.h24 == null || !Number.isFinite(h) || !(Number(c.volume?.h24) > 1000)) continue;
      if (!genuineNow(c)) continue;
      out.push(c);
    }
    return out.sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24)).slice(0, 5);
  }, [list]);
  const autoKing = contenders[0] || null;

  const paid = throne?.king && throne.king.expiresAt > now ? throne.king : null;
  // Prefer the table's live row for the crowned coin (freshest figures)
  const king = paid ? list.find((c) => c.baseToken?.address === paid.mint) || paid.coin : autoKing;
  // the king and the next contenders get the robot's checked figures, like the table's rows: the banner shows
  // the same price and % as the table, and the crown goes to a gain the sources really agree on
  useCoinCheck([...(paid?.mint ? [paid.mint] : []), ...contenders.map((c) => c.baseToken.address)]);

  const placeholder = <div className="h-[106px] sm:h-[62px] rounded-2xl border border-yellow-500/20 bg-gradient-to-r from-[#0a1c14] via-[#0d261b] to-[#08130e] animate-pulse" />;

  const openClaim = (e) => {
    e?.stopPropagation();
    setClaimError("");
    setClaimSuccess("");
    setPreview(null);
    setShowClaimModal(true);
  };

  const handleClaimThrone = async (e) => {
    e.preventDefault();
    setClaimError("");
    setClaimSuccess("");
    const mint = caInput.trim();
    if (!publicKey) return setClaimError("Connect your wallet first (Select Wallet, top right).");
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return setClaimError("Enter a valid Solana token contract address (CA).");

    setClaiming(true);
    try {
      // 1. The coin must be real: a live market, or an on-chain name and logo
      const chk = await fetch(`/api/king-throne?mint=${encodeURIComponent(mint)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      if (!chk?.coin) throw new Error(chk?.error || "No real Solana coin found at that address. Check the CA and try again.");
      setPreview(chk.coin);

      // 2. Enough SOL for 1 SOL + network fee
      const bal = await connection.getBalance(publicKey, "confirmed");
      const need = CLAIM_FEE_SOL * LAMPORTS_PER_SOL + 15000;
      if (bal < need) throw new Error(`You need at least ${(need / LAMPORTS_PER_SOL).toFixed(4)} SOL. Your wallet has ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL.`);

      // 3. Pay 1 SOL to the fee wallet with the throne memo, so the claim is on-chain
      const tx = new Transaction().add(
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50000 }),
        SystemProgram.transfer({ fromPubkey: publicKey, toPubkey: new PublicKey(TREASURY_ADDRESS), lamports: CLAIM_FEE_SOL * LAMPORTS_PER_SOL }),
        throneMemoIx(publicKey, mint)
      );
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;
      const sim = await connection.simulateTransaction(tx);
      if (sim.value.err) throw new Error("This payment would fail on Solana: " + JSON.stringify(sim.value.err));

      const sig = await sendTransaction(tx, connection, { skipPreflight: false });
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error("The payment failed on Solana, so nothing was charged except the network fee.");

      // 4. Register it now (the server checks the transaction itself)
      const reg = await fetch("/api/king-throne", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sig }) })
        .then((r) => r.json())
        .catch(() => null);
      if (reg?.king || reg?.claim) setThrone(reg);
      const startsAt = reg?.claim?.startsAt;
      const name = chk.coin.baseToken?.name || "Your coin";
      setClaimSuccess(
        startsAt && startsAt > Date.now() + 60000
          ? `Paid! ${name} is queued and takes the throne in ${fmtLeft(startsAt - Date.now())}, for 24 hours.`
          : `${name} is now King of the Hill for 24 hours!`
      );
      setTimeout(() => {
        setShowClaimModal(false);
        setCaInput("");
      }, 2500);
    } catch (err) {
      setClaimError(/reject|cancel/i.test(err?.message || "") ? "You cancelled the payment. Nothing was charged." : err?.message || "The payment didn't go through.");
    } finally {
      setClaiming(false);
    }
  };

  if (!king) return placeholder;

  const sym = king.baseToken?.symbol || "";
  const name = king.baseToken?.name || sym;
  const h24raw = king.priceChange?.h24;
  const h24 = h24raw == null ? null : Number(h24raw);
  // a coin younger than a day: its change since its first trade, tagged with its age
  const life = h24 != null && !king.pcWin?.h24 ? lifeAge(king) : null;
  const mc = king.marketCap ?? king.fdv;
  const vol = king.volume?.h24;
  // Only when someone holds the throne (or is queued) does a new claim wait
  const nextFree = (throne?.king || throne?.queue?.length) && throne.nextFreeAt > Date.now() + 60000 ? throne.nextFreeAt : null;

  return (
    <>
      <div onClick={() => onChart && !king.noMarket && onChart(king)} className="king-aura rounded-2xl cursor-pointer">
        <div className="king-inner relative rounded-[15px] p-2.5 sm:px-4 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 overflow-hidden">
          <span className="king-shine" aria-hidden />
          <span className="king-spark" style={{ left: "8%", animationDelay: "0s" }} aria-hidden />
          <span className="king-spark" style={{ left: "31%", animationDelay: "1.3s" }} aria-hidden />
          <span className="king-spark" style={{ left: "54%", animationDelay: "2.1s" }} aria-hidden />
          <span className="king-spark" style={{ left: "77%", animationDelay: "0.7s" }} aria-hidden />
          <span className="king-spark" style={{ left: "92%", animationDelay: "2.8s" }} aria-hidden />

          <div className="relative flex items-center gap-3 min-w-0">
            <div className="king-logo w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-yellow-500/15 border border-yellow-300/70 flex items-center justify-center shrink-0 relative">
              <TokenLogo src={king.info?.imageUrl} mint={king.baseToken?.address} symbol={sym} sizeClass="w-full h-full rounded-xl text-sm" hd />
              <Crown className="king-crown absolute -top-2.5 left-1/2 -translate-x-1/2 w-4 h-4 text-yellow-300" />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="king-title text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em]">King of the Hill</span>
                {h24 != null && Number.isFinite(h24) && (
                  <span className={`inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 rounded ${h24 >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"}`}>
                    <Flame className="w-3 h-3" /> {fmtPct(h24)}
                    {life && <span className="font-bold opacity-70" title={`Change since its first trade, ${life} ago`}>&nbsp;· {life}</span>}
                  </span>
                )}
                {paid ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 rounded bg-yellow-400/20 border border-yellow-400/40 text-yellow-200">
                    <Clock className="w-3 h-3" /> CROWNED · {fmtLeft(paid.expiresAt - now)} left
                  </span>
                ) : (
                  <span className="text-[9px] font-black px-1.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300/80">TOP REAL GAINER</span>
                )}
              </div>
              <h3 className="font-black text-xs sm:text-sm text-white truncate mt-0.5">
                {name} {sym && <span className="text-yellow-300">(${sym})</span>}
              </h3>
            </div>
          </div>

          <div className="relative flex items-center justify-between sm:justify-end gap-2.5 sm:gap-4 text-[11px] sm:text-[13px] shrink-0">
            {fmtUsd(mc) !== "—" && (
              <div>
                <span className="text-[9px] sm:text-[10px] text-yellow-100/55 block">Market Cap</span>
                <b className="text-white">{fmtUsd(mc)}</b>
              </div>
            )}
            {fmtUsd(vol) !== "—" && (
              <div>
                <span className="text-[9px] sm:text-[10px] text-yellow-100/55 block">24h Vol</span>
                <b className="text-emerald-300">{fmtUsd(vol)}</b>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={openClaim}
                className="king-btn inline-flex items-center gap-1.5 text-black font-black text-[10px] sm:text-xs px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg"
              >
                <Crown className="w-3.5 h-3.5" /> Claim Throne · {CLAIM_FEE_SOL} SOL
              </button>
              {!king.noMarket && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChart && onChart(king);
                  }}
                  className="inline-flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-yellow-300/40 text-yellow-100 font-black text-[10px] sm:text-xs px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition"
                >
                  <BarChart2 className="w-3.5 h-3.5" /> Chart
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {showClaimModal && (
        <div onClick={() => !claiming && setShowClaimModal(false)} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3">
          <div onClick={(e) => e.stopPropagation()} className="king-aura rounded-2xl w-full max-w-md shadow-2xl text-xs">
            <div className="king-inner rounded-[15px] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-yellow-500/30">
                <span className="inline-flex items-center gap-1.5 font-black text-sm text-yellow-300">
                  <Crown className="w-4 h-4" /> Claim King of the Hill · {CLAIM_FEE_SOL} SOL
                </span>
                <button type="button" onClick={() => !claiming && setShowClaimModal(false)} className="text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleClaimThrone} className="p-4 space-y-3">
                <p className="text-[11px] text-yellow-50/80 leading-relaxed">
                  Pin your Solana coin to the <b>#1 King of the Hill</b> banner on the Market page and Pro Hub for <b>24 hours</b>. Every visitor sees it.
                  The payment is checked on Solana, so the crown works on every device.
                </p>
                <div className="rounded-xl bg-black/30 border border-yellow-500/20 px-3 py-2 text-[11px] text-yellow-100/80">
                  {nextFree ? (
                    <>
                      The throne is taken. A new claim joins the queue and starts in <b className="text-yellow-300">{fmtLeft(nextFree - now)}</b>, for a full 24 hours.
                    </>
                  ) : (
                    <>The throne is open: your coin is crowned the moment the payment confirms.</>
                  )}
                </div>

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
                  <label className="text-[10px] font-bold text-yellow-100/80 block mb-1">Solana token contract address (CA)</label>
                  <input
                    value={caInput}
                    onChange={(e) => setCaInput(e.target.value)}
                    placeholder="Paste the coin's mint address..."
                    className="w-full bg-[#040a07] border border-yellow-900/70 focus:border-yellow-400 rounded-xl px-3 py-2 text-white font-mono text-[11px] outline-none"
                  />
                </div>
                {preview && (
                  <div className="flex items-center gap-2 rounded-xl bg-black/30 border border-emerald-500/30 px-3 py-2">
                    {preview.info?.imageUrl ? <img src={preview.info.imageUrl} alt="" className="w-7 h-7 rounded-lg object-cover" /> : <Crown className="w-5 h-5 text-yellow-300" />}
                    <span className="font-black text-white truncate">
                      {preview.baseToken?.name} <span className="text-yellow-300">${preview.baseToken?.symbol}</span>
                    </span>
                  </div>
                )}

                <button type="submit" disabled={claiming} className="king-btn w-full disabled:opacity-60 text-black font-black text-xs py-3 rounded-xl flex items-center justify-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>{claiming ? "Confirming on Solana..." : `Pay ${CLAIM_FEE_SOL} SOL & Claim the Throne`}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
