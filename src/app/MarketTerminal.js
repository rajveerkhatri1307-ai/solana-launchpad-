"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, LayoutGrid, List, Star, Flame, Crown, Zap, Sparkles, Rocket } from "lucide-react";
import { isGenuine } from "./coinQuality";
import { useLiveExchangeStream } from "./useLiveExchangeStream";
import { useEverySecondPrices, computeLiveGrowthRates } from "./useEverySecondPrices";
import { useSolanaLiveTape } from "./useSolanaLiveTape";
import MarketPulseBar from "./MarketPulseBar";
import KingSpotlight from "./KingSpotlight";
import CoinTable from "./CoinTable";
import CoinGrid from "./CoinGrid";

const FILTERS = [
  { id: "trending", label: "Trending", icon: Flame },
  { id: "gainers", label: "Top Gainers", icon: Rocket },
  { id: "new", label: "New", icon: Sparkles },
  { id: "mcap", label: "Big Market Cap", icon: Crown },
  { id: "movers", label: "Movers (1H)", icon: Zap },
  { id: "watchlist", label: "Watchlist", icon: Star },
];

export default function MarketTerminal({
  allCoins = [],
  loading,
  refreshing,
  onRefresh,
  onChart,
  watchlist = [],
  onToggleWatch,
}) {
  const [filter, setFilter] = useState("trending");
  const [view, setView] = useState("table");
  const [query, setQuery] = useState("");
  const [liveMap, setLiveMap] = useState({});
  const [secondPriceMap, setSecondPriceMap] = useState({});
  const [localListedPools, setLocalListedPools] = useState([]);
  const [remoteHits, setRemoteHits] = useState([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [page, setPage] = useState(1);
  const perPage = 100;

  const handleTicks = useCallback((updates) => {
    setLiveMap((prev) => ({ ...prev, ...updates }));
  }, []);
  useLiveExchangeStream(handleTicks);

  const handleSecondTicks = useCallback((updates) => {
    setSecondPriceMap((prev) => {
      const next = { ...prev };
      for (const [mint, data] of Object.entries(updates)) {
        const existing = next[mint] || {};
        const growth = computeLiveGrowthRates(
          mint,
          data.priceUsd,
          data.h24 ?? existing.h24 ?? null,
          data.h1 ?? existing.h1 ?? null
        );
        next[mint] = {
          ...existing,
          ...data,
          h24: growth.h24,
          h1: growth.h1,
        };
      }
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
      if (Array.isArray(saved)) setLocalListedPools(saved);
    } catch {}
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemoteHits([]);
      setSearchingRemote(false);
      return;
    }
    setSearchingRemote(true);
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { cache: "no-store" });
        const json = await res.json();
        if (Array.isArray(json?.coins)) setRemoteHits(json.coins);
      } catch {} finally {
        setSearchingRemote(false);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [query]);

  const baseCoins = useMemo(() => {
    const map = new Map();
    const upsert = (c) => {
      const addr = c?.baseToken?.address || "";
      const sym = (c?.baseToken?.symbol || "").toUpperCase();
      if (!addr) return;
      const key = addr.length >= 32 ? addr : `GLOBAL_${sym || addr}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, c);
      } else {
        map.set(key, {
          ...existing,
          ...c,
          createdAt: c.createdAt || existing.createdAt || null,
          priceUsd: Number(c.priceUsd || 0) > 0 ? c.priceUsd : existing.priceUsd,
          priceChange: Number(c.priceUsd || 0) > 0 ? c.priceChange : existing.priceChange,
          isRoyalVerified: Boolean(c.isRoyalVerified || existing.isRoyalVerified),
          info: { imageUrl: c.info?.imageUrl || existing.info?.imageUrl || "" },
          sparkline: c.sparkline || existing.sparkline,
        });
      }
    };

    localListedPools.forEach((c) => upsert({ ...c, isLocalPool: true }));
    allCoins.forEach(upsert);
    return Array.from(map.values());
  }, [localListedPools, allCoins]);

  const pricedCoinsOnly = useMemo(
    () => baseCoins.filter((c) => Number(c.priceUsd || 0) > 0 && (isGenuine(c) || c.isRoyalVerified || c.isLocalPool)),
    [baseCoins]
  );

  const liveSolUsd = useMemo(() => {
    if (liveMap.SOL?.price > 0) return liveMap.SOL.price;
    const solObj = baseCoins.find((c) => (c.baseToken?.symbol || "").toUpperCase() === "SOL" && Number(c.priceUsd || 0) > 10);
    return solObj ? Number(solObj.priceUsd) : 0;
  }, [liveMap.SOL, baseCoins]);

  const getTrueMcap = useCallback(
    (c) => {
      const addr = c?.baseToken?.address || "";
      const tick = secondPriceMap[addr];
      if (tick && tick.mcap > 0) return Number(tick.mcap);
      return Number(c?.marketCap || c?.fdv || 0);
    },
    [secondPriceMap]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const watchSet = new Set(watchlist);

    if (q) {
      const localMatches = baseCoins.filter(
        (c) =>
          (c.baseToken?.name || "").toLowerCase().includes(q) ||
          (c.baseToken?.symbol || "").toLowerCase().includes(q) ||
          (c.baseToken?.address || "").toLowerCase().includes(q)
      );
      const merged = new Map();
      localMatches.forEach((c) => merged.set(c.baseToken?.address, c));
      remoteHits.forEach((c) => {
        if (c.baseToken?.address && !merged.has(c.baseToken.address)) {
          merged.set(c.baseToken.address, c);
        }
      });
      return Array.from(merged.values());
    }

    if (filter === "watchlist") {
      return baseCoins.filter((c) => watchSet.has(c.baseToken?.address));
    }

    const active = [];
    const inactive = [];
    for (let i = 0; i < baseCoins.length; i++) {
      const c = baseCoins[i];
      const priced = Number(c.priceUsd || 0) > 0;
      if (c.isRoyalVerified || c.isLocalPool || (priced && isGenuine(c))) {
        active.push(c);
      } else if (!priced) {
        inactive.push(c);
      } // priced but not genuine (market cap not backed by liquidity/trading): not listed
    }

    if (filter === "gainers") {
      // Real gainers only (genuine liquidity/trading, a real 24h figure), 1000%+ coins first
      return active
        .filter((c) => c.priceChange?.h24 != null && Number(c.priceChange.h24) > 0 && isGenuine(c))
        .sort((a, b) => Number(b.priceChange.h24) - Number(a.priceChange.h24));
    }

    if (filter === "trending") {
      active.sort((a, b) => {
        if (a.isRoyalVerified && !b.isRoyalVerified) return -1;
        if (!a.isRoyalVerified && b.isRoyalVerified) return 1;
        return Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0);
      });
    } else if (filter === "new") {
      active.sort((a, b) => {
        const ta = a.createdAt ? (typeof a.createdAt === "number" ? a.createdAt : Date.parse(a.createdAt)) : 0;
        const tb = b.createdAt ? (typeof b.createdAt === "number" ? b.createdAt : Date.parse(b.createdAt)) : 0;
        return tb - ta;
      });
    } else if (filter === "mcap") {
      active.sort((a, b) => getTrueMcap(b) - getTrueMcap(a));
    } else if (filter === "movers") {
      active.sort((a, b) => Math.abs(Number(b.priceChange?.h1 || 0)) - Math.abs(Number(a.priceChange?.h1 || 0)));
    }

    return [...active, ...inactive];
  }, [baseCoins, remoteHits, filter, query, watchlist, getTrueMcap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pageSlice = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  // 1-second REST sync + Sub-second Solana Mainnet WebSocket trade listener
  useEverySecondPrices(pageSlice, handleSecondTicks);
  useSolanaLiveTape(pageSlice, liveSolUsd, handleSecondTicks);

  const visible = useMemo(() => {
    const updated = pageSlice.map((c) => {
      const addr = c.baseToken?.address || "";
      const sym = (c.baseToken?.symbol || "").toUpperCase();

      const solTick = secondPriceMap[addr];
      if (solTick && solTick.priceUsd > 0) {
        const liveGrowth = computeLiveGrowthRates(
          addr,
          solTick.priceUsd,
          solTick.h24 ?? c.priceChange?.h24 ?? null,
          solTick.h1 ?? c.priceChange?.h1 ?? null
        );
        return {
          ...c,
          createdAt: solTick.createdAt || c.createdAt || null,
          info: { imageUrl: solTick.imageUrl || c.info?.imageUrl || "" },
          priceUsd: solTick.priceUsd,
          priceChange: {
            ...c.priceChange,
            h1: liveGrowth.h1,
            h24: liveGrowth.h24,
          },
          liquidity: solTick.liq ? { usd: solTick.liq } : c.liquidity,
          volume: solTick.vol != null ? { h24: Number(solTick.vol) } : c.volume,
          onCurve: solTick.onCurve ?? c.onCurve,
          marketCap: solTick.mcap > 0 ? solTick.mcap : c.marketCap,
        };
      }

      const tick = liveMap[sym];
      if (tick && addr.length < 32 && tick.price > 0) {
        return {
          ...c,
          priceUsd: tick.price,
          priceChange: { ...c.priceChange, h24: Number(tick.pct24.toFixed(2)) },
          volume: { h24: Math.round(tick.vol) },
        };
      }

      return c;
    });

    if (filter === "mcap") {
      updated.sort((a, b) => Number(b.marketCap || b.fdv || 0) - Number(a.marketCap || a.fdv || 0));
      return updated;
    }

    return updated;
  }, [pageSlice, secondPriceMap, liveMap, filter]);

  // Counted from the rows on screen, which carry the live prices
  const thousandCount = filter === "gainers" ? visible.filter((c) => Number(c.priceChange?.h24) >= 1000).length : 0;

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e12) return "$" + (val / 1e12).toFixed(2) + "T";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const isBusy = (loading && baseCoins.length === 0) || searchingRemote;

  return (
    <div className="space-y-3">
      <MarketPulseBar allCoins={pricedCoinsOnly} />
      <KingSpotlight allCoins={pricedCoinsOnly} onChart={onChart} />

      <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
          {FILTERS.map((f) => {
            const Icon = f.icon;
            const active = filter === f.id;
            const label = f.id === "watchlist" ? `Watchlist (${watchlist.length})` : f.label;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black whitespace-nowrap transition ${
                  active
                    ? "bg-emerald-500 text-black"
                    : "bg-[#040a07] border border-emerald-900/60 text-emerald-200/75 hover:text-white"
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onRefresh && onRefresh()}
            title="Refresh live markets"
            className="p-1.5 rounded-lg bg-[#040a07] border border-emerald-900/60 text-emerald-300 hover:text-white shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#040a07] border border-emerald-900/60 rounded-lg p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setView("grid")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold ${
                view === "grid" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"
              }`}
            >
              <LayoutGrid className="w-3 h-3" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold ${
                view === "table" ? "bg-emerald-500/20 text-emerald-300" : "text-gray-400"
              }`}
            >
              <List className="w-3 h-3" /> Terminal
            </button>
          </div>

          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-emerald-300/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search unlimited Solana & Pump.fun coins or CA..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] text-white outline-none"
            />
          </div>
        </div>
      </div>

      {isBusy ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-10 text-center text-xs text-emerald-300/70">
          {searchingRemote ? "Searching all Solana & global markets..." : "Syncing unlimited Solana & Pump.fun markets..."}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-8 text-center text-xs text-emerald-200/60">
          No coins matched your filter.
        </div>
      ) : (
        <div>
          {filter === "gainers" && !query.trim() && (
            <div className="mb-2 rounded-xl border border-orange-400/30 bg-gradient-to-r from-orange-500/10 to-emerald-500/10 px-3 py-2 text-[11px] text-emerald-100/80 flex flex-wrap items-center gap-x-2 gap-y-1">
              <Rocket className="w-3.5 h-3.5 text-orange-300" />
              <span className="font-black text-white">
                {thousandCount > 0 ? `${thousandCount} coin${thousandCount === 1 ? "" : "s"} up 1000%+ in 24h right now` : "No coin is up 1000%+ right now"}
              </span>
              <span className="text-emerald-200/60">
                · real prices only. Coins whose market cap isn't backed by liquidity or trading are hidden.
              </span>
            </div>
          )}
          {view === "grid" ? (
            <CoinGrid list={visible} formatMoney={formatMoney} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />
          ) : (
            <CoinTable
              list={visible}
              formatMoney={formatMoney}
              onChart={onChart}
              watchlist={watchlist}
              onToggleWatch={onToggleWatch}
              show1h={filter === "movers"}
            />
          )}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-[#08130e] border border-emerald-900/60 rounded-xl px-3 py-2 text-xs">
          <span className="text-emerald-200/70">
            Page <b className="text-white">{safePage}</b> of <b className="text-white">{totalPages}</b> ({filtered.length.toLocaleString("en-US")} coins)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded-lg bg-emerald-500 text-black font-black disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
