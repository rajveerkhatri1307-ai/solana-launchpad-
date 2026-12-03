"use client";

import React, { useEffect, useMemo, useState } from "react";
import { fetchSolanaCoins } from "./fetchSolanaCoins";
import Navbar from "./Navbar";
import LiveTicker from "./LiveTicker";
import HeroBanner from "./HeroBanner";
import MarketTerminal from "./MarketTerminal";
import CalloutsPage from "./CalloutsPage";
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
  const [streamPage, setStreamPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [section, setSection] = useState("market");
  const [watchlist, setWatchlist] = useState(new Array());
  const [alerts, setAlerts] = useState(new Array());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [chartCoin, setChartCoin] = useState(null);

  useEffect(() => {
    try {
      const w = JSON.parse(localStorage.getItem("pumproyal_watchlist") || "[]");
      if (Array.isArray(w)) setWatchlist(w);
      const a = JSON.parse(localStorage.getItem("pumproyal_alerts") || "[]");
      if (Array.isArray(a)) setAlerts(a);
    } catch {}
  }, new Array());

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [section]);

  const saveList = (key, setter, fn) => {
    setter((prev) => {
      const next = fn(prev);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleWatch = (addr) => saveList("pumproyal_watchlist", setWatchlist, (p) => (p.includes(addr) ? p.filter((x) => x !== addr) : [...p, addr]));
  const addAlert = (item) => saveList("pumproyal_alerts", setAlerts, (p) => [item, ...p]);
  const deleteAlert = (id) => saveList("pumproyal_alerts", setAlerts, (p) => p.filter((a) => a.id !== id));

  const mergeCoins = (existing, incoming) => {
    const map = new Map();
    existing.forEach((c) => {
      const k = c.baseToken?.address;
      if (k) map.set(k, c);
    });
    incoming.forEach((c) => {
      const k = c.baseToken?.address;
      if (k) map.set(k, c);
    });
    return Array.from(map.values());
  };

  const loadCoins = async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const list = await fetchSolanaCoins(1);
      if (Array.isArray(list) && list.length > 0) {
        setAllCoins((prev) => {
          const merged = prev.length > 0 ? mergeCoins(prev, list) : list;
          setAlerts((oldAlerts) =>
            oldAlerts.map((a) => {
              const c = merged.find((x) => x.baseToken?.address === a.addr);
              if (!c) return a;
              const hit = a.direction === "above" ? Number(c.priceUsd || 0) >= a.target : Number(c.priceUsd || 0) <= a.target;
              return hit ? { ...a, triggered: true } : a;
            })
          );
          return merged;
        });
      }
    } catch {} finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadMoreCoins = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = streamPage + 1;
      const more = await fetchSolanaCoins(nextPage);
      if (Array.isArray(more) && more.length > 0) {
        setAllCoins((prev) => mergeCoins(prev, more));
        setStreamPage(nextPage);
      }
    } catch {} finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadCoins();
    const id = setInterval(() => {
      if (!showCreate && !chartCoin && document.visibilityState === "visible") loadCoins(false);
    }, 30000);
    return () => clearInterval(id);
  }, [showCreate, chartCoin]);

  const hotCoins = useMemo(() => [...allCoins].sort((a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999)).slice(0, 12), [allCoins]);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-transparent text-white flex flex-col justify-between pb-16 md:pb-0">
      <div>
        <LiveTicker coins={hotCoins} onSelectCoin={setChartCoin} />
        <Navbar section={section} setSection={setSection} />
      </div>

      <main className="max-w-7xl w-full mx-auto px-3 py-3 flex-1">
        {section === "market" && (
          <>
            <HeroBanner onOpenCreate={() => setShowCreate(true)} totalCoins={allCoins.length} />
            <MarketTerminal
              allCoins={allCoins}
              loading={loading}
              refreshing={refreshing}
              onRefresh={() => loadCoins(true)}
              onLoadMore={loadMoreCoins}
              loadingMore={loadingMore}
              onChart={setChartCoin}
              watchlist={watchlist}
              onToggleWatch={toggleWatch}
            />
          </>
        )}
        {section === "callouts" && <CalloutsPage allCoins={allCoins} onChart={setChartCoin} />}
        {section === "tools" && <ToolsTab />}
        {section === "calculators" && <CalculatorsTab />}
        {section === "portfolio" && <CreatedCoinsPage onOpenCreate={() => setShowCreate(true)} />}
      </main>

      <ComplianceFooter />
      <MobileBottomNav section={section} setSection={setSection} onOpenCreate={() => setShowCreate(true)} />
      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}
      <ChartModal
        coin={chartCoin}
        onClose={() => setChartCoin(null)}
        watchlist={watchlist}
        onToggleWatch={toggleWatch}
        alerts={alerts}
        onAddAlert={addAlert}
        onDeleteAlert={deleteAlert}
      />
      <LaunchCopilot onOpenCreate={() => setShowCreate(true)} />
    </div>
  );
}
