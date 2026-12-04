"use client";

import React, { useEffect, useRef, useState } from "react";
import { Sparkles, Flame, Shield, BarChart2, RefreshCw } from "lucide-react";

export default function SolanaLiveDiscoveryFeed({ onChart }) {
  const [coins, setCoins] = useState([]);
  const [filter, setFilter] = useState("all");
  const [flashes, setFlashes] = useState({});
  const [loading, setLoading] = useState(true);
  const prevPricesRef = useRef({});

  const fetchDiscovery = async () => {
    try {
      const res = await fetch("/api/solana-discovery", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      const list = Array.isArray(json?.coins) ? json.coins : [];
      if (list.length > 0) {
        const nextFlashes = {};
        let anyTick = false;

        list.forEach((c) => {
          const mint = c.baseToken?.address;
          const p = Number(c.priceUsd || 0);
          const oldP = prevPricesRef.current[mint];
          if (mint && p > 0 && oldP && oldP !== p) {
            nextFlashes[mint] = p > oldP ? "up" : "down";
            anyTick = true;
          }
          if (mint && p > 0) prevPricesRef.current[mint] = p;
        });

        setCoins(list);
        if (anyTick) {
          setFlashes(nextFlashes);
          setTimeout(() => setFlashes({}), 650);
        }
      }
    } catch {} finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDiscovery();
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") fetchDiscovery();
    }, 10000);
    return () => clearInterval(id);
  }, []);

  const visible = coins
    .filter((c) => (filter === "fresh" ? c.isFresh : true))
    .sort((a, b) =>
      filter === "liq"
        ? Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0)
        : Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0)
    )
    .slice(0, 24);

  const fmtPrice = (p) => {
    const n = Number(p || 0);
    if (!n) return "$0.00";
    if (n >= 1) return `$${n.toFixed(3)}`;
    if (n >= 0.001) return `$${n.toFixed(5)}`;
    return `$${n.toFixed(8)}`;
  };

  const fmtUsd = (v) => {
    const n = Number(v || 0);
    return n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
  };

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-black text-[11px] transition ${
              filter === "all" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <Flame className="w-3.5 h-3.5" /> Hot Solana Pairs ({coins.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("fresh")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-black text-[11px] transition ${
              filter === "fresh" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Newly Launched
          </button>
          <button
            type="button"
            onClick={() => setFilter("liq")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-black text-[11px] transition ${
              filter === "liq" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> Deep Liquidity
          </button>
        </div>

        <button
          type="button"
          onClick={fetchDiscovery}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white"
        >
          <RefreshCw className="w-3 h-3" /> Sync Pairs
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-emerald-300/70">Syncing verified on-chain Solana pairs...</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {visible.map((coin) => {
            const mint = coin.baseToken.address;
            const h24 = Number(coin.priceChange?.h24 || 0);
            const up = h24 >= 0;
            const tick = flashes[mint];

            const cardClass =
              tick === "up"
                ? "bg-emerald-500/25 border-emerald-400"
                : tick === "down"
                ? "bg-red-500/25 border-red-400"
                : "bg-[#040a07] hover:bg-emerald-950/40 border-emerald-900/70 hover:border-emerald-500/50";

            return (
              <button
                key={mint}
                type="button"
                onClick={() => onChart && onChart(coin)}
                className={`border rounded-xl p-2.5 text-left transition-colors duration-300 space-y-1 ${cardClass}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-black text-white text-xs truncate">${coin.baseToken.symbol}</span>
                  <span className={`font-black text-[10px] shrink-0 ${up ? "text-emerald-400" : "text-red-400"}`}>
                    {up ? "+" : ""}{h24.toFixed(0)}%
                  </span>
                </div>
                <div className="font-mono font-bold text-[11px] text-emerald-100">{fmtPrice(coin.priceUsd)}</div>
                <div className="flex items-center justify-between text-[9px] text-emerald-200/55">
                  <span>Liq {fmtUsd(coin.liquidity?.usd)}</span>
                  <span className="inline-flex items-center gap-0.5 text-emerald-400 font-bold">
                    <BarChart2 className="w-2.5 h-2.5" /> Chart
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
