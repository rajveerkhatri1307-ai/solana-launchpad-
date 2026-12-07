"use client";

import React from "react";
import { Star, BarChart2, BadgeCheck } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { gradeCoin } from "./coinGrader";
import { formatExactPrice } from "./chartHelpers";

function MiniSparkline({ points, up }) {
  if (!Array.isArray(points) || points.length < 2) {
    return <span className="text-[10px] text-emerald-200/30 font-mono">—</span>;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 88;
  const h = 24;
  const coords = points
    .map((v, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <polyline
        fill="none"
        stroke={up ? "#34d399" : "#f87171"}
        strokeWidth="1.6"
        points={coords}
      />
    </svg>
  );
}

export default function CoinTable({
  list = [],
  formatMoney,
  onChart,
  watchlist = [],
  onToggleWatch,
}) {
  const watchSet = new Set(watchlist);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-x-auto shadow-xl">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-emerald-900/60 text-[10px] uppercase tracking-wider text-emerald-200/55 bg-[#050d0a]">
            <th className="py-2.5 pl-3 pr-1 w-8"></th>
            <th className="py-2.5 px-2">Coin</th>
            <th className="py-2.5 px-2 hidden md:table-cell">7D Trend</th>
            <th className="py-2.5 px-2 text-right">Market Cap</th>
            <th className="py-2.5 px-2 text-right hidden sm:table-cell">1H</th>
            <th className="py-2.5 px-2 text-right">24H</th>
            <th className="py-2.5 px-2 text-right hidden lg:table-cell">Volume (24H)</th>
            <th className="py-2.5 px-2 text-right hidden xl:table-cell">Liquidity</th>
            <th className="py-2.5 pl-2 pr-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-emerald-950/70">
          {list.map((c, idx) => {
            const addr = c.baseToken?.address || String(idx);
            const sym = c.baseToken?.symbol || "SPL";
            const name = c.baseToken?.name || sym;
            const price = Number(c.priceUsd || 0);
            const h1 = Number(c.priceChange?.h1 || 0);
            const h24 = Number(c.priceChange?.h24 || 0);
            const hasLiveStats = price > 0;
            const up24 = h24 >= 0;
            const isWatched = watchSet.has(addr);
            const rating = gradeCoin(c);

            return (
              <tr
                key={`${addr}_${idx}`}
                onClick={() => onChart && onChart(c)}
                className="hover:bg-emerald-950/35 cursor-pointer transition group"
              >
                <td
                  className="py-2.5 pl-3 pr-1"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onToggleWatch) onToggleWatch(addr);
                  }}
                >
                  <Star
                    className={`w-3.5 h-3.5 transition ${
                      isWatched ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/30 hover:text-yellow-300"
                    }`}
                  />
                </td>

                <td className="py-2.5 px-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TokenLogo src={c.info?.imageUrl} symbol={sym} sizeClass="w-8 h-8 rounded-lg text-xs" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-white group-hover:text-emerald-300 truncate max-w-[130px] sm:max-w-[180px]">
                          {name}
                        </span>
                        {c.isRoyalVerified && <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        <span className={`text-[9px] font-black px-1 rounded border shrink-0 ${rating.cls}`}>
                          {rating.grade}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-200/65">
                        <span>${sym}</span>
                        <span>•</span>
                        <span className={hasLiveStats ? "text-emerald-300 font-bold" : "text-emerald-200/45"}>
                          {hasLiveStats ? formatExactPrice(price) : "Click to Price"}
                        </span>
                      </div>
                    </div>
                  </div>
                </td>

                <td className="py-2.5 px-2 hidden md:table-cell">
                  <MiniSparkline points={c.sparkline} up={up24} />
                </td>

                <td className="py-2.5 px-2 text-right font-black text-white font-mono">
                  {hasLiveStats ? formatMoney(c.marketCap || c.fdv) : "—"}
                </td>

                <td className={`py-2.5 px-2 text-right font-bold font-mono hidden sm:table-cell ${h1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {hasLiveStats ? `${h1 >= 0 ? "+" : ""}${h1.toFixed(1)}%` : "—"}
                </td>

                <td className={`py-2.5 px-2 text-right font-black font-mono ${up24 ? "text-emerald-400" : "text-red-400"}`}>
                  {hasLiveStats ? `${up24 ? "+" : ""}${h24.toFixed(1)}%` : "—"}
                </td>

                <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden lg:table-cell">
                  {hasLiveStats ? formatMoney(c.volume?.h24) : "—"}
                </td>

                <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden xl:table-cell">
                  {hasLiveStats ? formatMoney(c.liquidity?.usd) : "—"}
                </td>

                <td className="py-2.5 pl-2 pr-3 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onChart) onChart(c);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/40 text-emerald-300 hover:text-black font-black text-[10px] transition"
                  >
                    <BarChart2 className="w-3 h-3" />
                    <span>Chart</span>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
