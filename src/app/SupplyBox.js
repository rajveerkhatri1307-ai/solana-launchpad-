"use client";

import React, { useEffect, useState } from "react";
import { PieChart, CheckCircle2 } from "lucide-react";

// "Who owns what" for coins launched on CreateCrypto: the split comes from the coin's own launch
// settings on-chain (/api/curve?mint=): tokens sold on the curve, tokens added to the Meteora pool
// at graduation, the creator's locked share and the platform's share. Coins launched elsewhere
// show nothing. Pass `coin` (an /api/curve coin) to skip the fetch.

const M = (n) => `${(n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })}M`;
const P = (n, t) => `${((n / t) * 100).toFixed(1).replace(/\.0$/, "")}%`;

export default function SupplyBox({ mint, coin: given = null, className = "" }) {
  const [coin, setCoin] = useState(given);

  useEffect(() => {
    if (given) {
      setCoin(given);
      return;
    }
    if (!mint || mint.length < 32) return;
    let off = false;
    fetch(`/api/curve?mint=${mint}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !off && setCoin(d?.coin || null))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [mint, given]);

  const s = coin?.split;
  if (!coin?.onSiteConfig && !given) return null;
  if (!s) return null;
  const total = coin.supply || s.curve + s.pool + s.creator + s.platform;
  const grad = coin.graduated;
  const rows = [
    { k: "curve", label: "Buyers (bonding curve)", n: s.curve, color: "#10b981", note: grad ? "Sold to buyers before graduation" : `Sold to buyers as they buy · ${Math.round((coin.progress || 0) * 100)}% of the way to graduation` },
    { k: "pool", label: "Meteora pool", n: s.pool, color: "#38bdf8", note: grad ? "In the pool with the SOL raised; liquidity locked forever" : "Added to the pool with the SOL raised at graduation; liquidity locked forever" },
    { k: "creator", label: "Creator", n: s.creator, color: "#f59e0b", note: grad ? "Released to the creator at graduation" : "Locked until graduation" },
    { k: "platform", label: "CreateCrypto (platform)", n: s.platform, color: "#a78bfa", note: grad ? "Released to the platform at graduation" : "Can't be touched before graduation" },
  ].filter((r) => r.n > 0);

  return (
    <div className={`bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 ${className}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="font-black text-xs text-white flex items-center gap-1.5">
          <PieChart className="w-4 h-4 text-emerald-400" /> Who owns the supply
        </span>
        <span className="text-[9px] text-emerald-200/40 font-mono">{M(total)} tokens · read on-chain</span>
      </div>
      <div className="flex h-2.5 rounded-full overflow-hidden mb-3">
        {rows.map((r) => (
          <div key={r.k} style={{ width: `${(r.n / total) * 100}%`, background: r.color }} title={`${r.label} ${P(r.n, total)}`} />
        ))}
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.k} className="flex items-start gap-2">
            <span className="mt-1 w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: r.color }} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="font-bold text-white">{r.label}</span>
                <span className="font-black text-white font-mono">
                  {P(r.n, total)} <span className="text-emerald-200/50 font-normal">· {M(r.n)}</span>
                </span>
              </div>
              <p className="text-[10px] text-emerald-200/55">{r.note}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 pt-2 border-t border-emerald-900/50 grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] text-emerald-200/70">
        <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-emerald-400" /> No new tokens can ever be minted</span>
        <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-emerald-400" /> Pool liquidity locked forever</span>
      </div>
    </div>
  );
}
