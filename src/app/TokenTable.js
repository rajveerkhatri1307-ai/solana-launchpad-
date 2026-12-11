"use client";

import React, { useState } from "react";
import { Star, Copy, Check, TrendingUp } from "lucide-react";
import TokenLogo from "./TokenLogo";
import PumpSparkline from "./PumpSparkline";
import { formatExactPrice } from "./chartHelpers";

function formatCompactMoney(val) {
  const n = Number(val || 0);
  if (!n) return "$0";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(0);
}

function formatAge(pairCreatedAt) {
  const ts = Number(pairCreatedAt || 0);
  if (!ts) return "—";
  const ms = ts > 1e12 ? ts : ts * 1000;
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 2592000) return `${Math.floor(diffSec / 86400)}d`;
  return `${Math.floor(diffSec / 2592000)}mo`;
}

export default function TokenTable({
  coins = new Array(),
  watchlist = new Array(),
  onToggleWatch,
  onSelectCoin,
}) {
  const [copiedAddr, setCopiedAddr] = useState("");

  const handleCopy = (e, addr) => {
    e.stopPropagation();
    if (!addr) return;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(""), 1600);
  };

  if (!Array.isArray(coins) || coins.length === 0) {
    return (
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-8 text-center text-sm text-emerald-200/60">
        No tokens found matching your filter.
      </div>
    );
  }

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl overflow-hidden shadow-xl">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-emerald-900/60 text-[10px] font-black uppercase tracking-wider text-emerald-300/60 bg-[#040a07]">
              <th className="py-3 pl-3 pr-2 w-8"></th>
              <th className="py-3 px-3">Coin</th>
              <th className="py-3 px-3">Last 24H</th>
              <th className="py-3 px-3 text-right">Market Cap</th>
              <th className="py-3 px-3 text-right">Change 24H</th>
              <th className="py-3 px-3 text-right">Volume 24H</th>
              <th className="py-3 px-3 text-right">Liquidity</th>
              <th className="py-3 px-3 text-right">Age</th>
              <th className="py-3 pl-3 pr-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-950/70 text-xs">
            {coins.map((coin, idx) => {
              const addr = coin?.baseToken?.address || "";
              const sym = (coin?.baseToken?.symbol || "TOKEN").toUpperCase();
              const name = coin?.baseToken?.name || sym;
              const price = Number(coin?.priceUsd || 0);
              const mcap = Number(coin?.marketCap || coin?.fdv || 0);
              const h24 = Number(coin?.priceChange?.h24 || 0);
              const vol24 = Number(coin?.volume?.h24 || 0);
              const liq = Number(coin?.liquidity?.usd || 0);
              const isWatched = Array.isArray(watchlist) && watchlist.includes(addr);
              const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);

              return (
                <tr
                  key={`${addr || sym}_${idx}`}
                  onClick={() => onSelectCoin && onSelectCoin(coin)}
                  className="hover:bg-emerald-950/35 cursor-pointer transition-colors group"
                >
                  <td className="py-3 pl-3 pr-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onToggleWatch && onToggleWatch(addr)}
                      className="p-1 rounded hover:bg-emerald-900/40"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          isWatched ? "fill-yellow-400 text-yellow-400" : "text-emerald-200/35 hover:text-yellow-300"
                        }`}
                      />
                    </button>
                  </td>

                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5">
                      <TokenLogo
                        src={coin?.info?.imageUrl}
                        mint={addr}
                        symbol={sym}
                        sizeClass="w-9 h-9 rounded-xl text-xs"
                      />
                      <div>
                        <div className="font-black text-white group-hover:text-emerald-300 transition-colors">
                          {name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-200/60">
                          <span className="text-emerald-300/80 font-bold">${sym}</span>
                          <span>•</span>
                          <span className="text-white/90">{formatExactPrice(price)}</span>
                          {isSolana && (
                            <button
                              type="button"
                              onClick={(e) => handleCopy(e, addr)}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#040a07] border border-emerald-900/70 text-[10px] text-emerald-300/80 hover:border-emerald-500"
                            >
                              {copiedAddr === addr ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                              <span>{copiedAddr === addr ? "Copied" : `${addr.slice(0, 4)}..${addr.slice(-4)}`}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-3">
                    <PumpSparkline
                      mint={addr}
                      pair={coin?.pairAddress || ""}
                      symbol={sym}
                      price={price}
                      change24h={h24}
                      width={136}
                      height={40}
                    />
                  </td>

                  <td className="py-3 px-3 text-right font-mono font-black text-white">
                    {formatCompactMoney(mcap)}
                  </td>

                  <td
                    className={`py-3 px-3 text-right font-mono font-black ${
                      h24 >= 0 ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {h24 >= 0 ? "+" : ""}
                    {h24.toFixed(1)}%
                  </td>

                  <td className="py-3 px-3 text-right font-mono text-emerald-100/80">
                    {formatCompactMoney(vol24)}
                  </td>

                  <td className="py-3 px-3 text-right font-mono text-emerald-100/80">
                    {formatCompactMoney(liq)}
                  </td>

                  <td className="py-3 px-3 text-right font-mono text-emerald-200/60">
                    {formatAge(coin?.pairCreatedAt)}
                  </td>

                  <td className="py-3 pl-3 pr-4 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCoin && onSelectCoin(coin);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-800/80 font-black text-[11px] transition"
                    >
                      <TrendingUp className="w-3 h-3" />
                      <span>Chart</span>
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
