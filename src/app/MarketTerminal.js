"use client";

import React, { useMemo, useState } from "react";
import { RefreshCw, Search, LayoutGrid, List, Star, Flame, TrendingDown, Crown, Zap, PlusCircle } from "lucide-react";
import MarketPulseBar from "./MarketPulseBar";
import KingSpotlight from "./KingSpotlight";
import CoinTable from "./CoinTable";
import CoinGrid from "./CoinGrid";

const FILTERS = [
  { id: "gainers", label: "Top Gainers", icon: Flame },
  { id: "losers", label: "Top Losers", icon: TrendingDown },
  { id: "mcap", label: "Big Market Cap", icon: Crown },
  { id: "movers", label: "Movers (1H)", icon: Zap },
  { id: "watchlist", label: "Watchlist", icon: Star },
];

export default function MarketTerminal({
  allCoins,
  loading,
  refreshing,
  onRefresh,
  onLoadMore,
  loadingMore = false,
  onChart,
  watchlist = new Array(),
  onToggleWatch,
}) {
  const [filter, setFilter] = useState("gainers");
  const [view, setView] = useState("table");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const perPage = 100;

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e12) return "$" + (val / 1e12).toFixed(2) + "T";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const watchSet = new Set(watchlist);
    let list = [...allCoins];

    if (q) {
      list = list.filter(
        (c) =>
          (c.baseToken?.name || "").toLowerCase().includes(q) ||
          (c.baseToken?.symbol || "").toLowerCase().includes(q) ||
          (c.baseToken?.address || "").toLowerCase().includes(q)
      );
    }

    if (filter === "watchlist") {
      list = list.filter((c) => watchSet.has(c.baseToken?.address));
    } else if (filter === "gainers") {
      list.sort((a, b) => Number(b.priceChange?.h24 || -999) - Number(a.priceChange?.h24 || -999));
    } else if (filter === "losers") {
      list.sort((a, b) => Number(a.priceChange?.h24 || 999) - Number(b.priceChange?.h24 || 999));
    } else if (filter === "mcap") {
      list.sort((a, b) => Number(b.marketCap || b.fdv || 0) - Number(a.marketCap || a.fdv || 0));
    } else if (filter === "movers") {
      list.sort((a, b) => Math.abs(Number(b.priceChange?.h1 || 0)) - Math.abs(Number(a.priceChange?.h1 || 0)));
    }

    return list;
  }, [allCoins, filter, query, watchlist]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  return (
    <div className="space-y-3">
      <MarketPulseBar allCoins={allCoins} />
      <KingSpotlight allCoins={allCoins} onChart={onChart} />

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
            onClick={onRefresh}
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

          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-emerald-300/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search coin or CA..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] text-white outline-none"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-10 text-center text-xs text-emerald-300/70">
          Syncing live Pump.fun, Solana &amp; global markets...
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-8 text-center text-xs text-emerald-200/60">
          No coins matched your filter.
        </div>
      ) : view === "grid" ? (
        <CoinGrid list={visible} formatMoney={formatMoney} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />
      ) : (
        <CoinTable list={visible} formatMoney={formatMoney} onChart={onChart} watchlist={watchlist} onToggleWatch={onToggleWatch} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#08130e] border border-emerald-900/60 rounded-xl px-3 py-2.5 text-xs">
        <span className="text-emerald-200/70">
          Page <b className="text-white">{safePage}</b> of <b className="text-white">{totalPages}</b> ({filtered.length.toLocaleString("en-US")} live coins)
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {onLoadMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 font-black disabled:opacity-40 transition"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{loadingMore ? "Streaming..." : "Stream More Live Pump.fun Coins"}</span>
            </button>
          )}
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
