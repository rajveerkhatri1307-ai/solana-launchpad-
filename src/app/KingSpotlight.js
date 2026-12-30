"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Crown, Flame, BarChart2, Clock } from "lucide-react";
import { genuineNow } from "./liveQuotes";
import TokenLogo from "./TokenLogo";
import { coinChain } from "./chains";
import { lifeAge } from "./lifeAge";
import { useCoinCheck } from "./priceVerifier";
import { fmtPct } from "./pctFormat";
import { moneyShort } from "./currency";

// King of the Hill: the #1 banner on the Home page, Markets and the Pro Hub. It only shows the king: a paid claim
// (₹4,650 paid in SOL, verified on-chain by /api/king-throne) shows to every visitor for 24h; with no paid claim, the banner shows the
// top real 24h gainer. Claims are made only for a creator's own coins, in the launch form and on My Coins (KingClaim.js).

const fmtUsd = (n) => {
  const v = Number(n);
  if (n == null || !Number.isFinite(v) || v <= 0) return "—";
  return moneyShort(v);
};
const fmtLeft = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

function useThrone() {
  const [st, setSt] = useState(null);
  const load = useCallback(() => {
    fetch("/api/king-throne", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSt(d))
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [load]);
  return [st, setSt, load];
}

export default function KingSpotlight({ allCoins = [], onChart }) {
  const [throne] = useThrone();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const list = useMemo(() => (Array.isArray(allCoins) ? allCoins.filter((c) => c && c.baseToken) : []), [allCoins]);

  // Top real 24h gainers among genuine Solana coins with trading behind it: the first one is the king
  const contenders = useMemo(() => {
    const out = [];
    for (const c of list) {
      if ((c.baseToken?.address || "").length < 32) continue;
      // the throne is a Solana feature (claims are Solana payments for Solana coins)
      if (coinChain(c) !== "solana") continue;
      const h = Number(c.priceChange?.h24);
      if (c.priceChange?.h24 == null || !Number.isFinite(h) || !(Number(c.volume?.h24) > 1000)) continue;
      if (!genuineNow(c)) continue;
      out.push(c);
    }
    return out.sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24)).slice(0, 5);
  }, [list]);
  const autoKing = contenders[0] || null;

  const paid = throne?.king && throne.king.expiresAt > now ? throne.king : null;
  // Prefer the table's live row for the crowned coin (freshest figures)
  const king = paid ? list.find((c) => c.baseToken?.address === paid.mint) || paid.coin : autoKing;
  // the king and the next contenders get the robot's checked figures, like the table's rows: the banner shows
  // the same price and % as the table, and the crown goes to a gain the sources really agree on
  useCoinCheck([...(paid?.mint ? [paid.mint] : []), ...contenders.map((c) => c.baseToken.address)]);

  const placeholder = <div className="h-[106px] sm:h-[62px] rounded-2xl border border-yellow-500/20 bg-gradient-to-r from-[#0a1c14] via-[#0d261b] to-[#08130e] animate-pulse" />;

  if (!king) return placeholder;

  const sym = king.baseToken?.symbol || "";
  const name = king.baseToken?.name || sym;
  const h24raw = king.priceChange?.h24;
  const h24 = h24raw == null ? null : Number(h24raw);
  // a coin younger than a day: its change since its first trade, tagged with its age
  const life = h24 != null && !king.pcWin?.h24 ? lifeAge(king) : null;
  const mc = king.marketCap ?? king.fdv;
  const vol = king.volume?.h24;

  return (
    <>
      <div onClick={() => onChart && !king.noMarket && onChart(king)} className="king-aura rounded-2xl cursor-pointer">
        <div className="king-inner relative rounded-[15px] p-2.5 sm:px-4 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 overflow-hidden">
          <span className="king-shine" aria-hidden />
          <span className="king-spark" style={{ left: "8%", animationDelay: "0s" }} aria-hidden />
          <span className="king-spark" style={{ left: "31%", animationDelay: "1.3s" }} aria-hidden />
          <span className="king-spark" style={{ left: "54%", animationDelay: "2.1s" }} aria-hidden />
          <span className="king-spark" style={{ left: "77%", animationDelay: "0.7s" }} aria-hidden />
          <span className="king-spark" style={{ left: "92%", animationDelay: "2.8s" }} aria-hidden />

          <div className="relative flex items-center gap-3 min-w-0">
            <div className="king-logo w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-yellow-500/15 border border-yellow-300/70 flex items-center justify-center shrink-0 relative">
              <TokenLogo src={king.info?.imageUrl} mint={king.baseToken?.address} symbol={sym} sizeClass="w-full h-full rounded-xl text-sm" hd />
              <Crown className="king-crown absolute -top-2.5 left-1/2 -translate-x-1/2 w-4 h-4 text-yellow-300" />
            </div>

            <div className="min-w-0">
              <div className="flex flex-nowrap items-center gap-1.5 overflow-hidden whitespace-nowrap">
                <span className="king-title text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em]">King of the Hill</span>
                {h24 != null && Number.isFinite(h24) && (
                  <span className={`inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 rounded ${h24 >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"}`}>
                    <Flame className="w-3 h-3" /> {fmtPct(h24)}
                    {life && <span className="font-bold opacity-70" title={`Change since its first trade, ${life} ago`}>&nbsp;· {life}</span>}
                  </span>
                )}
                {paid ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 rounded bg-yellow-400/20 border border-yellow-400/40 text-yellow-200">
                    <Clock className="w-3 h-3" /> CROWNED · {fmtLeft(paid.expiresAt - now)} left
                  </span>
                ) : (
                  <span className="text-[9px] font-black px-1.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300/80">TOP REAL GAINER</span>
                )}
              </div>
              <p className="font-black text-xs sm:text-sm text-white truncate mt-0.5">
                {name} {sym && <span className="text-yellow-300">(${sym})</span>}
              </p>
            </div>
          </div>

          <div className="relative flex items-center justify-between sm:justify-end gap-2.5 sm:gap-4 text-[11px] sm:text-[13px] shrink-0">
            {fmtUsd(mc) !== "—" && (
              <div>
                <span className="text-[9px] sm:text-[10px] text-yellow-100/55 block">Market Cap</span>
                <b className="text-white">{fmtUsd(mc)}</b>
              </div>
            )}
            {fmtUsd(vol) !== "—" && (
              <div>
                <span className="text-[9px] sm:text-[10px] text-yellow-100/55 block">24h Vol</span>
                <b className="text-emerald-300">{fmtUsd(vol)}</b>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              {!king.noMarket && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChart && onChart(king);
                  }}
                  className="inline-flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-yellow-300/40 text-yellow-100 font-black text-[10px] sm:text-xs px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition"
                >
                  <BarChart2 className="w-3.5 h-3.5" /> Chart
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

    </>
  );
}
