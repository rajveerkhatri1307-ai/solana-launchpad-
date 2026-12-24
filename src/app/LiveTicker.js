"use client";

import React, { memo } from "react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";
import { lifeAge } from "./lifeAge";

// Top marquee: the site's own trending coins (real prices and 24h changes from the coin list),
// scrolling right to left. Moves only with transform (hub-ticker in globals.css); hover pauses it.
function pct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const abs = Math.abs(n);
  return `${n >= 0 ? "+" : ""}${n.toLocaleString("en-US", abs >= 100 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

const Item = memo(function Item({ c, rank, onSelectCoin }) {
  const sym = (c.baseToken?.symbol || "").toUpperCase();
  const ch = c.priceChange?.h24;
  const label = pct(ch);
  // a coin younger than a day: its change since its first trade, tagged with its age
  const life = label && !c.pcWin?.h24 ? lifeAge(c) : null;
  return (
    <button
      type="button"
      onClick={() => onSelectCoin && onSelectCoin(c)}
      className="flex items-center gap-2 px-4 h-full shrink-0 border-r border-emerald-900/40 hover:bg-emerald-900/20"
    >
      <span className="text-[11px] font-bold text-amber-300/80">#{rank}</span>
      <TokenLogo src={c.info?.imageUrl} mint={c.baseToken?.address} symbol={sym} sizeClass="w-6 h-6 rounded-full text-[9px]" />
      <span className="text-[13px] font-semibold text-white max-w-[110px] truncate">{sym}</span>
      <span className="text-[12px] text-emerald-200/70">{formatExactPrice(Number(c.priceUsd))}</span>
      {label && <span className={`text-[12px] font-bold ${Number(ch) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{label}</span>}
      {life && <span className="text-[10px] font-bold text-emerald-200/45" title={`Change since its first trade, ${life} ago`}>{life}</span>}
    </button>
  );
});

export default function LiveTicker({ coins = [], onSelectCoin }) {
  const list = coins.slice(0, 20);
  return (
    <div className="group bg-[#050d0a] border-b border-emerald-900/60 overflow-hidden h-[42px] relative">
      {list.length === 0 ? (
        <div className="h-full flex items-center px-4 text-[12px] text-emerald-200/40">Loading trending coins…</div>
      ) : (
        <div className="hub-ticker flex h-full group-hover:[animation-play-state:paused]" style={{ animationDuration: `${Math.max(40, list.length * 5)}s` }}>
          {[0, 1].map((copy) => (
            <div key={copy} className="flex h-full" aria-hidden={copy === 1 ? "true" : undefined}>
              {list.map((c, i) => (
                <Item key={`${copy}-${c.baseToken?.address || i}`} c={c} rank={i + 1} onSelectCoin={onSelectCoin} />
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#050d0a] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#050d0a] to-transparent" />
    </div>
  );
}
