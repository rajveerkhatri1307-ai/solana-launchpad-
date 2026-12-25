"use client";

// The Tools pass: one small payment opens every tool for a wallet on all its devices. The pass is the payment
// itself: /api/tools-pass looks for it on Solana, so nothing is stored about the visitor.
import React, { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { SystemProgram, Transaction, TransactionInstruction, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { CheckCircle2, Clock, Loader2, Lock, Unlock } from "lucide-react";
import { getTreasuryPubkey } from "./treasury";
import { sendAll } from "./tools/solanaTools";
import { TOOL_COUNT } from "./tools/toolCount";
import { useSolPrice } from "./tools/ui";
import { useUsdInr } from "./fx";

export const PLANS = [
  { id: "6m", label: "6 months", sol: 0.015, days: 180, badge: "" },
  { id: "1y", label: "1 year", sol: 0.02, days: 365, badge: "BEST VALUE" },
];
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

/** The connected wallet's pass: { addr, info (null = no pass), checking, paying, status, error, planId, setPlanId, plan, unlock() } */
export function usePass() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [planId, setPlanId] = useState("1y");
  const [info, setInfo] = useState(null);
  const [checking, setChecking] = useState(false);
  const [paying, setPaying] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const addr = wallet.publicKey ? wallet.publicKey.toString() : "";
  const plan = PLANS.find((p) => p.id === planId) || PLANS[1];

  // The pass is checked against real payments on Solana (works on every device)
  const checkPass = useCallback(
    async (sig = "") => {
      if (!addr) return null;
      const qs = new URLSearchParams({ wallet: addr, ...(sig ? { sig } : {}) });
      const res = await fetch(`/api/tools-pass?${qs}`, { cache: "no-store" }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (j?.active) {
        setInfo(j);
        return j;
      }
      if (!res || res.status >= 500) throw new Error("check-failed");
      return null;
    },
    [addr]
  );

  useEffect(() => {
    setInfo(null);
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

  const unlock = async () => {
    setError("");
    if (!wallet.publicKey) {
      setVisible(true);
      return;
    }
    setPaying(true);
    try {
      const tx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: getTreasuryPubkey(),
          lamports: Math.round(plan.sol * LAMPORTS_PER_SOL),
        }),
        new TransactionInstruction({
          programId: MEMO_PROGRAM,
          keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: false }],
          data: new TextEncoder().encode(`CreateCrypto tools pass ${plan.id}`),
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

  return { addr, info, checking, paying, status, error, planId, setPlanId, plan, unlock };
}

export function PassChip({ pass }) {
  if (!pass.info) return null;
  const until = new Date(pass.info.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-black text-emerald-300" title={pass.info.plan}>
      <Unlock className="w-3.5 h-3.5" /> Pass active <span className="font-bold text-emerald-200/70 inline-flex items-center gap-1"><Clock className="w-3 h-3" /> until {until}</span>
    </span>
  );
}

// ~₹ value of a SOL amount at the live SOL price and the day's rupee rate ("" until both are known)
const rupees = (sol, solUsd, rate) => (solUsd > 0 && rate > 0 ? `about ₹${Math.round(sol * solUsd * rate).toLocaleString("en-IN")}` : "");

/** What a visitor without a pass sees: the two plans and one button. */
export function PassCard({ pass, wide = false }) {
  const solUsd = useSolPrice();
  const rate = useUsdInr();
  const { addr, checking, paying, status, error, planId, setPlanId, plan, unlock } = pass;
  return (
    <div className={`rounded-2xl border border-emerald-500/50 bg-gradient-to-br from-[#0a1f15] via-[#08130e] to-[#050d0a] p-4 ${wide ? "lg:flex lg:items-center lg:justify-between lg:gap-6" : ""}`}>
      <div className={wide ? "lg:max-w-xl" : ""}>
        <p className="flex items-center gap-2 text-base font-black text-white">
          <Lock className="w-4 h-4 text-emerald-400 shrink-0" /> One pass opens all {TOOL_COUNT} tools
        </p>
        <p className="mt-1 text-[13px] leading-snug text-emerald-100/75">Pay once from your wallet. The pass works on every device that wallet connects to, and nothing renews by itself.</p>
        {!wide && (
          <ul className="mt-2 space-y-1 text-[13px] text-emerald-100/80">
            {["Every tool, also the ones added later", "Your wallet signs, nobody else can", "Tested first: a failing action is never sent"].map((x) => (
              <li key={x} className="flex items-start gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> {x}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={`mt-3 space-y-2 ${wide ? "lg:mt-0 lg:w-[380px] lg:shrink-0" : ""}`}>
        <div className="grid grid-cols-2 gap-2">
          {PLANS.map((p) => (
            <button key={p.id} type="button" onClick={() => setPlanId(p.id)} aria-pressed={planId === p.id} className={`rounded-xl border px-3 py-2 text-left ${planId === p.id ? "border-emerald-400 bg-emerald-500/20" : "border-emerald-900/70 bg-[#040a07] hover:border-emerald-600/70"}`}>
              <span className="flex items-center justify-between gap-1 text-xs font-bold text-emerald-200/80">
                {p.label} {p.badge && <span className="rounded bg-yellow-400 px-1.5 text-[9px] font-black text-black">{p.badge}</span>}
              </span>
              <span className="block text-sm font-black text-white">{p.sol} SOL</span>
              <span className="block text-[11px] text-emerald-200/55">{rupees(p.sol, solUsd, rate) || " "}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={unlock} disabled={paying || checking} className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-3 text-sm font-black text-black disabled:opacity-60">
          {paying || checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
          {paying ? "Confirming..." : checking ? "Looking for your pass..." : addr ? `Open all tools for ${plan.sol} SOL` : "Connect wallet to open the tools"}
        </button>
        {status && <p className="text-xs font-bold text-emerald-300">{status}</p>}
        {error && <p className="text-xs font-bold text-red-300">{error}</p>}
      </div>
    </div>
  );
}
