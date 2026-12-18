"use client";

import React, { useMemo, useState } from "react";
import { Grid3x3, ArrowDownUp } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { isGenuine } from "./coinQuality";

// Momentum matrix: the most-traded genuine coins with their real 5m / 1h / 6h / 24h moves
// side by side, coloured by strength. A missing figure stays "—" (never derived).
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const COLS = [
  { id: "m5", label: "5m" },
  { id: "h1", label: "1h" },
  { id: "h6", label: "6h" },
  { id: "h24", label: "24h" },
];
const fmt = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`);
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`);

// Cell colour: stronger with the size of the move (log scale, capped)
function cellStyle(v) {
  if (v == null) return undefined;
  const k = Math.min(1, Math.log10(1 + Math.abs(v)) / 3);
  const a = 0.12 + k * 0.6;
  return { background: v >= 0 ? `rgba(16,185,129,${a})` : `rgba(239,68,68,${a})` };
}

export default function HubMomentumMatrix({ coins = [], onChart }) {
  const [sortBy, setSortBy] = useState("vol");

  const rows = useMemo(() => {
    const seen = new Set();
    const uniq = coins.filter((c) => {
      const a = c.baseToken?.address;
      // Solana DEX coins: their pools report real 5m / 1h / 6h / 24h moves (exchange coins have no 5m/6h)
      if (!a || seen.has(a) || !c.dexId || (c.chainId && c.chainId !== "solana") || !(Number(c.priceUsd) > 0) || !(num(c.volume?.h24) > 0) || !isGenuine(c)) return false;
      // A wiped-out pool (-95% or worse) or a broken figure (over +10,000%) is no momentum read
      if (COLS.some((col) => {
        const v = num(c.priceChange?.[col.id]);
        return v != null && (v <= -95 || v > 10000);
      })) return false;
      seen.add(a);
      return true;
    });
    const top = uniq.sort((a, b) => num(b.volume.h24) - num(a.volume.h24)).slice(0, 14);
    if (sortBy === "vol") return top;
    return [...top].sort((a, b) => (num(b.priceChange?.[sortBy]) ?? -1e9) - (num(a.priceChange?.[sortBy]) ?? -1e9));
  }, [coins, sortBy]);

  // Which way the most-traded coins lean on each timeframe (share of those with that figure)
  const lean = useMemo(
    () =>
      COLS.map((col) => {
        const vals = rows.map((c) => num(c.priceChange?.[col.id])).filter((v) => v != null);
        return { ...col, up: vals.length ? Math.round((vals.filter((v) => v > 0).length / vals.length) * 100) : null };
      }),
    [rows]
  );

  if (rows.length === 0) return null;

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-sm text-emerald-400">
          <Grid3x3 className="w-4 h-4 text-violet-300" /> Momentum Matrix
          <span className="text-[10px] font-bold text-emerald-200/45">most-traded Solana coins · real moves</span>
        </span>
        <div className="flex items-center gap-1 text-[11px] font-black">
          <ArrowDownUp className="w-3 h-3 text-emerald-200/50" />
          {[{ id: "vol", label: "Volume" }, ...COLS].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSortBy(c.id)}
              className={`px-2 py-0.5 rounded-md ${sortBy === c.id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[11px] sm:text-xs border-separate" style={{ borderSpacing: "0 3px" }}>
          <thead>
            <tr className="text-emerald-200/50 font-black">
              <th className="text-left px-2">Coin</th>
              <th className="text-right px-2 hidden sm:table-cell">Vol 24h</th>
              {COLS.map((c) => (
                <th key={c.id} className="text-center px-1 w-[15%]">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.baseToken.address} onClick={() => onChart?.(c)} className="cursor-pointer group">
                <td className="px-2 py-1 bg-[#040a07] rounded-l-lg group-hover:bg-emerald-950/60">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-5 h-5 rounded text-[8px]" />
                    <b className="text-white truncate max-w-[90px]">${c.baseToken.symbol}</b>
                  </span>
                </td>
                <td className="px-2 py-1 bg-[#040a07] text-right font-mono text-emerald-200/70 hidden sm:table-cell group-hover:bg-emerald-950/60">{usd(num(c.volume.h24))}</td>
                {COLS.map((col, i) => {
                  const v = num(c.priceChange?.[col.id]);
                  return (
                    <td
                      key={col.id}
                      className={`px-1 py-1 text-center font-mono font-black ${i === COLS.length - 1 ? "rounded-r-lg" : ""} ${v == null ? "text-emerald-200/30 bg-[#040a07]" : "text-white"}`}
                      style={cellStyle(v)}
                    >
                      {fmt(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-[10px] text-emerald-200/55 font-bold">
              <td className="px-2 pt-1">Share rising</td>
              <td className="hidden sm:table-cell" />
              {lean.map((l) => (
                <td key={l.id} className="text-center pt-1">
                  {l.up == null ? "—" : `${l.up}%`}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
