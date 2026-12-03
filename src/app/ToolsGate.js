"use client";

import React, { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Lock, Unlock, Sparkles, Clock } from "lucide-react";
import { getTreasuryPubkey } from "./treasury";

const PLANS = [
  { id: "6m", label: "6 Months Pass", sol: 0.015, days: 180, badge: "" },
  { id: "1y", label: "1 Year Pass", sol: 0.02, days: 365, badge: "BEST VALUE" },
];

export default function ToolsGate({ children }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [selectedPlan, setSelectedPlan] = useState("1y");
  const [passInfo, setPassInfo] = useState(null);
  const [paying, setPaying] = useState(false);

  const addr = wallet.publicKey ? wallet.publicKey.toString() : "";

  useEffect(() => {
    if (!addr) {
      setPassInfo(null);
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_tools_passes") || "{}");
      const entry = saved[addr];
      if (entry && Number(entry.expiresAt) > Date.now()) {
        setPassInfo(entry);
      } else {
        setPassInfo(null);
      }
    } catch {
      setPassInfo(null);
    }
  }, [addr]);

  const activePlan = PLANS.find((p) => p.id === selectedPlan) || PLANS.at(1);

  const unlockTools = async () => {
    if (!wallet.publicKey) {
      alert("Connect your Solana wallet first to unlock the 20+ Pro Tools Suite!");
      return;
    }
    setPaying(true);
    try {
      const dest = getTreasuryPubkey();
      const tx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: dest,
          lamports: Math.round(activePlan.sol * LAMPORTS_PER_SOL),
        })
      );
      const sig = await wallet.sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");

      const entry = {
        plan: activePlan.label,
        sol: activePlan.sol,
        expiresAt: Date.now() + activePlan.days * 86400000,
        sig,
      };

      try {
        const saved = JSON.parse(localStorage.getItem("pumproyal_tools_passes") || "{}");
        saved[addr] = entry;
        localStorage.setItem("pumproyal_tools_passes", JSON.stringify(saved));
      } catch {}

      setPassInfo(entry);
    } catch (err) {
      alert("Unlock failed: " + (err.message || "Check SOL balance"));
    } finally {
      setPaying(false);
    }
  };

  if (passInfo) {
    const expiryDate = new Date(passInfo.expiresAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    return (
      <div className="space-y-3">
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-black">
            <Unlock className="w-3.5 h-3.5 text-emerald-400" /> {passInfo.plan} Active (24 Pro Tools Unlocked)
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-200/80 font-bold">
            <Clock className="w-3 h-3 text-emerald-400" /> Valid until {expiryDate}
          </span>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-[#0a1f15] via-[#08130e] to-[#050d0a] border border-emerald-500/50 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-black text-[10px] px-2 py-0.5 rounded-md">
            <Sparkles className="w-3 h-3" /> CREATOR PRO SUITE (24 TOOLS)
          </span>
          <h2 className="font-black text-base text-white flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-emerald-400" /> Preview &amp; Unlock 20+ Pro Solana Creator Tools
          </h2>
          <p className="text-xs text-emerald-100/75 max-w-xl">
            Inspect the full 24-tool toolkit below. Choose a flat software pass to unlock unlimited Token Safety Scans, Whale Concentration Audits, Supply Burns, Batch Airdrops, LP Simulators, and SOL Rent Reclaims.
          </p>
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
                    active
                      ? "bg-emerald-500/20 border-emerald-400 text-white"
                      : "bg-[#040a07] border-emerald-900/70 text-emerald-200/70 hover:text-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold">{p.label}</span>
                    {p.badge && (
                      <span className="text-[8px] font-black bg-yellow-400 text-black px-1.5 py-0.2 rounded">
                        {p.badge}
                      </span>
                    )}
                  </div>
                  <p className="font-black text-xs text-emerald-400 mt-0.5">{p.sol} SOL</p>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={unlockTools}
            disabled={paying}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs px-4 py-3 rounded-xl shadow-lg shadow-emerald-500/25 disabled:opacity-50 transition"
          >
            <Unlock className="w-4 h-4" />
            {paying ? "Confirming..." : `Unlock 20+ Tools (${activePlan.sol} SOL)`}
          </button>
        </div>
      </div>

      <div className="relative rounded-2xl overflow-hidden">
        <div className="pointer-events-none select-none opacity-65">{children}</div>
        <div
          onClick={unlockTools}
          className="absolute inset-0 bg-gradient-to-t from-[#040a07] via-[#040a07]/45 to-transparent flex items-end justify-center pb-8 cursor-pointer"
        >
          <div className="bg-[#08130e] border border-emerald-500/60 rounded-2xl px-5 py-3.5 text-center shadow-2xl space-y-1">
            <p className="font-black text-xs text-white flex items-center justify-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-400" /> 20+ Pro Tools Preview Mode
            </p>
            <p className="text-[11px] text-emerald-200/80">
              Tap to unlock all 24 tools with your selected <b>{activePlan.label} ({activePlan.sol} SOL)</b>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
