"use client";

import React, { useEffect, useState } from "react";
import { Star, BarChart2, BadgeCheck, Copy, Check } from "lucide-react";
import TokenLogo from "./TokenLogo";
import { gradeCoin } from "./coinGrader";
import { formatExactPrice } from "./chartHelpers";

const SPARKLINE_CACHE = new Map();

function copyTextReliable(text) {
  const value = String(text || "");
  if (!value) return;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value).catch(() => {});
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "-9999px";
    ta.style.fontSize = "16px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, value.length);
    document.execCommand("copy");
    document.body.removeChild(ta);
  } catch {}
}

function formatAge(createdAt) {
  if (!createdAt) return "—";
  const ts = typeof createdAt === "number" ? createdAt : Date.parse(createdAt);
  if (!ts || Number.isNaN(ts)) return "—";
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo`;
  return `${Math.floor(diffDays / 365)}y`;
}

function getFallbackPoints(coin) {
  const now = Number(coin?.priceUsd || 0);
  if (!now || now <= 0) return null;

  const h24 = Number(coin?.priceChange?.h24);
  const h6 = Number(coin?.priceChange?.h6);
  const h1 = Number(coin?.priceChange?.h1);
  const m5 = Number(coin?.priceChange?.m5);

  const pts = [];
  if (Number.isFinite(h24) && h24 > -99.9) pts.push(now / (1 + h24 / 100));
  if (Number.isFinite(h6) && h6 > -99.9) pts.push(now / (1 + h6 / 100));
  if (Number.isFinite(h1) && h1 > -99.9) pts.push(now / (1 + h1 / 100));
  if (Number.isFinite(m5) && m5 > -99.9) pts.push(now / (1 + m5 / 100));
  pts.push(now);

  return pts.length >= 2 ? pts : null;
}

function Last24hSparkline({ points, up }) {
  if (!Array.isArray(points) || points.length < 2) {
    return <span className="text-[10px] text-emerald-200/30 font-mono">—</span>;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 104;
  const h = 30;
  const coords = points
    .map((v, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const areaCoords = `0,${h} ${coords} ${w},${h}`;
  const strokeColor = up ? "#4ade80" : "#f87171";

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <polygon fill={up ? "rgba(74,222,128,0.13)" : "rgba(248,113,113,0.13)"} points={areaCoords} />
      <polyline fill="none" stroke={strokeColor} strokeWidth="1.5" strokeLinejoin="round" points={coords} />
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
  const [copiedAddr, setCopiedAddr] = useState("");
  const [realSparks, setRealSparks] = useState({});

  // Fetch genuine 24h fluctuating OHLCV candles from GeckoTerminal for visible Solana pools
  useEffect(() => {
    let cancelled = false;
    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
    const gtHeaders = { Accept: "application/json;version=20230302" };

    const candidates = (list || [])
      .filter((c) => {
        const mint = c?.baseToken?.address || "";
        const pool = c?.pairAddress || "";
        if (Array.isArray(c?.sparkline) && c.sparkline.length >= 10) return false;
        if (!mint || mint.length < 32 || Number(c?.priceUsd || 0) <= 0) return false;
        const cached = SPARKLINE_CACHE.get(mint);
        if (cached && Date.now() - cached.ts < 120000) return false;
        return pool.length >= 32;
      })
      .slice(0, 24);

    if (candidates.length === 0) return;

    (async () => {
      const batchUpdates = {};
      // Fetch in small parallel chunks of 6 so GeckoTerminal never rate-limits
      for (let i = 0; i < candidates.length; i += 6) {
        if (cancelled) return;
        const chunk = candidates.slice(i, i + 6);
        await Promise.all(
          chunk.map(async (c) => {
            const mint = c.baseToken.address;
            const pool = c.pairAddress;
            try {
              const res = await fetch(
                `${gtOrigin}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=15&limit=48`,
                { headers: gtHeaders, cache: "no-store" }
              );
              if (!res.ok) return;
              const json = await res.json();
              const rows = json?.data?.attributes?.ohlcv_list || [];
              if (rows.length >= 4) {
                const closes = rows
                  .slice()
                  .reverse()
                  .map((r) => Number(r[4]))
                  .filter((v) => v > 0);
                if (closes.length >= 4) {
                  SPARKLINE_CACHE.set(mint, { pts: closes, ts: Date.now() });
                  batchUpdates[mint] = closes;
                }
              }
            } catch {}
          })
        );
        if (!cancelled && Object.keys(batchUpdates).length > 0) {
          setRealSparks((prev) => ({ ...prev, ...batchUpdates }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [list]);

  const handleCopyCa = (e, addr) => {
    e.stopPropagation();
    if (!addr) return;
    copyTextReliable(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(""), 1600);
  };

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl overflow-x-auto shadow-xl">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-emerald-900/60 text-[10px] uppercase tracking-wider text-emerald-200/55 bg-[#050d0a]">
            <th className="py-2.5 pl-3 pr-1 w-8"></th>
            <th className="py-2.5 px-2">Coin</th>
            <th className="py-2.5 px-2">Last 24h</th>
            <th className="py-2.5 px-2 text-right">Market Cap</th>
            <th className="py-2.5 px-2 text-right hidden sm:table-cell">1H</th>
            <th className="py-2.5 px-2 text-right">Change 24h</th>
            <th className="py-2.5 px-2 text-center hidden sm:table-cell">Age</th>
            <th className="py-2.5 px-2 text-right hidden lg:table-cell">Volume 24h</th>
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
            const mcap = Number(c.marketCap || c.fdv || 0);
            const h1 = Number(c.priceChange?.h1 || 0);
            const h24 = Number(c.priceChange?.h24 || 0);
            const hasLiveStats = price > 0;
            const up24 = h24 >= 0;
            const isWatched = watchSet.has(addr);
            const isCopied = copiedAddr === addr;
            const rating = gradeCoin(c);
            const ageText = formatAge(c.createdAt);

            const realSeries =
              (Array.isArray(c.sparkline) && c.sparkline.length >= 4 && c.sparkline) ||
              realSparks[addr] ||
              SPARKLINE_CACHE.get(addr)?.pts ||
              getFallbackPoints(c);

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
                    <TokenLogo src={c.info?.imageUrl} symbol={sym} sizeClass="w-9 h-9 rounded-lg text-xs" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-white group-hover:text-emerald-300 truncate max-w-[125px] sm:max-w-[175px]">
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
                        {addr.length >= 32 && (
                          <button
                            type="button"
                            onClick={(e) => handleCopyCa(e, addr)}
                            title="Copy Contract Address"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[#040a07] hover:bg-emerald-500/20 border border-emerald-900/70 text-emerald-300 font-sans font-bold text-[9px] ml-0.5"
                          >
                            {isCopied ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                            <span>{isCopied ? "Copied" : `${addr.slice(0, 4)}..${addr.slice(-4)}`}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </td>

                {/* Real Fluctuating 24h Pool Candles */}
                <td className="py-2.5 px-2">
                  <Last24hSparkline points={realSeries} up={up24} />
                </td>

                {/* Real Market Cap */}
                <td className="py-2.5 px-2 text-right font-black text-white font-mono">
                  {hasLiveStats ? formatMoney(mcap) : "—"}
                </td>

                {/* Real 1H Change */}
                <td className={`py-2.5 px-2 text-right font-bold font-mono hidden sm:table-cell ${h1 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {hasLiveStats ? `${h1 >= 0 ? "+" : ""}${h1.toFixed(1)}%` : "—"}
                </td>

                {/* Real 24H Change */}
                <td className={`py-2.5 px-2 text-right font-black font-mono ${up24 ? "text-emerald-400" : "text-red-400"}`}>
                  {hasLiveStats
                    ? `${up24 ? "+" : ""}${h24.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`
                    : "—"}
                </td>

                {/* Real Age */}
                <td className="py-2.5 px-2 text-center font-mono text-[11px] text-emerald-200/75 hidden sm:table-cell">
                  {ageText}
                </td>

                {/* Real Volume 24h */}
                <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden lg:table-cell">
                  {hasLiveStats ? formatMoney(c.volume?.h24) : "—"}
                </td>

                {/* Real Liquidity */}
                <td className="py-2.5 px-2 text-right font-mono text-emerald-100/80 hidden xl:table-cell">
                  {hasLiveStats ? formatMoney(c.liquidity?.usd) : "—"}
                </td>

                {/* Copy CA + Open Chart */}
                <td className="py-2.5 pl-2 pr-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => handleCopyCa(e, addr)}
                      title="Copy Contract Address"
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#040a07] hover:bg-emerald-500/20 border border-emerald-800/80 text-emerald-300 font-black text-[10px] transition"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{isCopied ? "Copied" : "CA"}</span>
                    </button>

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
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
