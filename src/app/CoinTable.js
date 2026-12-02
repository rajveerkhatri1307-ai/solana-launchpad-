"use client";

import React from "react";
import { Star, LineChart } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";
import { gradeCoin } from "./coinGrader";

function JaggedSparkline({ coin, isUp }) {
  const now = Number(coin.priceUsd || 1);
  let pts = Array.isArray(coin.sparkline) && coin.sparkline.length >= 6 ? [...coin.sparkline, now] : null;

  if (!pts) {
    const sym = coin.baseToken?.symbol || "SOL";
    const seed = sym.split("").reduce((a, c, i) => a + c.charCodeAt(0) * (i + 3), 13);
    const c24 = Number(coin.priceChange?.h24 || 0);
    const c6 = Number(coin.priceChange?.h6 || c24 * 0.55);
    const c1 = Number(coin.priceChange?.h1 || c24 * 0.2);
    const c5m = Number(coin.priceChange?.m5 || 0);
    const anchors = [
      now / (1 + c24 / 100 || 1),
      now / (1 + c6 / 100 || 1),
      now / (1 + c1 / 100 || 1),
      now / (1 + c5m / 100 || 1),
      now,
    ];
    const spanRef = Math.abs(Math.max(...anchors) - Math.min(...anchors)) || now * 0.04;
    pts = Array.from({ length: 24 }, (_, i) => {
      if (i === 0) return anchors.at(0);
      if (i === 23) return now;
      const t = i / 23;
      const seg = Math.min(3, Math.floor(t * 4));
      const local = t * 4 - seg;
      const base = anchors.at(seg) + (anchors.at(seg + 1) - anchors.at(seg)) * local;
      const tick = (Math.sin(seed + i * 2.9) * 0.6 + Math.cos(seed * 0.7 + i * 5.3) * 0.4) * spanRef * 0.14;
      return Math.max(0.000000001, base + tick);
    });
  }

  const max = Math.max(...pts);
  const min = Math.min(...pts);
  const span = max - min || now * 0.01 || 1;
  const coords = pts
    .map((v, i) => `${((i / (pts.length - 1)) * 96 + 2).toFixed(1)},${(28 - ((v - min) / span) * 24).toFixed(1)}`)
    .join(" ");

  return (
    <svg viewBox="0 0 100 32" className="w-24 h-8 overflow-visible">
      <polyline fill="none" stroke={isUp ? "#10b981" : "#f87171"} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" points={coords} />
    </svg>
  );
}

export default function CoinTable({ list, formatMoney, onChart, watchlist = new Array(), onToggleWatch, tf = "h24" }) {
  const watchSet = new Set(watchlist);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl divide-y divide-emerald-950/80 overflow-hidden w-full">
      <div className="hidden md:grid md:grid-cols-12 items-center px-3 py-2.5 bg-[#050d0a] text-[11px] font-bold text-emerald-200/50">
        <div className="col-span-4">Coin & Grade</div>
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
        const rating = gradeCoin(coin);

        return (
          <div
            key={addr}
            onClick={() => onChart && onChart(coin)}
            style={{ contentVisibility: "auto", containIntrinsicSize: "60px" }}
            className="hover:bg-emerald-950/40 active:bg-emerald-950/60 cursor-pointer transition"
          >
            {/* Zero-Collision Mobile Layout */}
            <div className="flex md:hidden items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {onToggleWatch && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); onToggleWatch(addr); }} className="p-0.5 text-gray-500 hover:text-yellow-400 shrink-0">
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
                  <div className="flex items-center gap-1.5">
                    <p className="font-black text-xs text-white truncate">{coin.baseToken.name}</p>
                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border shrink-0 ${rating.cls}`}>{rating.grade}</span>
                  </div>
                  <p className="text-[10px] text-emerald-300/80 font-mono truncate">${sym} • {formatExactPrice(coin.priceUsd)}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="font-black text-xs text-white">{formatMoney(coin.marketCap || coin.fdv)}</p>
                <p className={`font-black text-[11px] ${isUp ? "text-emerald-400" : "text-red-400"}`}>{isUp ? "+" : ""}{chg.toLocaleString("en-US", { maximumFractionDigits: 1 })}%</p>
              </div>
            </div>

            {/* Desktop 7-Column Pump.fun Layout */}
            <div className="hidden md:grid md:grid-cols-12 items-center px-3 py-2.5 text-xs">
              <div className="col-span-4 flex items-center gap-2.5 min-w-0 pr-2">
                {onToggleWatch && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); onToggleWatch(addr); }} className="p-0.5 text-gray-500 hover:text-yellow-400 shrink-0">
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
                  <div className="flex items-center gap-1.5">
                    <p className="font-black text-white truncate">{coin.baseToken.name}</p>
                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border shrink-0 ${rating.cls}`}>{rating.grade}</span>
                  </div>
                  <p className="text-[11px] text-emerald-200/60 font-mono truncate">${sym} • <span className="text-emerald-300/90">{formatExactPrice(coin.priceUsd)}</span></p>
                </div>
              </div>
              <div className="col-span-2"><JaggedSparkline coin={coin} isUp={isUp} /></div>
              <div className="col-span-1 text-right font-black text-white">{formatMoney(coin.marketCap || coin.fdv)}</div>
              <div className={`col-span-2 text-right font-black ${isUp ? "text-emerald-400" : "text-red-400"}`}>{isUp ? "+" : ""}{chg.toLocaleString("en-US", { maximumFractionDigits: 1 })}%</div>
              <div className="col-span-1 text-right font-bold text-emerald-100/90">{formatMoney(coin.volume?.h24)}</div>
              <div className="col-span-1 text-right font-bold text-emerald-100/70">{formatMoney(coin.liquidity?.usd)}</div>
              <div className="col-span-1 text-right">
                <button type="button" onClick={(e) => { e.stopPropagation(); onChart && onChart(coin); }} className="inline-flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 font-black text-[10px] px-2.5 py-1.5 rounded-lg transition">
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
