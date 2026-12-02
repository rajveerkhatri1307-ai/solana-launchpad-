"use client";

import React from "react";
import { Star, LineChart } from "lucide-react";

function JaggedSparkline({ coin, isUp }) {
  const sym = coin.baseToken?.symbol || "SOL";
  const seed = sym.split("").reduce((acc, ch, idx) => acc + ch.charCodeAt(0) * (idx + 3), 17);
  const now = Number(coin.priceUsd || 1);
  const c24 = Number(coin.priceChange?.h24 || 0);
  const p24 = now / (1 + c24 / 100 || 1);
  const diff = now - p24;
  const amp = Math.abs(diff) * 0.28 || now * 0.04;

  const steps = 22;
  const pts = Array.from({ length: steps }, (_, i) => {
    if (i === 0) return p24;
    if (i === steps - 1) return now;
    const t = i / (steps - 1);
    const trend = p24 + diff * Math.pow(t, 0.85);
    const jag = Math.sin(seed * 0.7 + i * 2.3) * amp + Math.cos(seed + i * 4.1) * amp * 0.55;
    return Math.max(0.00000001, trend + jag);
  });

  const max = Math.max(...pts);
  const min = Math.min(...pts);
  const span = max - min || now * 0.02 || 1;
  const coords = pts
    .map((v, i) => `${Math.round((i / (steps - 1)) * 96 + 2)},${Math.round(28 - ((v - min) / span) * 24)}`)
    .join(" ");

  return (
    <svg viewBox="0 0 100 32" className="w-24 h-8 overflow-visible">
      <polyline
        fill="none"
        stroke={isUp ? "#10b981" : "#f87171"}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export default function CoinTable({ list, formatMoney, onChart, watchlist = new Array(), onToggleWatch, tf = "h24" }) {
  const watchSet = new Set(watchlist);

  const fmtPrice = (p) => {
    const num = Number(p || 0);
    if (!num) return "$0.00";
    return num >= 1 ? "$" + num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "$" + num.toFixed(6);
  };

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl divide-y divide-emerald-950/80 overflow-hidden w-full">
      {/* Desktop Pump.fun Column Header */}
      <div className="hidden md:grid md:grid-cols-12 items-center px-3 py-2.5 bg-[#050d0a] text-[11px] font-bold text-emerald-200/50">
        <div className="col-span-4">Coin</div>
        <div className="col-span-2">Last 24h</div>
        <div className="col-span-1 text-right">Market cap</div>
        <div className="col-span-2 text-right">Change 24h</div>
        <div className="col-span-1 text-right">Volume 24h</div>
        <div className="col-span-1 text-right">Liquidity</div>
        <div className="col-span-1 text-right">Chart</div>
      </div>

      {list.map((coin) => {
        const addr = coin.baseToken.address;
        const sym = coin.baseToken?.symbol || "COIN";
        const chg = Number(coin.priceChange?.[tf] ?? coin.priceChange?.h24 ?? 0);
        const isUp = chg >= 0;
        const starred = watchSet.has(addr);

        return (
          <div
            key={addr}
            onClick={() => onChart && onChart(coin)}
            style={{ contentVisibility: "auto", containIntrinsicSize: "60px" }}
            className="hover:bg-emerald-950/40 active:bg-emerald-950/60 cursor-pointer transition"
          >
            {/* Mobile Compact Row (Zero Collision on 360px Phones) */}
            <div className="flex md:hidden items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {onToggleWatch && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatch(addr);
                    }}
                    className="p-0.5 text-gray-500 hover:text-yellow-400 shrink-0"
                  >
                    <Star className={`w-3.5 h-3.5 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
                  </button>
                )}
                {coin.info?.imageUrl ? (
                  <img src={coin.info.imageUrl} alt={sym} loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = "none"; }} className="w-9 h-9 rounded-lg object-cover border border-emerald-500/30 shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center font-black text-emerald-400 text-xs shrink-0">
                    {sym.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-black text-xs text-white truncate">{coin.baseToken.name}</p>
                  <p className="text-[10px] text-emerald-300/80 font-mono truncate">
                    ${sym} • {fmtPrice(coin.priceUsd)}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="font-black text-xs text-white">{formatMoney(coin.marketCap || coin.fdv)}</p>
                <p className={`font-black text-[11px] ${isUp ? "text-emerald-400" : "text-red-400"}`}>
                  {isUp ? "+" : ""}
                  {chg.toLocaleString("en-US", { maximumFractionDigits: 1 })}%
                </p>
              </div>
            </div>

            {/* Desktop Pump.fun 7-Column Row */}
            <div className="hidden md:grid md:grid-cols-12 items-center px-3 py-2.5 text-xs">
              <div className="col-span-4 flex items-center gap-2.5 min-w-0 pr-2">
                {onToggleWatch && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatch(addr);
                    }}
                    className="p-0.5 text-gray-500 hover:text-yellow-400 shrink-0"
                  >
                    <Star className={`w-3.5 h-3.5 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
                  </button>
                )}
                {coin.info?.imageUrl ? (
                  <img src={coin.info.imageUrl} alt={sym} loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = "none"; }} className="w-10 h-10 rounded-lg object-cover border border-emerald-500/30 shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center font-black text-emerald-400 text-xs shrink-0">
                    {sym.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-black text-white truncate">{coin.baseToken.name}</p>
                  <p className="text-[11px] text-emerald-200/60 font-mono truncate">
                    ${sym} • <span className="text-emerald-300/90">{fmtPrice(coin.priceUsd)}</span>
                  </p>
                </div>
              </div>

              <div className="col-span-2">
                <JaggedSparkline coin={coin} isUp={isUp} />
              </div>

              <div className="col-span-1 text-right font-black text-white">
                {formatMoney(coin.marketCap || coin.fdv)}
              </div>

              <div className={`col-span-2 text-right font-black ${isUp ? "text-emerald-400" : "text-red-400"}`}>
                {isUp ? "+" : ""}
                {chg.toLocaleString("en-US", { maximumFractionDigits: 1 })}%
              </div>

              <div className="col-span-1 text-right font-bold text-emerald-100/90">
                {formatMoney(coin.volume?.h24)}
              </div>

              <div className="col-span-1 text-right font-bold text-emerald-100/70">
                {formatMoney(coin.liquidity?.usd)}
              </div>

              <div className="col-span-1 text-right">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChart && onChart(coin);
                  }}
                  className="inline-flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 font-black text-[10px] px-2.5 py-1.5 rounded-lg transition"
                >
                  <LineChart className="w-3 h-3" /> Chart
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
