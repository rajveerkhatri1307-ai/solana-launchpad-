"use client";

import React, { useDeferredValue, useMemo, useState } from "react";
import { TrendingUp, TrendingDown, Crown, Activity, RefreshCw, Star, ChevronLeft, ChevronRight, HelpCircle, PieChart, Bell } from "lucide-react";
import MarketPulseBar from "./MarketPulseBar";
import KingSpotlight from "./KingSpotlight";
import ViewToggleBar from "./ViewToggleBar";
import CoinGrid from "./CoinGrid";
import CoinTable from "./CoinTable";
import EmptySearchState from "./EmptySearchState";

const PAGE_SIZE = 100;

export default function MarketTerminal({
  allCoins,
  loading,
  refreshing,
  onRefresh,
  onChart,
  watchlist,
  onToggleWatch,
  triggeredCount,
  onOpenAlerts,
  onOpenTok,
  onOpenHow,
}) {
  const [tab, setTab] = useState("gainers");
  const [viewMode, setViewMode] = useState("table");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);

  const fmt = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const topGainers = useMemo(
    () => [...allCoins].sort((a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999)),
    [allCoins]
  );

  const rankedCoins = useMemo(() => {
    const arr = [...allCoins];
    if (tab === "watchlist") return arr.filter((c) => watchlist.includes(c.baseToken?.address));
    if (tab === "losers") return arr.sort((a, b) => (a.priceChange?.h24 || 999) - (b.priceChange?.h24 || 999));
    if (tab === "bigmcap") return arr.sort((a, b) => (b.marketCap || b.fdv || 0) - (a.marketCap || a.fdv || 0));
    if (tab === "movers") return arr.sort((a, b) => Math.abs(b.priceChange?.h1 || 0) - Math.abs(a.priceChange?.h1 || 0));
    return topGainers;
  }, [allCoins, tab, topGainers, watchlist]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return rankedCoins;
    return rankedCoins.filter(
      (c) =>
        (c.baseToken?.name || "").toLowerCase().includes(q) ||
        (c.baseToken?.symbol || "").toLowerCase().includes(q) ||
        (c.baseToken?.address || "").toLowerCase().includes(q)
    );
  }, [rankedCoins, deferredSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleList = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const defaultKing = topGainers.at(0) || allCoins.at(0) || null;

  const activeTab = "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-emerald-500 text-black";
  const idleTab = "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#08130e] text-emerald-100/80 border border-emerald-900/60";

  const switchTab = (next) => {
    setTab(next);
    setPage(1);
  };

  return (
    <>
      <MarketPulseBar allCoins={allCoins} onSelectCoin={onChart} />
      <KingSpotlight defaultKing={defaultKing} formatMoney={fmt} onChart={onChart} />

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#08130e] border border-emerald-900/50 rounded-xl px-3 py-2 mb-3 text-[11px]">
        <span className="text-emerald-300 font-bold">
          Live Markets: <b className="text-white">{allCoins.length}</b>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={onOpenAlerts} className="inline-flex items-center gap-1 bg-[#040a07] border border-emerald-700/60 text-emerald-300 font-bold px-2.5 py-1 rounded-lg">
            <Bell className="w-3 h-3" /> Alerts{triggeredCount > 0 ? ` (${triggeredCount}!)` : ""}
          </button>
          <button type="button" onClick={onOpenTok} className="inline-flex items-center gap-1 bg-[#040a07] border border-emerald-700/60 text-emerald-300 font-bold px-2.5 py-1 rounded-lg">
            <PieChart className="w-3 h-3" /> Tokenomics
          </button>
          <button type="button" onClick={onOpenHow} className="inline-flex items-center gap-1 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-black px-2.5 py-1 rounded-lg">
            <HelpCircle className="w-3 h-3" /> Guide
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => switchTab("gainers")} className={tab === "gainers" ? activeTab : idleTab}>
            <TrendingUp className="w-3 h-3" /> Top Gainers
          </button>
          <button onClick={() => switchTab("losers")} className={tab === "losers" ? activeTab : idleTab}>
            <TrendingDown className="w-3 h-3" /> Top Losers
          </button>
          <button onClick={() => switchTab("bigmcap")} className={tab === "bigmcap" ? activeTab : idleTab}>
            <Crown className="w-3 h-3" /> Big Market Cap
          </button>
          <button onClick={() => switchTab("movers")} className={tab === "movers" ? activeTab : idleTab}>
            <Activity className="w-3 h-3" /> Movers (1H)
          </button>
          <button onClick={() => switchTab("watchlist")} className={tab === "watchlist" ? activeTab : idleTab}>
            <Star className="w-3 h-3" /> Watchlist ({watchlist.length})
          </button>
          <button onClick={onRefresh} className={idleTab} title="Refresh">
            <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin text-emerald-400" : ""}`} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ViewToggleBar viewMode={viewMode} setViewMode={setViewMode} />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search coin or CA..."
            className="w-full sm:w-56 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-[#08130e] border border-emerald-900/50 rounded-xl p-8 text-center text-xs text-emerald-300 font-bold">
          Loading live markets...
        </div>
      ) : visibleList.length === 0 ? (
        <EmptySearchState query={tab === "watchlist" ? "Watchlist (click ⭐ on any coin)" : search} onReset={() => { setSearch(""); setTab("gainers"); }} />
      ) : viewMode === "table" ? (
        <CoinTable list={visibleList} formatMoney={fmt} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />
      ) : (
        <CoinGrid list={visibleList} loading={loading} formatMoney={fmt} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between bg-[#08130e] border border-emerald-900/50 rounded-xl px-3 py-2 text-xs">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0 }); }}
            className="inline-flex items-center gap-1 bg-[#040a07] border border-emerald-800/60 px-3 py-1.5 rounded-lg font-bold text-emerald-300 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          <span className="text-emerald-200/70 font-bold">
            Page <b className="text-white">{safePage}</b> of <b className="text-white">{totalPages}</b>
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => { setPage((p) => Math.min(totalPages, p + 1)); window.scrollTo({ top: 0 }); }}
            className="inline-flex items-center gap-1 bg-[#040a07] border border-emerald-800/60 px-3 py-1.5 rounded-lg font-bold text-emerald-300 disabled:opacity-40"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
