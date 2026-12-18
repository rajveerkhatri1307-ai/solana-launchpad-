"use client";

import React, { useMemo } from "react";
import { PieChart } from "lucide-react";

// Where the money trades: share of the listed Solana coins' real 24h volume by venue (DEX or
// launchpad), plus the dollar totals. Shares and money only, never coin counts.
const NAMES = {
  pumpfun: "pump.fun curve",
  pumpswap: "PumpSwap",
  raydium: "Raydium",
  meteora: "Meteora",
  meteoradbc: "Meteora curve",
  orca: "Orca",
  launchlab: "LaunchLab",
  "raydium-launchlab": "LaunchLab",
  moonshot: "Moonshot",
};
const COLORS = ["#10b981", "#f59e0b", "#38bdf8", "#a78bfa", "#f472b6", "#fb923c", "#22d3ee", "#94a3b8"];
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);

export default function HubDexShare({ coins = [] }) {
  const data = useMemo(() => {
    const seen = new Set();
    const by = new Map();
    let total = 0;
    for (const c of coins) {
      const a = c.baseToken?.address;
      const v = Number(c.volume?.h24);
      const dex = String(c.dexId || "").toLowerCase();
      // Solana DEX coins only (exchange-listed big coins have no single venue)
      if (!a || seen.has(a) || !dex || !(v > 0) || (c.chainId && c.chainId !== "solana")) continue;
      seen.add(a);
      by.set(dex, (by.get(dex) || 0) + v);
      total += v;
    }
    const list = [...by.entries()].sort((a, b) => b[1] - a[1]);
    const top = list.slice(0, 7);
    const rest = list.slice(7).reduce((s, [, v]) => s + v, 0);
    if (rest > 0) top.push(["other", rest]);
    return {
      total,
      rows: top.map(([id, v], i) => ({ id, name: NAMES[id] || (id === "other" ? "Other venues" : id), v, share: total ? (v / total) * 100 : 0, color: COLORS[i % COLORS.length] })),
    };
  }, [coins]);

  if (!data.total) return null;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-sm text-emerald-400">
          <PieChart className="w-4 h-4 text-sky-300" /> Where Solana Money Trades
        </span>
        <span className="text-[11px] font-bold text-emerald-200/55">24h volume of listed coins · {usd(data.total)}</span>
      </div>
      <div className="flex h-3 w-full rounded-full overflow-hidden bg-[#040a07]">
        {data.rows.map((r) => (
          <div key={r.id} title={`${r.name} ${r.share.toFixed(1)}%`} style={{ width: `${r.share}%`, background: r.color }} />
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {data.rows.map((r) => (
          <div key={r.id} className="bg-[#040a07] border border-emerald-900/70 rounded-lg px-2 py-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-white truncate">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: r.color }} /> {r.name}
            </div>
            <div className="flex items-baseline justify-between text-[11px] font-mono">
              <b className="text-emerald-300">{r.share.toFixed(1)}%</b>
              <span className="text-emerald-200/55">{usd(r.v)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
