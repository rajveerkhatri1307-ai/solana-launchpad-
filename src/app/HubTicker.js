"use client";

import React, { useMemo } from "react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { isGenuine } from "./coinQuality";
import { fmtPct } from "./pctFormat";
import { isMemeLike } from "./hubPick";

// dollar coins and wrapped copies say nothing on a tape of moves
const MAJOR = /^(BTC|ETH|SOL|XRP|BNB|ZEC)$/i;
const onTape = (c) => (c.baseToken?.address || "").length < 32 ? MAJOR.test(c.baseToken?.symbol) || (isMemeLike(c) && !(Math.abs(Number(c.priceUsd) - 1) < 0.02 && Math.abs(Number(c.priceChange?.h24)) < 0.3)) : isMemeLike(c) && isGenuine(c);

// Scrolling tape of the most-traded live coins: real price and the source's 24h change.
// Pauses on hover; a click opens the coin.
export default function HubTicker({ coins = [], onChart }) {
  const list = useMemo(
    () =>
      coins
        .filter((c) => Number(c.priceUsd) > 0 && c.priceChange?.h24 != null && onTape(c))
        .sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0))
        .slice(0, 36),
    [coins]
  );
  if (list.length < 6) return null;
  const item = (c, k) => {
    const h = Number(c.priceChange.h24);
    return (
      <button key={k} type="button" onClick={() => onChart?.(c)} className="inline-flex items-center gap-1 px-2.5 py-1 border-r border-emerald-950 hover:bg-emerald-950/40 shrink-0">
        <TokenLogo src={c.info?.imageUrl} mint={c.baseToken.address} symbol={c.baseToken.symbol} sizeClass="w-4 h-4 rounded-full text-[7px]" />
        <span className="font-black text-white text-[9px] sm:text-[10px]">{c.baseToken.symbol}</span>
        <span className="font-mono text-[9px] sm:text-[10px] text-emerald-100/80">{formatExactPrice(c.priceUsd)}</span>
        <span className={`font-mono text-[9px] sm:text-[10px] font-black ${h >= 0 ? "text-emerald-400" : "text-red-400"}`}>
          {h >= 0 ? "▲" : "▼"} {fmtPct(Math.abs(h)).replace("+", "")}
        </span>
      </button>
    );
  };
  return (
    <div className="relative overflow-hidden bg-[#08130e] border border-emerald-900/60 rounded-xl">
      <div className="absolute left-0 inset-y-0 z-10 flex items-center pl-2 pr-3 bg-gradient-to-r from-[#08130e] via-[#08130e] to-transparent">
        <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-black text-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" /> LIVE
        </span>
      </div>
      <div className="hub-ticker flex pl-14">
        {list.map((c, i) => item(c, `a${i}`))}
        {list.map((c, i) => item(c, `b${i}`))}
      </div>
    </div>
  );
}
