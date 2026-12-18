"use client";

import React, { useMemo, useState } from "react";
import { Fish, Users } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { solanaDexCoins, num, fmtPct, fmtUsd } from "./hubPick";

// Whale meter: coins where the average trade in the last hour is biggest (the pool's real
// 1h volume ÷ its real 1h trade count), and unique wallets buying vs selling where the
// source reports them. A coin missing either figure is left out, never estimated.
const TFS = [
  { id: "m5", label: "5m" },
  { id: "h1", label: "1h" },
  { id: "h6", label: "6h" },
  { id: "h24", label: "24h" },
];
const fmtN = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));

export default function HubWhales({ coins = [], onChart }) {
  const [tf, setTf] = useState("h1");
  const pool = useMemo(() => solanaDexCoins(coins), [coins]);

  const whales = useMemo(
    () =>
      pool
        .map((c) => {
          const v1 = num(c.volume?.h1);
          const t = c.txns?.h1;
          const n = num(t?.buys) != null && num(t?.sells) != null ? num(t.buys) + num(t.sells) : null;
          if (!(v1 >= 2000) || !(n >= 10)) return null; // needs real 1h volume and at least 10 trades
          return { c, avg: v1 / n, n, v1 };
        })
        .filter(Boolean)
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 8),
    [pool]
  );

  const wallets = useMemo(() => {
    let buyers = 0, sellers = 0, pools = 0;
    for (const c of pool) {
      const x = c.txns?.[tf];
      const b = num(x?.buyers), s = num(x?.sellers);
      if (b == null || s == null) continue;
      buyers += b;
      sellers += s;
      pools++;
    }
    return pools ? { buyers, sellers, share: buyers + sellers > 0 ? buyers / (buyers + sellers) : null } : null;
  }, [pool, tf]);

  const crowd = useMemo(
    () =>
      pool
        .map((c) => {
          const x = c.txns?.h1;
          const b = num(x?.buyers), s = num(x?.sellers);
          return b == null || s == null || b + s < 25 ? null : { c, b, s, share: b / (b + s) };
        })
        .filter(Boolean)
        .sort((a, b) => b.b - a.b)
        .slice(0, 6),
    [pool]
  );

  if (!whales.length && !wallets) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Fish className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-black text-white">Whale Meter</h3>
          <span className="text-[11px] text-emerald-200/50">biggest average trade, last hour</span>
        </div>
        {whales.length === 0 && <div className="text-[11px] text-emerald-200/40 py-3">No pool has enough trading this hour yet.</div>}
        {whales.map(({ c, avg, n, v1 }, i) => (
          <button key={c.baseToken.address} type="button" onClick={() => onChart?.(c)} className="w-full flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-emerald-500/5 text-left">
            <span className="w-4 text-[10px] font-black text-emerald-200/40">{i + 1}</span>
            <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-5 h-5 rounded text-[8px]" />
            <span className="flex-1 min-w-0">
              <span className="block text-[12px] font-black text-white truncate">${c.baseToken.symbol}</span>
              <span className="block text-[10px] text-emerald-200/50 truncate">{fmtUsd(v1)} in {n} trades · 1h {fmtPct(num(c.priceChange?.h1))}</span>
            </span>
            <span className="text-[12px] font-black text-sky-300 shrink-0">{fmtUsd(avg)}</span>
          </button>
        ))}
        <div className="text-[11px] text-emerald-200/45">Average trade = the pool&apos;s real 1h volume ÷ its 1h trades.</div>
      </div>

      <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-black text-white">Wallets Buying vs Selling</h3>
          </div>
          <div className="flex gap-1">
            {TFS.map((t) => (
              <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-2 py-0.5 rounded-md text-[11px] font-black ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {wallets?.share != null ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-emerald-400">{fmtN(wallets.buyers)} buying wallets</span>
              <span className="text-red-400">{fmtN(wallets.sellers)} selling wallets</span>
            </div>
            <div className="h-2.5 rounded-full bg-red-500/70 overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: `${wallets.share * 100}%` }} />
            </div>
            <div className="text-[11px] text-emerald-200/55">{Math.round(wallets.share * 100)}% of active wallets are buyers (pools that report wallets).</div>
          </div>
        ) : (
          <div className="text-[11px] text-emerald-200/40">Waiting for pools that report wallet counts…</div>
        )}
        {crowd.length > 0 && (
          <div className="pt-1 border-t border-emerald-950 space-y-1">
            <div className="text-[11px] font-black text-emerald-200/60">Most buying wallets this hour</div>
            {crowd.map(({ c, b, s, share }) => (
              <button key={c.baseToken.address} type="button" onClick={() => onChart?.(c)} className="w-full flex items-center gap-2 text-left hover:bg-emerald-500/5 rounded px-1 py-0.5">
                <span className="w-20 text-[11px] font-black text-white truncate">${c.baseToken.symbol}</span>
                <span className="flex-1 h-1.5 rounded-full bg-red-500/60 overflow-hidden">
                  <span className="block h-full bg-emerald-500" style={{ width: `${share * 100}%` }} />
                </span>
                <span className="text-[10px] font-mono text-emerald-200/60 shrink-0">
                  {b}/{s}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
