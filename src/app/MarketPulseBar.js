"use client";

import React, { useEffect, useState } from "react";
import { Flame } from "lucide-react";

export default function MarketPulseBar({ allCoins = [] }) {
  const list = Array.isArray(allCoins) ? allCoins : [];
  const [spot, setSpot] = useState({});

  // Real SOL / BTC spot prices (Solana memecoins can also use the tickers "SOL" or "BTC")
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const syms = encodeURIComponent(JSON.stringify(["SOLUSDT", "BTCUSDT"]));
        const r = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${syms}`, { cache: "no-store" });
        if (!r.ok) return;
        const rows = await r.json();
        const next = {};
        (Array.isArray(rows) ? rows : []).forEach((t) => {
          next[String(t.symbol).replace("USDT", "")] = { price: Number(t.lastPrice), pct: Number(t.priceChangePercent) };
        });
        if (!cancelled) setSpot(next);
      } catch {}
    };
    load();
    const id = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  // Fallback: only the global coin entry, never a Solana token sharing the ticker
  const findGlobal = (sym) =>
    list.find(
      (c) =>
        (c.baseToken?.symbol || "").toUpperCase() === sym &&
        !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c.baseToken?.address || "") &&
        Number(c.priceUsd || 0) > 0
    );
  const pick = (sym) => {
    if (spot[sym]?.price > 0) return spot[sym];
    const c = findGlobal(sym);
    return c ? { price: Number(c.priceUsd), pct: Number(c.priceChange?.h24 || 0) } : { price: 0, pct: 0 };
  };

  const { price: solPrice, pct: solPct } = pick("SOL");
  const { price: btcPrice, pct: btcPct } = pick("BTC");

  const gainers = list.filter((c) => Number(c.priceChange?.h24 || 0) > 0).length;
  const bullPct = list.length > 0 ? Math.round((gainers / list.length) * 100) : null;
  const mood = bullPct === null ? "" : bullPct >= 55 ? "Bullish" : bullPct <= 45 ? "Bearish" : "Neutral";

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl px-3.5 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[15px]">
      <div className="flex items-center gap-4 sm:gap-6">
        <div className="flex items-center gap-1.5">
          <span className="font-black text-emerald-400">SOL</span>
          <span className="font-mono font-bold text-white">
            {solPrice > 0 ? `$${solPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Live"}
          </span>
          {solPrice > 0 && (
            <span className={`font-black text-[11px] sm:text-[13px] ${solPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {solPct >= 0 ? "+" : ""}{solPct.toFixed(1)}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="font-black text-yellow-400">BTC</span>
          <span className="font-mono font-bold text-white">
            {btcPrice > 0 ? `$${btcPrice.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : "Live"}
          </span>
          {btcPrice > 0 && (
            <span className={`font-black text-[11px] sm:text-[13px] ${btcPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {btcPct >= 0 ? "+" : ""}{btcPct.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      <div className="inline-flex items-center gap-1.5 font-bold text-[11px] sm:text-sm text-emerald-300">
        <Flame className="w-3.5 h-3.5 text-orange-400" />
        <span>{mood ? `Market Sentiment: ${mood} (${bullPct}% Green)` : "Market Sentiment: Loading"}</span>
      </div>
    </div>
  );
}
