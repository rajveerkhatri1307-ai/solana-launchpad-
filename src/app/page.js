"use client";

import React, { useEffect, useMemo, useState } from "react";
import { fetchSolanaCoins } from "./fetchSolanaCoins";
import Navbar from "./Navbar";
import LiveTicker from "./LiveTicker";
import HeroBanner from "./HeroBanner";
import HomeHubPage from "./HomeHubPage";
import MarketTerminal from "./MarketTerminal";
import MeteoraPoolPage from "./MeteoraPoolPage";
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
  const [allCoins, setAllCoins] = useState([]);
  const [section, setSection] = useState("market");
  const [watchlist, setWatchlist] = useState([]);
  const [alerts, setAlerts] = useState([]);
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
  }, []);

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

  const loadCoins = async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const list = await fetchSolanaCoins(1);
      if (Array.isArray(list) && list.length > 0) {
        const sliced = list.slice(0, 10000);
        setAllCoins(sliced);
        setAlerts((prev) =>
          prev.map((a) => {
            const c = sliced.find((x) => x.baseToken?.address === a.addr);
            if (!c) return a;
            const hit = a.direction === "above" ? Number(c.priceUsd || 0) >= a.target : Number(c.priceUsd || 0) <= a.target;
            return hit ? { ...a, triggered: true } : a;
          })
        );
      }
    } catch {} finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadCoins();
    const id = setInterval(() => {
      if (!showCreate && !chartCoin && document.visibilityState === "visible") loadCoins(false);
    }, 8000);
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
        {(section === "home" || section === "market") && (
          <HeroBanner onOpenCreate={() => setShowCreate(true)} totalCoins={allCoins.length} />
        )}

        {section === "market" && (
          <MarketTerminal
            allCoins={allCoins}
            loading={loading}
            refreshing={refreshing}
            onRefresh={() => loadCoins(true)}
            onChart={setChartCoin}
            watchlist={watchlist}
            onToggleWatch={toggleWatch}
          />
        )}

        {section === "home" && (
          <HomeHubPage
            allCoins={allCoins}
            onChart={setChartCoin}
            onGoToTable={() => setSection("market")}
          />
        )}

        {section === "pool" && (
          <MeteoraPoolPage
            onOpenCreate={() => setShowCreate(true)}
            onChart={setChartCoin}
          />
        )}

        {section === "callouts" && <CalloutsPage allCoins={allCoins} onChart={setChartCoin} />}
        {section === "tools" && <ToolsTab />}
        {section === "calculators" && <CalculatorsTab />}
        {section === "portfolio" && (
          <CreatedCoinsPage
            onOpenCreate={() => setShowCreate(true)}
            onOpenPool={() => setSection("pool")}
            onChart={setChartCoin}
          />
        )}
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
