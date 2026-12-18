"use client";

import React, { useMemo } from "react";
import { Activity, Layers } from "lucide-react";
import { solanaDexCoins, num, fmtUsd } from "./hubPick";

// Order flow: real buy and sell trades summed across the Solana pools the site tracks, per
// timeframe, plus where today's trading money sits by market-cap size. Shares and money only.
const TFS = [
  { id: "m5", label: "5 min" },
  { id: "h1", label: "1 hour" },
  { id: "h6", label: "6 hours" },
  { id: "h24", label: "24 hours" },
];
const TIERS = [
  { label: "Under $100K", max: 1e5 },
  { label: "$100K – $1M", max: 1e6 },
  { label: "$1M – $10M", max: 1e7 },
  { label: "$10M – $100M", max: 1e8 },
  { label: "Over $100M", max: Infinity },
];
const fmtN = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));

export default function HubOrderFlow({ coins = [] }) {
  const pool = useMemo(() => solanaDexCoins(coins), [coins]);

  const flow = useMemo(
    () =>
      TFS.map((t) => {
        let buys = 0, sells = 0;
        for (const c of pool) {
          const x = c.txns?.[t.id];
          const b = num(x?.buys), s = num(x?.sells);
          if (b == null || s == null) continue; // a pool without this figure is left out
          buys += b;
          sells += s;
        }
        const n = buys + sells;
        return { ...t, buys, sells, share: n > 0 ? buys / n : null };
      }),
    [pool]
  );

  const tiers = useMemo(() => {
    const rows = TIERS.map((t) => ({ ...t, vol: 0, upVol: 0 }));
    for (const c of pool) {
      const cap = num(c.marketCap) ?? num(c.fdv);
      const vol = num(c.volume?.h24);
      if (cap == null || !(cap > 0) || !(vol > 0)) continue;
      const r = rows.find((t) => cap < t.max);
      r.vol += vol;
      if ((num(c.priceChange?.h24) ?? 0) > 0) r.upVol += vol;
    }
    const total = rows.reduce((s, r) => s + r.vol, 0);
    return { rows, total };
  }, [pool]);

  if (flow.every((f) => f.share == null) && tiers.total === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-black text-white">Order Flow</h3>
          <span className="text-[11px] text-emerald-200/50">real buy vs sell trades</span>
        </div>
        {flow.map((f) => (
          <div key={f.id} className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-emerald-200/70">{f.label}</span>
              {f.share == null ? (
                <span className="text-emerald-200/40">—</span>
              ) : (
                <span>
                  <b className="text-emerald-400">{Math.round(f.share * 100)}% buys</b>
                  <span className="text-emerald-200/40"> · {fmtN(f.buys)} / {fmtN(f.sells)}</span>
                </span>
              )}
            </div>
            <div className="h-2 rounded-full bg-red-500/70 overflow-hidden">
              {f.share != null && <div className="h-full bg-emerald-500" style={{ width: `${f.share * 100}%` }} />}
            </div>
          </div>
        ))}
        <div className="text-[11px] text-emerald-200/45">
          {(() => {
            const a = flow[1].share, b = flow[3].share;
            if (a == null || b == null) return "Buyers vs sellers across the tracked Solana pools.";
            const d = Math.round((a - b) * 100);
            return d >= 3 ? `Buying is stronger this hour than across the day (+${d} pts).` : d <= -3 ? `Selling is heavier this hour than across the day (${d} pts).` : "This hour's flow is in line with the day.";
          })()}
        </div>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-black text-white">Money by Market Cap</h3>
          <span className="text-[11px] text-emerald-200/50">share of 24h volume</span>
        </div>
        {tiers.rows.map((r) => {
          const share = tiers.total > 0 ? r.vol / tiers.total : 0;
          const up = r.vol > 0 ? Math.round((r.upVol / r.vol) * 100) : null;
          return (
            <div key={r.label} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-emerald-200/70">{r.label}</span>
                <span>
                  <b className="text-white">{Math.round(share * 100)}%</b>
                  <span className="text-emerald-200/40"> · {fmtUsd(r.vol)}</span>
                  {up != null && <span className={up >= 50 ? "text-emerald-400" : "text-red-400"}> · {up}% in risers</span>}
                </span>
              </div>
              <div className="h-2 rounded-full bg-emerald-950 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-emerald-500 to-amber-400" style={{ width: `${share * 100}%` }} />
              </div>
            </div>
          );
        })}
        <div className="text-[11px] text-emerald-200/45">&quot;In risers&quot; is the share of that money traded in coins up over 24h.</div>
      </div>
    </div>
  );
}
