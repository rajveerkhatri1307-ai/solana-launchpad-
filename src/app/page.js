"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchSolanaCoins } from "./fetchSolanaCoins";
import Navbar from "./Navbar";
import LiveTicker from "./LiveTicker";
import HeroBanner from "./HeroBanner";
import HomeHubPage from "./HomeHubPage";
import MarketTerminal from "./MarketTerminal";
import MeteoraPoolPage from "./MeteoraPoolPage";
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

  // Persistent master map so coins, logos & mega-gainers NEVER disappear during background refreshes
  const masterCoinsRef = useRef(new Map());
  const isFetchingRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const fallbackCopy = (text) => {
      try {
        const ta = document.createElement("textarea");
        ta.value = String(text ?? "");
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.left = "-9999px";
        ta.style.fontSize = "16px";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    };

    try {
      const origWrite = navigator.clipboard?.writeText?.bind(navigator.clipboard);
      const safeWrite = async (text) => {
        if (origWrite) {
          try {
            await origWrite(text);
            return;
          } catch {}
        }
        fallbackCopy(text);
      };

      if (!navigator.clipboard) {
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: safeWrite },
          configurable: true,
        });
      } else {
        try {
          navigator.clipboard.writeText = safeWrite;
        } catch {
          Object.defineProperty(navigator, "clipboard", {
            value: { ...navigator.clipboard, writeText: safeWrite },
            configurable: true,
          });
        }
      }
    } catch {}
  }, []);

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

  const loadCoins = useCallback(async (manual = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (manual) setRefreshing(true);

    try {
      const list = await fetchSolanaCoins(1);
      if (Array.isArray(list) && list.length > 0) {
        const map = masterCoinsRef.current;

        for (const c of list) {
          const addr = c?.baseToken?.address || "";
          const sym = (c?.baseToken?.symbol || "").toUpperCase();
          if (!addr) continue;
          const key = addr.length >= 32 ? addr : `GLOBAL_${sym || addr}`;
          const prev = map.get(key);

          if (!prev) {
            map.set(key, c);
          } else {
            // Merge without ever losing existing logo, sparkline, age, or live stats
            const hasNewPrice = Number(c.priceUsd || 0) > 0;
            map.set(key, {
              ...prev,
              ...c,
              createdAt: c.createdAt || prev.createdAt || null,
              priceUsd: hasNewPrice ? c.priceUsd : prev.priceUsd,
              priceChange: hasNewPrice ? c.priceChange : prev.priceChange,
              volume: hasNewPrice && Number(c.volume?.h24 || 0) > 0 ? c.volume : prev.volume,
              liquidity: hasNewPrice && Number(c.liquidity?.usd || 0) > 0 ? c.liquidity : prev.liquidity,
              marketCap: hasNewPrice && Number(c.marketCap || 0) > 0 ? c.marketCap : prev.marketCap,
              sparkline: (Array.isArray(c.sparkline) && c.sparkline.length > 2) ? c.sparkline : prev.sparkline,
              info: {
                imageUrl: c.info?.imageUrl || prev.info?.imageUrl || "",
              },
            });
          }
        }

        const mergedArr = Array.from(map.values()).slice(0, 120000);
        setAllCoins(mergedArr);

        setAlerts((prev) =>
          prev.map((a) => {
            const c = map.get(a.addr);
            if (!c) return a;
            const hit = a.direction === "above" ? Number(c.priceUsd || 0) >= a.target : Number(c.priceUsd || 0) <= a.target;
            return hit ? { ...a, triggered: true } : a;
          })
        );
      }
    } catch {} finally {
      isFetchingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadCoins(false);
    // Refresh full list gently every 45s while 1-second price stream updates prices smoothly
    const id = setInterval(() => {
      if (!showCreate && !chartCoin && document.visibilityState === "visible") {
        loadCoins(false);
      }
    }, 45000);
    return () => clearInterval(id);
  }, [loadCoins, showCreate, chartCoin]);

  const hotCoins = useMemo(
    () =>
      [...allCoins]
        .filter((c) => Number(c.priceUsd || 0) > 0)
        .sort((a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999))
        .slice(0, 12),
    [allCoins]
  );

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

        {section === "tools" && <ToolsTab />}
        {section === "calculators" && <CalculatorsTab />}
        {section === "portfolio" && (
          <CreatedCoinsPage
            onOpenCreate={() => setShowCreate(true)}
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
      <LaunchCopilot onOpenCreate={() => setShowCreate(true)} allCoins={allCoins} />
    </div>
  );
}
