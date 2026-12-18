"use client";

import React, { useMemo, useState } from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { solanaDexCoins, num, fmtPct, fmtUsd } from "./hubPick";

// Leaders: the biggest real gainers and losers on the chosen timeframe among genuine
// Solana coins with at least $5K traded today (thin pools are left out).
const TFS = [
  { id: "m5", label: "5m" },
  { id: "h1", label: "1h" },
  { id: "h6", label: "6h" },
  { id: "h24", label: "24h" },
];

function Row({ c, v, onChart, i }) {
  return (
    <button type="button" onClick={() => onChart?.(c)} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-emerald-500/5 text-left">
      <span className="w-4 text-[10px] font-black text-emerald-200/40">{i + 1}</span>
      <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-5 h-5 rounded text-[8px]" />
      <span className="flex-1 min-w-0">
        <span className="block text-[12px] font-black text-white truncate">${c.baseToken.symbol}</span>
        <span className="block text-[10px] text-emerald-200/50 font-mono truncate">{formatExactPrice(c.priceUsd)} · {fmtUsd(num(c.volume?.h24))} vol</span>
      </span>
      <span className={`text-[12px] font-black shrink-0 ${v >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(v)}</span>
    </button>
  );
}

export default function HubLeaders({ coins = [], onChart }) {
  const [tf, setTf] = useState("h1");

  const { up, down } = useMemo(() => {
    const rows = solanaDexCoins(coins)
      .filter((c) => num(c.volume?.h24) >= 5000)
      .map((c) => ({ c, v: num(c.priceChange?.[tf]) }))
      .filter((x) => x.v != null && x.v !== 0);
    return {
      up: rows.filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 7),
      down: rows.filter((x) => x.v < 0).sort((a, b) => a.v - b.v).slice(0, 7),
    };
  }, [coins, tf]);

  if (up.length + down.length === 0) return null;

  return (
    <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-black text-white">Leaders &amp; Laggards</h3>
        <div className="flex gap-1">
          {TFS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-2 py-0.5 rounded-md text-[11px] font-black ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-1.5">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-black text-emerald-300">
            <TrendingUp className="w-3.5 h-3.5" /> Top gainers
          </div>
          {up.length ? up.map((x, i) => <Row key={x.c.baseToken.address} {...x} i={i} onChart={onChart} />) : <div className="px-2 py-3 text-[11px] text-emerald-200/40">No risers on this timeframe right now.</div>}
        </div>
        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-1.5">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-black text-red-300">
            <TrendingDown className="w-3.5 h-3.5" /> Top losers
          </div>
          {down.length ? down.map((x, i) => <Row key={x.c.baseToken.address} {...x} i={i} onChart={onChart} />) : <div className="px-2 py-3 text-[11px] text-emerald-200/40">No fallers on this timeframe right now.</div>}
        </div>
      </div>
    </div>
  );
}
