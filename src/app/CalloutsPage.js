"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Radio, RefreshCw, TrendingUp, Flame, LineChart } from "lucide-react";

export default function CalloutsPage({ allCoins, onChart }) {
  const [filter, setFilter] = useState("all");
  const [liveFeed, setLiveFeed] = useState(new Array());
  const [syncing, setSyncing] = useState(false);

  const fmt = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const loadCallouts = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/callouts");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.callouts)) setLiveFeed(data.callouts);
      }
    } catch {} finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadCallouts();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") loadCallouts();
    }, 30000);
    return () => clearInterval(id);
  }, new Array());

  const scannerSignals = useMemo(() => {
    if (!Array.isArray(allCoins) || allCoins.length === 0) return new Array();
    return [...allCoins]
      .filter((c) => Number(c.priceChange?.h24 || 0) >= 25)
      .sort((a, b) => Math.abs(b.priceChange?.h1 || 0) - Math.abs(a.priceChange?.h1 || 0))
      .slice(0, 18)
      .map((c) => {
        const h1 = Number(c.priceChange?.h1 || 0);
        const h24 = Number(c.priceChange?.h24 || 0);
        return {
          id: "scan-" + c.baseToken.address,
          source: "On-Chain Scanner",
          tag: h1 >= 10 ? `+${h1.toFixed(0)}% 1H` : "RUNNER",
          text:
            h1 >= 10
              ? `1H breakout alert (+${h1.toFixed(1)}% in the last hour) with ${fmt(c.volume?.h24)} 24h volume.`
              : `24H momentum surge (+${h24.toFixed(0)}%) holding ${fmt(c.marketCap || c.fdv)} market cap.`,
          coin: c,
        };
      });
  }, [allCoins]);

  const combined = useMemo(() => {
    if (filter === "cto") return liveFeed.filter((x) => x.tag === "CTO");
    if (filter === "boost") return liveFeed.filter((x) => x.tag !== "CTO");
    if (filter === "runners") return scannerSignals;
    return [...liveFeed, ...scannerSignals];
  }, [liveFeed, scannerSignals, filter]);

  const activePill = "px-3 py-1.5 rounded-lg text-xs font-black bg-emerald-500 text-black";
  const idlePill = "px-3 py-1.5 rounded-lg text-xs font-bold bg-[#08130e] text-emerald-100/80 border border-emerald-900/60";

  return (
    <div className="space-y-4">
      <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-black text-base text-white flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-400" /> Live Solana Callouts
          </h2>
          <p className="text-xs text-emerald-100/70 mt-0.5">
            Real-time Solana community takeovers, ecosystem boosts, and 1H on-chain breakouts.
          </p>
        </div>

        <button
          type="button"
          onClick={loadCallouts}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 bg-[#040a07] border border-emerald-700/60 text-emerald-300 font-bold text-xs px-3 py-2 rounded-xl"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin text-emerald-400" : ""}`} /> Sync Feed
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setFilter("all")} className={filter === "all" ? activePill : idlePill}>
          All Callouts ({liveFeed.length + scannerSignals.length})
        </button>
        <button type="button" onClick={() => setFilter("cto")} className={filter === "cto" ? activePill : idlePill}>
          Community Takeovers
        </button>
        <button type="button" onClick={() => setFilter("boost")} className={filter === "boost" ? activePill : idlePill}>
          Ecosystem Boosts
        </button>
        <button type="button" onClick={() => setFilter("runners")} className={filter === "runners" ? activePill : idlePill}>
          1H Breakouts
        </button>
      </div>

      {combined.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/50 rounded-xl p-10 text-center text-xs text-emerald-300 font-bold">
          Scanning Solana ecosystem for live callouts...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {combined.map((item) => {
            const c = item.coin;
            const sym = c?.baseToken?.symbol || "COIN";
            const h24 = Number(c?.priceChange?.h24 || 0);
            return (
              <div
                key={item.id}
                onClick={() => c && onChart && onChart(c)}
                style={{ contentVisibility: "auto", containIntrinsicSize: "150px" }}
                className="bg-[#08130e] hover:bg-emerald-950/35 border border-emerald-900/60 hover:border-emerald-500/50 rounded-xl p-3.5 cursor-pointer transition flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-emerald-300">{item.source}</span>
                    <span className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-black px-2 py-0.5 rounded">
                      {item.tag}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-50/90 leading-relaxed">{item.text}</p>
                </div>

                {c && (
                  <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {c.info?.imageUrl ? (
                        <img
                          src={c.info.imageUrl}
                          alt={sym}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center font-black text-emerald-400 text-xs shrink-0">
                          {sym.slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-black text-xs text-white truncate">{sym}</p>
                        <span className="text-[10px] text-emerald-200/60">{fmt(c.marketCap || c.fdv)} MC</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`inline-flex items-center gap-0.5 text-xs font-black ${h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {h24 >= 100 ? <Flame className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}
                        {h24 >= 0 ? "+" : ""}
                        {h24.toFixed(1)}%
                      </span>
                      <LineChart className="w-4 h-4 text-emerald-400" />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
