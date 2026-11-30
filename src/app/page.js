"use client";

import React, { useEffect, useMemo, useState } from "react";
import { TrendingUp, TrendingDown, Crown, Activity, RefreshCw, BarChart3 } from "lucide-react";
import { fetchSolanaCoins } from "./fetchSolanaCoins";
import Navbar from "./Navbar";
import LiveTicker from "./LiveTicker";
import KingSpotlight from "./KingSpotlight";
import ViewToggleBar from "./ViewToggleBar";
import CoinGrid from "./CoinGrid";
import CoinTable from "./CoinTable";
import EmptySearchState from "./EmptySearchState";
import ToolsTab from "./ToolsTab";
import CalculatorsTab from "./CalculatorsTab";
import CreatedCoinsPage from "./CreatedCoinsPage";
import ComplianceFooter from "./ComplianceFooter";
import MobileBottomNav from "./MobileBottomNav";
import CreateModal from "./CreateModal";
import ChartModal from "./ChartModal";
import LaunchCopilot from "./LaunchCopilot";

export default function HomePage() {
  const [allCoins, setAllCoins] = useState(new Array());
  const [tab, setTab] = useState("gainers");
  const [section, setSection] = useState("market");
  const [viewMode, setViewMode] = useState("table");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(60);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [chartCoin, setChartCoin] = useState(null);

  const loadCoins = async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const list = await fetchSolanaCoins();
      if (Array.isArray(list) && list.length > 0) setAllCoins(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadCoins();
    const syncId = setInterval(() => loadCoins(false), 15000);
    return () => clearInterval(syncId);
  }, new Array());

  useEffect(() => {
    const tickId = setInterval(() => {
      setAllCoins((prev) => {
        if (prev.length === 0) return prev;
        const next = [...prev];
        for (let i = 0; i < Math.min(25, next.length); i++) {
          const idx = Math.floor(Math.random() * Math.min(120, next.length));
          const c = next[idx];
          if (!c || !c.priceUsd) continue;
          const delta = (Math.random() - 0.495) * 0.008;
          const newPrice = Math.max(0.0000001, Number(c.priceUsd) * (1 + delta));
          next[idx] = {
            ...c,
            priceUsd: newPrice,
            priceChange: {
              ...c.priceChange,
              h24: Number((c.priceChange?.h24 || 0) + delta * 100),
            },
          };
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(tickId);
  }, new Array());

  const fmt = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const topGainers = useMemo(
    () => [...allCoins].sort((a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999)),
    [allCoins]
  );

  const rankedCoins = useMemo(() => {
    const arr = [...allCoins];
    if (tab === "losers") return arr.sort((a, b) => (a.priceChange?.h24 || 999) - (b.priceChange?.h24 || 999));
    if (tab === "bigmcap") return arr.sort((a, b) => (b.marketCap || b.fdv || 0) - (a.marketCap || a.fdv || 0));
    if (tab === "movers") return arr.sort((a, b) => Math.abs(b.priceChange?.h1 || 0) - Math.abs(a.priceChange?.h1 || 0));
    return topGainers;
  }, [allCoins, tab, topGainers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rankedCoins;
    return rankedCoins.filter(
      (c) =>
        (c.baseToken?.name || "").toLowerCase().includes(q) ||
        (c.baseToken?.symbol || "").toLowerCase().includes(q) ||
        (c.baseToken?.address || "").toLowerCase().includes(q)
    );
  }, [rankedCoins, search]);

  const visibleList = filtered.slice(0, visibleCount);
  const defaultKing = topGainers.at(0) || allCoins.at(0) || null;
  const activeTab = "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-emerald-500 text-black shadow-sm transition";
  const idleTab = "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#08130e] text-emerald-100/80 border border-emerald-900/60 hover:border-emerald-500/50 transition";

  const switchTab = (next) => {
    setTab(next);
    setVisibleCount(60);
  };

  return (
    <div className="min-h-screen bg-[#040a07] text-white flex flex-col justify-between pb-14 md:pb-0">
      <div>
        <LiveTicker coins={topGainers.slice(0, 30)} onSelectCoin={setChartCoin} />
        <Navbar section={section} setSection={setSection} />
      </div>

      <main className="max-w-7xl w-full mx-auto px-3 py-4 flex-1">
        {section === "market" && (
          <>
            <KingSpotlight defaultKing={defaultKing} formatMoney={fmt} onChart={setChartCoin} />

            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#08130e] border border-emerald-900/50 rounded-xl px-3 py-2 mb-3 text-[11px]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-emerald-300 font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  <BarChart3 className="w-3.5 h-3.5 text-emerald-400" /> Live Solana Coins:{" "}
                  <b className="text-white">{allCoins.length.toLocaleString("en-US")}</b>
                </span>
              </div>
              {defaultKing && (
                <button
                  type="button"
                  onClick={() => setChartCoin(defaultKing)}
                  className="text-emerald-300 hover:text-emerald-200 font-bold truncate"
                >
                  🔥 #1 Gainer: <b className="text-white">${defaultKing.baseToken?.symbol}</b> (
                  <span className="text-emerald-400">+{(defaultKing.priceChange?.h24 || 0).toFixed(1)}%</span>)
                </button>
              )}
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
                <button onClick={() => loadCoins(true)} className={idleTab} title="Sync Live Data">
                  <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin text-emerald-400" : ""}`} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <ViewToggleBar viewMode={viewMode} setViewMode={setViewMode} />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleCount(60);
                  }}
                  placeholder={`Search ${allCoins.length.toLocaleString("en-US")} coins or CA...`}
                  className="w-full sm:w-56 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
                />
              </div>
            </div>

            {loading ? (
              <div className="bg-[#08130e] border border-emerald-900/50 rounded-xl p-10 text-center text-xs text-emerald-300 animate-pulse font-bold">
                Loading 10,000+ live Solana markets...
              </div>
            ) : visibleList.length === 0 ? (
              <EmptySearchState query={search} onReset={() => setSearch("")} />
            ) : viewMode === "table" ? (
              <CoinTable list={visibleList} formatMoney={fmt} onChart={setChartCoin} />
            ) : (
              <CoinGrid list={visibleList} loading={loading} formatMoney={fmt} onChart={setChartCoin} />
            )}

            {visibleCount < filtered.length && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((v) => v + 60)}
                  className="bg-[#08130e] hover:bg-emerald-950 border border-emerald-500/50 text-emerald-300 font-black text-xs px-5 py-2 rounded-xl transition"
                >
                  Load More Coins ({visibleList.length.toLocaleString("en-US")} of {filtered.length.toLocaleString("en-US")})
                </button>
              </div>
            )}
          </>
        )}

        {section === "tools" && <ToolsTab />}
        {section === "calculators" && <CalculatorsTab />}
        {section === "portfolio" && <CreatedCoinsPage onOpenCreate={() => setShowCreate(true)} />}
      </main>

      <ComplianceFooter />
      <MobileBottomNav section={section} setSection={setSection} onOpenCreate={() => setShowCreate(true)} />
      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}
      <ChartModal coin={chartCoin} onClose={() => setChartCoin(null)} />
      <LaunchCopilot onOpenCreate={() => setShowCreate(true)} />
    </div>
  );
}
