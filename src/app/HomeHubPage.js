"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Radio, Flame, BarChart2, Copy, Check, Send, Sparkles, ArrowUpRight, RefreshCw } from "lucide-react";
import KingSpotlight from "./KingSpotlight";
import SolanaDexEmbedChart from "./SolanaDexEmbedChart";
import CryptoHeatmapAndCompare from "./CryptoHeatmapAndCompare";
import TradingViewTechnicalWidget from "./TradingViewTechnicalWidget";
import TradingViewScreener from "./TradingViewScreener";
import { gradeCoin } from "./coinGrader";
import { formatExactPrice } from "./chartHelpers";

export default function HomeHubPage({ allCoins = [], onChart, onGoToTable }) {
  const [hubCoins, setHubCoins] = useState([]);
  const [poolFilter, setPoolFilter] = useState("hot");
  const [customCallouts, setCustomCallouts] = useState([]);
  const [calloutCa, setCalloutCa] = useState("");
  const [calloutNote, setCalloutNote] = useState("");
  const [postingCallout, setPostingCallout] = useState(false);
  const [copiedCa, setCopiedCa] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_pro_callouts") || "[]");
      if (Array.isArray(saved)) setCustomCallouts(saved);
    } catch {}
  }, []);

  const syncHubFeeds = async () => {
    try {
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
      const gtHeaders = { Accept: "application/json;version=20230302" };
      const [trendRes, newRes] = await Promise.allSettled([
        fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${gtOrigin}/new_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
      ]);

      const map = new Map();
      [trendRes, newRes].forEach((res, idx) => {
        if (res.status !== "fulfilled" || !Array.isArray(res.value?.data)) return;
        const metaMap = new Map();
        (res.value.included || []).forEach((x) => {
          if (x.type === "token") metaMap.set(x.id, x.attributes || {});
        });
        res.value.data.forEach((pool) => {
          const attr = pool.attributes || {};
          const baseId = pool.relationships?.base_token?.data?.id || "";
          const mint = baseId.replace("solana_", "");
          const price = Number(attr.base_token_price_usd || 0);
          const liq = Number(attr.reserve_in_usd || 0);
          if (!mint || mint.length < 32 || !price || liq < 500 || map.has(mint)) return;
          const meta = metaMap.get(baseId);
          const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
          map.set(mint, {
            pairAddress: attr.address || mint,
            createdAt: attr.pool_created_at || null,
            isFresh: idx === 1,
            baseToken: { address: mint, name: (meta?.name || sym).slice(0, 24), symbol: sym.slice(0, 10) },
            info: { imageUrl: meta?.image_url || "" },
            priceUsd: price,
            priceChange: {
              m5: Number(attr.price_change_percentage?.m5 || 0),
              h1: Number(attr.price_change_percentage?.h1 || 0),
              h6: Number(attr.price_change_percentage?.h6 || 0),
              h24: Number(attr.price_change_percentage?.h24 || 0),
            },
            volume: { h24: Number(attr.volume_usd?.h24 || 0) },
            liquidity: { usd: liq },
            txns: attr.transactions || undefined,
            marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
          });
        });
      });

      if (map.size > 0) setHubCoins(Array.from(map.values()));
    } catch {}
  };

  useEffect(() => {
    syncHubFeeds();
  }, []);

  const mergedCoins = useMemo(() => {
    const map = new Map();
    [...allCoins, ...hubCoins].forEach((c) => {
      const addr = c?.baseToken?.address;
      if (addr && !map.has(addr)) map.set(addr, c);
    });
    return Array.from(map.values());
  }, [allCoins, hubCoins]);

  const moonshots = useMemo(
    () =>
      mergedCoins
        .filter((c) => (c.baseToken?.address || "").length >= 32 && Number(c.priceChange?.h24 || 0) >= 20)
        .sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))
        .slice(0, 12),
    [mergedCoins]
  );

  const filteredSolanaPairs = useMemo(() => {
    const sol = mergedCoins.filter((c) => (c.baseToken?.address || "").length >= 32);
    if (poolFilter === "new") return sol.filter((c) => c.isFresh).slice(0, 12);
    if (poolFilter === "liq") return [...sol].sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0)).slice(0, 12);
    return [...sol].sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0)).slice(0, 12);
  }, [mergedCoins, poolFilter]);

  // Balanced 25-card feed matched cleanly to the height of the left 3/4 terminal
  const liveCallouts = useMemo(() => {
    const solTokens = mergedCoins.filter((c) => (c.baseToken?.address || "").length >= 32);
    const pool = solTokens.length >= 10 ? solTokens : mergedCoins;

    const auto = [...pool]
      .sort((a, b) => Number(b.priceChange?.h1 || 0) - Number(a.priceChange?.h1 || 0))
      .slice(0, 25)
      .map((c) => {
        const h1 = Number(c.priceChange?.h1 || 0);
        const h24 = Number(c.priceChange?.h24 || 0);
        const note =
          h1 >= 15
            ? "1H Momentum Breakout"
            : h24 >= 50
            ? "24H Top Runner"
            : c.isFresh
            ? "Fresh Pool Alert"
            : "High Liquidity Runner";
        return {
          id: c.baseToken.address,
          coin: c,
          note,
          isUserPost: false,
        };
      });

    return [...customCallouts, ...auto].slice(0, 25);
  }, [mergedCoins, customCallouts]);

  const handlePostCallout = async (e) => {
    e.preventDefault();
    const clean = calloutCa.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(clean)) return;

    setPostingCallout(true);
    try {
      let targetCoin = mergedCoins.find((c) => c.baseToken?.address === clean);
      if (!targetCoin) {
        const res = await fetch(`/api/search?q=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const j = await res.json();
          targetCoin = (j?.coins || [])[0];
        }
      }
      if (!targetCoin) {
        targetCoin = {
          pairAddress: clean,
          baseToken: { address: clean, name: `Token ${clean.slice(0, 4)}`, symbol: clean.slice(0, 5).toUpperCase() },
          priceUsd: 0.0001,
          priceChange: { h1: 0, h24: 0 },
          liquidity: { usd: 5000 },
          marketCap: 10000,
        };
      }

      const entry = {
        id: `${clean}-${Date.now()}`,
        coin: targetCoin,
        note: calloutNote.trim() || "Alpha Callout",
        isUserPost: true,
      };
      const next = [entry, ...customCallouts].slice(0, 8);
      setCustomCallouts(next);
      try { localStorage.setItem("pumproyal_pro_callouts", JSON.stringify(next)); } catch {}
      setCalloutCa("");
      setCalloutNote("");
    } catch {} finally {
      setPostingCallout(false);
    }
  };

  const fmtUsd = (n) =>
    !n ? "$0" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  return (
    <div className="space-y-3 text-xs">
      <KingSpotlight allCoins={mergedCoins} onChart={onChart} />

      {/* Aligned 3/4 Pro Hub Terminal + 1/4 Live Alpha Callouts Column */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 items-stretch">
        {/* LEFT 3/4 COLUMN */}
        <div className="lg:col-span-3 flex flex-col justify-between space-y-3 min-w-0">
          {/* Solana Small-Cap Moonshots */}
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-black text-xs text-emerald-400">
                <Flame className="w-4 h-4 text-orange-400" /> Solana Small-Cap Moonshots
              </span>
              <div className="flex items-center gap-1.5">
                {onGoToTable && (
                  <button
                    type="button"
                    onClick={onGoToTable}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white"
                  >
                    Full Terminal <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={syncHubFeeds}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[10px] hover:text-white"
                >
                  <RefreshCw className="w-3 h-3" /> Refresh
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {moonshots.slice(0, 8).map((c) => {
                const pct = Number(c.priceChange?.h24 || 0);
                return (
                  <div
                    key={c.baseToken.address}
                    onClick={() => onChart && onChart(c)}
                    className="bg-[#040a07] hover:border-emerald-400/60 border border-emerald-900/70 rounded-xl p-2.5 cursor-pointer transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-white truncate">${c.baseToken.symbol}</span>
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 shrink-0">
                        +{pct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-200/60 truncate">{c.baseToken.name}</div>
                    <div className="flex items-center justify-between text-[10px] pt-0.5">
                      <span className="text-emerald-200/75">MCap {fmtUsd(c.marketCap)}</span>
                      <span className="text-emerald-400 font-bold inline-flex items-center gap-0.5">
                        <BarChart2 className="w-3 h-3" /> Chart
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Hot / New / Deep Liquidity Solana Pairs */}
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {[
                  { id: "hot", label: "Hot Solana Pairs" },
                  { id: "new", label: "Newly Launched" },
                  { id: "liq", label: "Deep Liquidity" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPoolFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                      poolFilter === tab.id
                        ? "bg-emerald-500 text-black"
                        : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {filteredSolanaPairs.slice(0, 8).map((c) => {
                const pct = Number(c.priceChange?.h24 || 0);
                const up = pct >= 0;
                return (
                  <div
                    key={c.baseToken.address}
                    onClick={() => onChart && onChart(c)}
                    className="bg-[#040a07] hover:border-emerald-400/60 border border-emerald-900/70 rounded-xl p-2.5 cursor-pointer transition space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-white truncate">${c.baseToken.symbol}</span>
                      <span className={`text-[10px] font-black ${up ? "text-emerald-400" : "text-red-400"}`}>
                        {up ? "+" : ""}{pct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-white/90">{formatExactPrice(c.priceUsd)}</div>
                    <div className="flex items-center justify-between text-[10px] text-emerald-200/65">
                      <span>Liq {fmtUsd(c.liquidity?.usd)}</span>
                      <span className="text-emerald-400 font-bold">Chart</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <SolanaDexEmbedChart />
          <CryptoHeatmapAndCompare onChart={onChart} />
          <TradingViewTechnicalWidget />
          <TradingViewScreener onChart={onChart} />
        </div>

        {/* RIGHT 1/4 COLUMN: Aligned Bottom-to-Bottom With Left Terminal */}
        <aside className="lg:col-span-1 bg-[#08130e] border border-emerald-500/40 rounded-2xl p-3 flex flex-col justify-between space-y-2.5 shadow-xl">
          <div className="space-y-2.5 shrink-0">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-2">
              <span className="inline-flex items-center gap-1.5 font-black text-xs text-white">
                <Radio className="w-4 h-4 text-emerald-400 animate-pulse" /> Live Alpha Callouts ({liveCallouts.length})
              </span>
              <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                LIVE
              </span>
            </div>

            <form onSubmit={handlePostCallout} className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-2 space-y-1.5">
              <input
                value={calloutCa}
                onChange={(e) => setCalloutCa(e.target.value)}
                placeholder="Paste token CA to call..."
                className="w-full bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2 py-1.5 text-[10px] text-white font-mono outline-none"
              />
              <div className="flex items-center gap-1">
                <input
                  value={calloutNote}
                  onChange={(e) => setCalloutNote(e.target.value)}
                  placeholder="Note (e.g. Early gem)"
                  className="flex-1 min-w-0 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2 py-1 text-[10px] text-white outline-none"
                />
                <button
                  type="submit"
                  disabled={postingCallout}
                  className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-[10px] px-2.5 py-1 rounded-lg shrink-0"
                >
                  <Send className="w-2.5 h-2.5" /> Call
                </button>
              </div>
            </form>
          </div>

          {/* 25 Compact Cards Aligned Evenly */}
          <div className="flex-1 flex flex-col justify-between gap-1.5">
            {liveCallouts.map((item) => {
              const c = item.coin;
              const mint = c?.baseToken?.address || "";
              const h1 = Number(c?.priceChange?.h1 || 0);
              const h24 = Number(c?.priceChange?.h24 || 0);
              const rating = gradeCoin(c);

              return (
                <div
                  key={item.id}
                  onClick={() => onChart && onChart(c)}
                  className="bg-[#040a07] hover:border-emerald-400/60 border border-emerald-900/70 rounded-xl p-2 space-y-1 cursor-pointer transition"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {c?.info?.imageUrl ? (
                        <img src={c.info.imageUrl} alt={c.baseToken.symbol} className="w-4 h-4 rounded object-cover shrink-0" />
                      ) : (
                        <div className="w-4 h-4 rounded bg-emerald-500/20 flex items-center justify-center font-black text-[8px] text-emerald-300 shrink-0">
                          {(c?.baseToken?.symbol || "SO").slice(0, 2)}
                        </div>
                      )}
                      <span className="font-black text-white text-[11px] truncate">${c?.baseToken?.symbol}</span>
                      <span className={`text-[8px] font-black px-1 rounded border shrink-0 ${rating.cls}`}>
                        {rating.grade}
                      </span>
                    </div>

                    <span className={`text-[10px] font-black shrink-0 ${h24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {h24 >= 0 ? "+" : ""}{h24.toFixed(0)}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[9px] text-emerald-200/70">
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-bold truncate">
                      <Sparkles className="w-2.5 h-2.5 shrink-0" /> {item.note}
                    </span>
                    <span className="font-mono shrink-0">1h: {h1 >= 0 ? "+" : ""}{h1.toFixed(1)}%</span>
                  </div>

                  <div className="flex items-center justify-between text-[9px] pt-1 border-t border-emerald-950">
                    <span className="font-mono text-white/90">{formatExactPrice(c?.priceUsd)}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard.writeText(mint);
                          setCopiedCa(mint);
                          setTimeout(() => setCopiedCa(""), 1500);
                        }}
                        className="px-1.5 py-0.5 rounded bg-[#08130e] border border-emerald-900/70 text-emerald-300 font-bold inline-flex items-center gap-0.5"
                      >
                        {copiedCa === mint ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                        <span>CA</span>
                      </button>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-black">
                        Chart
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
