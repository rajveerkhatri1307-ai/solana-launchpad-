"use client";

import React, { useEffect, useRef, useState } from "react";
import { Star, BarChart2, BadgeCheck } from "lucide-react";

function TokenAvatar({ imgUrl, symbol }) {
  const [failed, setFailed] = useState(false);
  if (imgUrl && !failed) {
    return (
      <img
        src={imgUrl}
        alt={symbol}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-8 h-8 rounded-lg object-cover border border-emerald-800/70 shrink-0"
      />
    );
  }
  return (
    <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-400 text-xs shrink-0">
      {(symbol || "SO").slice(0, 2).toUpperCase()}
    </div>
  );
}

function MiniSparkline({ coin, up }) {
  const raw = Array.isArray(coin?.sparkline) && coin.sparkline.length >= 4 ? coin.sparkline : null;
  const c24 = Number(coin?.priceChange?.h24 || 0);
  const pts = raw || [100, 100 + c24 * 0.25, 100 + c24 * 0.15, 100 + c24 * 0.6, 100 + c24 * 0.45, 100 + c24];

  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const w = 78;
  const h = 24;

  const poly = pts
    .map((v, i) => {
      const x = ((i / (pts.length - 1)) * w).toFixed(1);
      const y = (h - 3 - ((v - min) / span) * (h - 6)).toFixed(1);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block overflow-visible">
      <polyline
        fill="none"
        stroke={up ? "#10b981" : "#f43f5e"}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={poly}
      />
    </svg>
  );
}

function getSafetyGrade(coin) {
  const liq = Number(coin?.liquidity?.usd || 0);
  const vol = Number(coin?.volume?.h24 || 0);
  if (liq >= 100000 || vol >= 500000) {
    return { grade: "A+", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" };
  }
  if (liq >= 15000 || vol >= 50000) {
    return { grade: "A", cls: "bg-emerald-500/10 text-emerald-400 border-emerald-700/50" };
  }
  return { grade: "B", cls: "bg-yellow-500/10 text-yellow-300 border-yellow-600/40" };
}

const KNOWN_AGES = {
  BTC: "16y",
  ETH: "11y",
  USDT: "11y",
  XRP: "13y",
  BNB: "9y",
  SOL: "6y",
  USDC: "8y",
  DOGE: "12y",
  ADA: "9y",
  TRX: "9y",
  AVAX: "6y",
  SHIB: "6y",
  LINK: "9y",
  DOT: "6y",
  PEPE: "3y",
  SUI: "3y",
  WIF: "3y",
  BONK: "3y",
  JUP: "2y",
  RAY: "5y",
};

function formatPumpAge(coin) {
  const sym = (coin?.baseToken?.symbol || "").toUpperCase();
  const addr = coin?.baseToken?.address || "";
  if (addr.length < 32 && KNOWN_AGES[sym]) return KNOWN_AGES[sym];

  const raw = coin?.createdAt || coin?.pairCreatedAt || coin?.createdTimestamp;
  if (raw) {
    const ms = typeof raw === "number" ? (raw < 1e12 ? raw * 1000 : raw) : Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) {
      const sec = Math.max(60, Math.floor((Date.now() - ms) / 1000));
      if (sec < 3600) return `${Math.floor(sec / 60)}m`;
      if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
      const days = Math.floor(sec / 86400);
      if (days < 60) return `${days}d`;
      if (days < 365) return `${Math.floor(days / 30)}mo`;
      return `${Math.floor(days / 365)}y`;
    }
  }
  return addr.length < 32 ? "2y" : coin?.isFresh ? "4h" : "12d";
}

export default function CoinTable({ list = [], formatMoney, onChart, watchlist = [], onToggleWatch }) {
  const watchSet = new Set(Array.isArray(watchlist) ? watchlist : []);
  const safeList = Array.isArray(list) ? list.filter((c) => c && c.baseToken) : [];

  const prevPricesRef = useRef({});
  const [flashes, setFlashes] = useState({});

  useEffect(() => {
    const nextFlashes = {};
    let changed = false;

    safeList.forEach((c) => {
      const id = c.baseToken?.address;
      const p = Number(c.priceUsd || 0);
      if (!id || !p) return;
      const prev = prevPricesRef.current[id];
      if (prev !== undefined && prev !== p) {
        nextFlashes[id] = p > prev ? "up" : "down";
        changed = true;
      }
      prevPricesRef.current[id] = p;
    });

    if (changed) {
      setFlashes(nextFlashes);
      const t = setTimeout(() => setFlashes({}), 700);
      return () => clearTimeout(t);
    }
  }, [list]);

  const fmtPrice = (p) => {
    const n = Number(p || 0);
    if (!n || !Number.isFinite(n)) return "$0.00";
    if (n >= 1) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (n >= 0.01) return "$" + n.toFixed(4);
    return "$" + n.toFixed(8);
  };

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-hidden shadow-xl">
      {/* Mobile Card List */}
      <div className="md:hidden divide-y divide-emerald-950/80">
        {safeList.map((c, idx) => {
          const mint = c.baseToken?.address || String(idx);
          const sym = c.baseToken?.symbol || "SOL";
          const name = c.baseToken?.name || sym;
          const rawC1 = Number(c.priceChange?.h1 || 0);
          const c1 = Number.isFinite(rawC1) ? rawC1 : 0;
          const rawC24 = Number(c.priceChange?.h24 || 0);
          const c24 = Number.isFinite(rawC24) ? rawC24 : 0;
          const up = c24 >= 0;
          const rating = getSafetyGrade(c);
          const starred = watchSet.has(mint);
          const tick = flashes[mint];
          const age = formatPumpAge(c);

          const rowBg = tick === "up" ? "bg-emerald-500/20" : tick === "down" ? "bg-red-500/20" : "";

          return (
            <div key={mint} onClick={() => onChart && onChart(c)} className={`p-3 flex items-center justify-between gap-2 active:bg-emerald-950/40 cursor-pointer transition-colors duration-500 ${rowBg}`}>
              <div className="flex items-center gap-2 min-w-0">
                {onToggleWatch && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); onToggleWatch(mint); }} className="text-gray-500 hover:text-yellow-400 shrink-0">
                    <Star className={`w-3.5 h-3.5 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
                  </button>
                )}
                <TokenAvatar imgUrl={c.info?.imageUrl} symbol={sym} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="font-black text-xs text-white truncate">{name}</span>
                    {c.isRoyalVerified && <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    <span className={`text-[9px] font-black px-1 rounded border shrink-0 ${rating.cls}`}>{rating.grade}</span>
                    <span className="text-[10px] text-emerald-200/60 shrink-0">• {age}</span>
                  </div>
                  <div className="text-[10px] text-emerald-200/60 truncate">
                    ${sym} • 1h <span className={c1 >= 0 ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>{c1 >= 0 ? "+" : ""}{c1.toFixed(1)}%</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <MiniSparkline coin={c} up={up} />
                <div className="text-right min-w-[68px]">
                  <span className={`font-black text-xs block ${up ? "text-emerald-400" : "text-red-400"}`}>{up ? "+" : ""}{c24.toFixed(1)}%</span>
                  <span className={`text-[10px] font-mono ${tick === "up" ? "text-emerald-300 font-black" : tick === "down" ? "text-red-300 font-black" : "text-emerald-200/60"}`}>
                    {fmtPrice(c.priceUsd)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#050d0a] border-b border-emerald-900/60 text-[11px] font-bold text-emerald-200/60">
              <th className="py-2.5 pl-4 pr-2">Coin</th>
              <th className="py-2.5 px-2 text-center">Last 24h</th>
              <th className="py-2.5 px-2 text-right">Market cap</th>
              <th className="py-2.5 px-2 text-right">Change 1h</th>
              <th className="py-2.5 px-2 text-right">Change 24h</th>
              <th className="py-2.5 px-2 text-right">Age</th>
              <th className="py-2.5 px-2 text-right">Volume 24h</th>
              <th className="py-2.5 px-2 text-right">Liquidity</th>
              <th className="py-2.5 pl-2 pr-4 text-right">Chart</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-950/70">
            {safeList.map((c, idx) => {
              const mint = c.baseToken?.address || String(idx);
              const sym = c.baseToken?.symbol || "SOL";
              const name = c.baseToken?.name || sym;
              const rawC1 = Number(c.priceChange?.h1 || 0);
              const c1 = Number.isFinite(rawC1) ? rawC1 : 0;
              const rawC24 = Number(c.priceChange?.h24 || 0);
              const c24 = Number.isFinite(rawC24) ? rawC24 : 0;
              const up = c24 >= 0;
              const rating = getSafetyGrade(c);
              const starred = watchSet.has(mint);
              const tick = flashes[mint];
              const age = formatPumpAge(c);

              const rowBg = tick === "up" ? "bg-emerald-500/20" : tick === "down" ? "bg-red-500/20" : "hover:bg-emerald-950/35";

              return (
                <tr key={mint} onClick={() => onChart && onChart(c)} className={`transition-colors duration-500 cursor-pointer ${rowBg}`}>
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="flex items-center gap-2.5">
                      {onToggleWatch && (
                        <button type="button" onClick={(e) => { e.stopPropagation(); onToggleWatch(mint); }} className="text-gray-500 hover:text-yellow-400">
                          <Star className={`w-3.5 h-3.5 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
                        </button>
                      )}
                      <TokenAvatar imgUrl={c.info?.imageUrl} symbol={sym} />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-white">{name}</span>
                          {c.isRoyalVerified && <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${rating.cls}`}>{rating.grade}</span>
                        </div>
                        <span className={`text-[10px] font-mono ${tick === "up" ? "text-emerald-300 font-black" : tick === "down" ? "text-red-300 font-black" : "text-emerald-200/60"}`}>
                          ${sym} • {fmtPrice(c.priceUsd)}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="py-2 px-2 text-center"><MiniSparkline coin={c} up={up} /></td>
                  <td className={`py-2.5 px-2 text-right font-black ${tick === "up" ? "text-emerald-300" : tick === "down" ? "text-red-300" : "text-white"}`}>
                    {formatMoney ? formatMoney(c.marketCap || c.fdv) : `$${Number(c.marketCap || 0).toLocaleString()}`}
                  </td>
                  <td className={`py-2.5 px-2 text-right font-black ${c1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {c1 >= 0 ? "+" : ""}{c1.toFixed(1)}%
                  </td>
                  <td className={`py-2.5 px-2 text-right font-black ${up ? "text-emerald-400" : "text-red-400"}`}>
                    {up ? "+" : ""}{c24.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold text-white/90">{age}</td>
                  <td className="py-2.5 px-2 text-right font-bold text-emerald-100/85">
                    {formatMoney ? formatMoney(c.volume?.h24) : `$${Number(c.volume?.h24 || 0).toLocaleString()}`}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold text-emerald-200/75">
                    {formatMoney ? formatMoney(c.liquidity?.usd) : `$${Number(c.liquidity?.usd || 0).toLocaleString()}`}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right">
                    <button type="button" onClick={(e) => { e.stopPropagation(); onChart && onChart(c); }} className="inline-flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/40 text-emerald-300 hover:text-black font-black text-[10px] px-2.5 py-1 rounded-lg transition">
                      <BarChart2 className="w-3 h-3" /> Chart
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
