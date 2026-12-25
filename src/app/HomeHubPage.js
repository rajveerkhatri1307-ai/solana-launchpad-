"use client";
import { withLiveQuote, useLiveQuotesVersion } from "./liveQuotes";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";

import React, { useEffect, useMemo, useState } from "react";
import { BarChart2, FlaskConical, Brain, Radar } from "lucide-react";
import KingSpotlight from "./KingSpotlight";
import HubTicker from "./HubTicker";
import HubMarket from "./hub/HubMarket";
import { lazyPart } from "./lazyPart";
import { isOtherCurve } from "./curveDex";
import { oddQuote } from "./feedTruth";
import { useSafeCoins } from "./coinSafety";

const Opening = () => <div className="min-h-[360px] flex items-center justify-center text-[12px] font-bold text-emerald-200/45">Opening…</div>;
const HubChartLab = lazyPart(() => import("./HubChartLab"), Opening);
const HubAnalyst = lazyPart(() => import("./HubAnalyst"), Opening);
const HubRadar = lazyPart(() => import("./hub/HubRadar"), Opening);

// The Pro Hub's four parts; only the open one is drawn (keeps the page light)
const HUB_TABS = [
  { id: "market", label: "Market", icon: BarChart2, note: "Overview, chart wall, scanner, flows" },
  { id: "lab", label: "Chart Lab", icon: FlaskConical, note: "Tell the chart what to do" },
  { id: "ai", label: "AI Analyst", icon: Brain, note: "Price outlook, buy/sell plan, SIP tester" },
  { id: "radar", label: "Radar", icon: Radar, note: "Big trades, money flow, fees, right now" },
];
const HUB_TAB_KEY = "pr_hub_tab";

export default function HomeHubPage({ allCoins = [], onChart, watchlist, alerts, onAddAlert, onDeleteAlert }) {
  const [hubTab, setHubTabState] = useState("market");
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("hub");
      const w = window.__prOpenLab;
      const saved = w && Date.now() - w.at < 15000 ? "lab" : q || localStorage.getItem(HUB_TAB_KEY);
      if (HUB_TABS.some((t) => t.id === saved)) setHubTabState(saved);
    } catch {}
  }, []);
  // "View on Chart Lab" on a coin's page
  useEffect(() => {
    const toLab = () => setHubTabState("lab");
    const toTab = (e) => HUB_TABS.some((t) => t.id === e.detail) && setHubTabState(e.detail);
    window.addEventListener("pr:lab", toLab);
    window.addEventListener("pr:hubtab", toTab);
    return () => (window.removeEventListener("pr:lab", toLab), window.removeEventListener("pr:hubtab", toTab));
  }, []);
  const setHubTab = (id) => {
    setHubTabState(id);
    try {
      localStorage.setItem(HUB_TAB_KEY, id);
    } catch {}
  };
  const [hubCoins, setHubCoins] = useState([]);

  const syncHubFeeds = async () => {
    try {
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
      const gtHeaders = { Accept: "application/json;version=20230302" };
      const [trendRes, newRes] = await Promise.allSettled([
        gtQueue(`${gtOrigin}/trending_pools?include=base_token&page=1`, GT_PRIORITY.NORMAL),
        gtQueue(`${gtOrigin}/new_pools?include=base_token&page=1`, GT_PRIORITY.NORMAL),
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
          const liq = isOtherCurve(pool.relationships?.dex?.data?.id) ? null : Number(attr.reserve_in_usd || 0);
          if (!mint || mint.length < 32 || !price || liq < 500 || map.has(mint) || oddQuote(pool)) return;
          const meta = metaMap.get(baseId);
          const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
          map.set(mint, {
            pairAddress: attr.address || mint,
            createdAt: attr.pool_created_at || null,
            isFresh: idx === 1,
            baseToken: { address: mint, name: (meta?.name || sym).slice(0, 24), symbol: sym.slice(0, 10) },
            info: { imageUrl: meta?.image_url || "" },
            priceUsd: price,
            // the source's own figures; a missing one stays null ("—"), never 0
            priceChange: {
              m5: attr.price_change_percentage?.m5 == null ? null : Number(attr.price_change_percentage.m5),
              h1: attr.price_change_percentage?.h1 == null ? null : Number(attr.price_change_percentage.h1),
              h6: attr.price_change_percentage?.h6 == null ? null : Number(attr.price_change_percentage.h6),
              h24: attr.price_change_percentage?.h24 == null ? null : Number(attr.price_change_percentage.h24),
            },
            volume: { h24: attr.volume_usd?.h24 == null ? null : Number(attr.volume_usd.h24), h1: attr.volume_usd?.h1 == null ? null : Number(attr.volume_usd.h1) },
            liquidity: { usd: liq },
            txns: attr.transactions || undefined,
            marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0) || null,
            onCurve: pool.relationships?.dex?.data?.id === "pump-fun" || isOtherCurve(pool.relationships?.dex?.data?.id),
          });
        });
      });

      if (map.size > 0) setHubCoins(Array.from(map.values()));
    } catch {}
  };

  useEffect(() => {
    syncHubFeeds();
    const id = setInterval(() => document.visibilityState === "visible" && syncHubFeeds(), 90000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // coins from the extra feed pass the same scam check as every other list before they are shown
  const safeHub = useSafeCoins(hubCoins);
  const quotesVersion = useLiveQuotesVersion();
  const mergedCoins = useMemo(() => {
    const map = new Map();
    [...allCoins, ...safeHub].forEach((c) => {
      const addr = c?.baseToken?.address;
      if (addr && !map.has(addr)) map.set(addr, withLiveQuote(c));
    });
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCoins, safeHub, quotesVersion]);

  return (
    <div className="space-y-3 text-xs">
      <HubTicker coins={mergedCoins} onChart={onChart} />
      <KingSpotlight allCoins={mergedCoins} onChart={onChart} />

      {/* Market · Chart Lab · AI Analyst · Radar */}
      <div role="tablist" className="grid grid-cols-4 gap-1 sm:gap-1.5 p-1.5 bg-[#08130e] border border-emerald-900/60 rounded-2xl shadow-xl">
        {HUB_TABS.map((t) => {
          const on = hubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setHubTab(t.id)}
              className={`flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2 rounded-xl px-1 sm:px-2 xl:px-4 py-2 sm:py-3 transition ${on ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20" : "text-emerald-200/75 hover:text-white hover:bg-emerald-500/10"}`}
            >
              <t.icon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span className="text-center sm:text-left min-w-0">
                <span className="block font-black text-[11px] sm:text-sm whitespace-nowrap">{t.label}</span>
                <span className={`hidden md:block text-[10.5px] font-bold truncate ${on ? "text-black/65" : "text-emerald-200/45"}`}>{t.note}</span>
              </span>
            </button>
          );
        })}
      </div>

      {hubTab === "lab" && <HubChartLab coins={mergedCoins} onChart={onChart} onAddAlert={onAddAlert} />}

      {hubTab === "ai" && <HubAnalyst onChart={onChart} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />}

      {hubTab === "radar" && <HubRadar onChart={onChart} />}

      {hubTab === "market" && <HubMarket coins={mergedCoins} watchlist={watchlist} onChart={onChart} onAnalyst={() => setHubTab("ai")} />}
    </div>
  );
}
