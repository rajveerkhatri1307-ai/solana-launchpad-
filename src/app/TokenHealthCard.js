"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, Flame } from "lucide-react";

export default function TokenHealthCard({ mint, isSolana = false }) {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    if (!isSolana || !mint) {
      setHealth(null);
      return;
    }

    let cancelled = false;
    fetch(`/api/token-holders?mint=${encodeURIComponent(mint)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.health) setHealth(d.health);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [mint, isSolana]);

  if (!isSolana || !health) return null;

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5 text-[11px] font-mono">
      <div className="flex items-center justify-between">
        <span className="font-sans text-xs font-black text-white">On-Chain Token Audit</span>
        <span className="text-[10px] text-emerald-300/60">Solana RPC</span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="bg-[#08130e] rounded-lg p-1.5">
          <div className="text-[9px] text-emerald-200/50">MINT AUTH</div>
          <div className={`font-bold mt-0.5 flex items-center justify-center gap-1 ${health.mintRevoked ? "text-emerald-400" : "text-amber-400"}`}>
            {health.mintRevoked ? <ShieldCheck className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
            <span>{health.mintRevoked ? "Revoked" : "Active"}</span>
          </div>
        </div>

        <div className="bg-[#08130e] rounded-lg p-1.5">
          <div className="text-[9px] text-emerald-200/50">FREEZE AUTH</div>
          <div className={`font-bold mt-0.5 flex items-center justify-center gap-1 ${health.freezeRevoked ? "text-emerald-400" : "text-amber-400"}`}>
            {health.freezeRevoked ? <ShieldCheck className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
            <span>{health.freezeRevoked ? "Revoked" : "Active"}</span>
          </div>
        </div>

        <div className="bg-[#08130e] rounded-lg p-1.5">
          <div className="text-[9px] text-emerald-200/50">TOP 10 HOLD</div>
          <div className={`font-bold mt-0.5 ${health.top10Pct <= 35 ? "text-emerald-400" : "text-amber-400"}`}>
            {health.top10Pct}%
          </div>
        </div>
      </div>

      {health.curveProgressPct !== null && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-emerald-200/70 flex items-center gap-1">
              <Flame className="w-3 h-3 text-amber-400" />
              <span>Bonding Curve Progress</span>
            </span>
            <span className="font-black text-emerald-400">
              {health.graduated ? "Graduated to DEX ✓" : `${health.curveProgressPct}%`}
            </span>
          </div>
          <div className="w-full h-1.5 bg-emerald-950 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 rounded-full transition-all"
              style={{ width: `${health.curveProgressPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
