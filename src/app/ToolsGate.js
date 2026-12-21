"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { SystemProgram, Transaction, TransactionInstruction, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Lock, Unlock, Sparkles, Clock, Loader2 } from "lucide-react";
import { getTreasuryPubkey } from "./treasury";
import { sendAll } from "./tools/solanaTools";
import { TOOL_LABEL } from "./tools/toolCount";

const PLANS = [
  { id: "6m", label: "6 Months Pass", sol: 0.015, days: 180, badge: "" },
  { id: "1y", label: "1 Year Pass", sol: 0.02, days: 365, badge: "BEST VALUE" },
];
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export default function ToolsGate({ children, nav = null }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [selectedPlan, setSelectedPlan] = useState("1y");
  const [passInfo, setPassInfo] = useState(null);
  const [checking, setChecking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const addr = wallet.publicKey ? wallet.publicKey.toString() : "";
  const activePlan = PLANS.find((p) => p.id === selectedPlan) || PLANS[1];

  // The pass is checked against real payments on Solana (works on every device)
  const checkPass = useCallback(
    async (sig = "") => {
      if (!addr) return null;
      const qs = new URLSearchParams({ wallet: addr, ...(sig ? { sig } : {}) });
      const res = await fetch(`/api/tools-pass?${qs}`, { cache: "no-store" }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (j?.active) {
        setPassInfo(j);
        return j;
      }
      if (!res || res.status >= 500) throw new Error("check-failed");
      return null;
    },
    [addr]
  );

  useEffect(() => {
    setPassInfo(null);
    setError("");
    if (!addr) return;
    let cancelled = false;
    setChecking(true);
    (async () => {
      // Retry a couple of times if Solana is busy, so a paid pass is never shown as locked
      for (let i = 0; i < 3 && !cancelled; i++) {
        try {
          await checkPass();
          return;
        } catch {
          if (i === 2 && !cancelled) setError("Couldn't check your pass right now (Solana is busy). Refresh in a minute before paying again.");
          await new Promise((r) => setTimeout(r, 4000));
        }
      }
    })().finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, [addr, checkPass]);

  const unlockTools = async () => {
    setError("");
    if (!wallet.publicKey) {
      setError("Connect your Solana wallet first, then unlock the tools.");
      return;
    }
    setPaying(true);
    try {
      const tx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: getTreasuryPubkey(),
          lamports: Math.round(activePlan.sol * LAMPORTS_PER_SOL),
        }),
        new TransactionInstruction({
          programId: MEMO_PROGRAM,
          keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: false }],
          data: new TextEncoder().encode(`CreateCrypto tools pass ${activePlan.id}`),
        })
      );
      const [sig] = await sendAll(connection, wallet, [tx], setStatus);
      setStatus("Payment confirmed. Activating your pass...");
      for (let i = 0; i < 6; i++) {
        if (await checkPass(sig).catch(() => null)) return;
        await new Promise((r) => setTimeout(r, 2500));
      }
      setError(`Payment went through (${sig.slice(0, 8)}...) but the pass check is slow. Refresh in a minute; your pass is tied to your wallet.`);
    } catch (err) {
      setError(err?.message?.includes("User rejected") ? "Payment cancelled in your wallet." : err?.message || "Payment failed. Check your SOL balance.");
    } finally {
      setPaying(false);
      setStatus("");
    }
  };

  if (passInfo) {
    const expiryDate = new Date(passInfo.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    return (
      <div className="space-y-3">
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-black">
            <Unlock className="w-3.5 h-3.5 text-emerald-400" /> {passInfo.plan} Active ({TOOL_LABEL} Pro Tools Unlocked)
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-200/80 font-bold">
            <Clock className="w-3 h-3 text-emerald-400" /> Valid until {expiryDate}
          </span>
        </div>
        {nav}
        {children}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-[#0a1f15] via-[#08130e] to-[#050d0a] border border-emerald-500/50 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-black text-[10px] px-2 py-0.5 rounded-md">
            <Sparkles className="w-3 h-3" /> CREATOR PRO SUITE ({TOOL_LABEL} TOOLS)
          </span>
          <h2 className="font-black text-base text-white flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-emerald-400" /> Unlock {TOOL_LABEL} Pro Solana Creator Tools
          </h2>
          <p className="text-xs text-emerald-100/75 max-w-xl">
            Revoke authorities, lock metadata, burn, airdrop, multi-send SOL, reclaim rent, export holder snapshots, run full rug-check
            reports and more. One payment unlocks everything for your wallet on every device.
          </p>
          {checking && (
            <p className="text-[11px] text-emerald-300 inline-flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" /> Checking your wallet for an active pass...
            </p>
          )}
          {error && <p className="text-[11px] text-red-300 font-bold">{error}</p>}
          {status && <p className="text-[11px] text-emerald-300 font-bold">{status}</p>}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5">
            {PLANS.map((p) => {
              const active = selectedPlan === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlan(p.id)}
                  className={`px-3 py-2 rounded-xl border text-left transition ${
                    active ? "bg-emerald-500/20 border-emerald-400 text-white" : "bg-[#040a07] border-emerald-900/70 text-emerald-200/70 hover:text-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold">{p.label}</span>
                    {p.badge && <span className="text-[8px] font-black bg-yellow-400 text-black px-1.5 rounded">{p.badge}</span>}
                  </div>
                  <p className="font-black text-xs text-emerald-400 mt-0.5">{p.sol} SOL</p>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={unlockTools}
            disabled={paying || checking}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-3 rounded-xl shadow-lg shadow-emerald-500/25 disabled:opacity-50 transition"
          >
            <Unlock className="w-4 h-4" />
            {paying ? "Confirming..." : `Unlock All Tools (${activePlan.sol} SOL)`}
          </button>
        </div>
      </div>

      {nav}
      <div className="relative rounded-2xl overflow-hidden">
        <div className="pointer-events-none select-none opacity-65" aria-hidden="true">{children}</div>
        <div
          onClick={unlockTools}
          className="absolute inset-0 bg-gradient-to-t from-[#040a07] via-[#040a07]/45 to-transparent flex items-end justify-center pb-8 cursor-pointer"
        >
          <div className="bg-[#08130e] border border-emerald-500/60 rounded-2xl px-5 py-3.5 text-center shadow-2xl space-y-1">
            <p className="font-black text-xs text-white flex items-center justify-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-400" /> Preview Mode
            </p>
            <p className="text-[11px] text-emerald-200/80">
              Tap to unlock all {TOOL_LABEL} tools with the <b>{activePlan.label} ({activePlan.sol} SOL)</b>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
