"use client";
import { withLiveQuote, useLiveQuotesVersion } from "./liveQuotes";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";

import React, { useEffect, useMemo, useState } from "react";
import { Flame, BarChart2, ArrowUpRight, RefreshCw, Radio, FlaskConical, Brain, TrendingUp } from "lucide-react";
import KingSpotlight from "./KingSpotlight";
import SolanaDexEmbedChart from "./SolanaDexEmbedChart";
import CryptoHeatmapAndCompare from "./CryptoHeatmapAndCompare";
import MarketPulse from "./MarketPulse";
import TradingViewScreener from "./TradingViewScreener";
import { formatExactPrice } from "./chartHelpers";
import HubCallouts from "./HubCallouts";
import HubOrderFlow from "./HubOrderFlow";
import HubLeaders from "./HubLeaders";
import HubWhales from "./HubWhales";
import HubLaunchAge from "./HubLaunchAge";
import HubTicker from "./HubTicker";
import HubMultiChart from "./HubMultiChart";
import MarketBreadth from "./MarketBreadth";
import HubMomentumMatrix from "./HubMomentumMatrix";
import HubDexShare from "./HubDexShare";
import HubScanners from "./HubScanners";
import HubChartLab from "./HubChartLab";
import HubAnalyst from "./HubAnalyst";
import dynamic from "next/dynamic";
const HubFutures = dynamic(() => import("./HubFutures"), { ssr: false, loading: () => <p className="text-xs text-emerald-200/50 p-4">Loading futures…</p> });
import { InteractiveMiniSparkline } from "./CoinTable";
import { storedSparks, rememberSparks } from "./sparkStore";
import { isGenuine } from "./coinQuality";

// Real 24h lines for the hub's cards, from the server's shared sparkline cache
function useHubSparks(coins) {
  // lines saved in this browser show at once; the server's fresh ones replace them
  const [sparks, setSparks] = useState(() => storedSparks());
  const key = coins.map((c) => c.baseToken.address).join(",");
  useEffect(() => {
    if (!key) return;
    let dead = false;
    const load = async () => {
      try {
        const items = coins.map((c) => ({ addr: c.baseToken.address, sym: c.baseToken.symbol || "", pair: c.pairAddress || "" }));
        const r = await fetch("/api/sparklines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
        const j = r.ok ? await r.json() : null;
        if (!dead && j?.sparks) {
          setSparks((p) => ({ ...p, ...j.sparks }));
          rememberSparks(j.sparks);
        }
      } catch {}
    };
    load();
    const id = setInterval(load, 60000);
    return () => {
      dead = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return sparks;
}

// The card's real 24h line fills the card's full width.
function CardSpark({ pts }) {
  const box = React.useRef(null);
  const [w, setW] = React.useState(0);
  React.useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const h = 66;
  const ok = Array.isArray(pts) && pts.length >= 2;
  return (
    <div ref={box} className="w-full" style={{ height: h }}>
      {!ok || w < 40 ? (
        <div className="h-full rounded bg-emerald-950/30 spark-shimmer" />
      ) : (
        <InteractiveMiniSparkline w={w} h={h} points={pts.map((p) => p[1])} times={pts.map((p) => p[0])} up={pts.at(-1)[1] >= pts[0][1]} />
      )}
    </div>
  );
}

// The Pro Hub's three parts; only the open one is drawn (keeps the page light)
const HUB_TABS = [
  { id: "market", label: "Market", icon: BarChart2, note: "Moonshots, scanners, flows, charts" },
  { id: "callouts", label: "Callouts", icon: Radio, note: "Live alpha calls from real trading" },
  { id: "lab", label: "Chart Lab", icon: FlaskConical, note: "Search any coin, analyse its chart" },
  { id: "ai", label: "AI Analyst", icon: Brain, note: "Years of data → a buy/sell plan" },
  { id: "futures", label: "Futures", icon: TrendingUp, note: "Long or short with leverage" },
];
const HUB_TAB_KEY = "pr_hub_tab";

export default function HomeHubPage({ allCoins = [], onChart, onGoToTable }) {
  const [hubTab, setHubTabState] = useState("market");
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("hub");
      const saved = q || localStorage.getItem(HUB_TAB_KEY);
      if (HUB_TABS.some((t) => t.id === saved)) setHubTabState(saved);
    } catch {}
  }, []);
  const setHubTab = (id) => {
    setHubTabState(id);
    try {
      localStorage.setItem(HUB_TAB_KEY, id);
    } catch {}
  };
  const [hubCoins, setHubCoins] = useState([]);
  const [poolFilter, setPoolFilter] = useState("hot");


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
            onCurve: pool.relationships?.dex?.data?.id === "pump-fun",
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

  const quotesVersion = useLiveQuotesVersion();
  const mergedCoins = useMemo(() => {
    const map = new Map();
    [...allCoins, ...hubCoins].forEach((c) => {
      const addr = c?.baseToken?.address;
      if (addr && !map.has(addr)) map.set(addr, withLiveQuote(c));
    });
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCoins, hubCoins, quotesVersion]);

  const moonshots = useMemo(
    () =>
      mergedCoins
        .filter((c) => (c.baseToken?.address || "").length >= 32 && Number(c.priceChange?.h24 || 0) >= 20 && isGenuine(c))
        .sort((a, b) => Number(b.priceChange?.h24 || 0) - Number(a.priceChange?.h24 || 0))
        .slice(0, 12),
    [mergedCoins]
  );

  const filteredSolanaPairs = useMemo(() => {
    const sol = mergedCoins.filter((c) => (c.baseToken?.address || "").length >= 32 && Number(c.priceUsd) > 0 && isGenuine(c));
    if (poolFilter === "new") return sol.filter((c) => c.isFresh).slice(0, 12);
    if (poolFilter === "liq") return [...sol].sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0)).slice(0, 12);
    return [...sol].sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0)).slice(0, 12);
  }, [mergedCoins, poolFilter]);

  // candidates for the multi-chart: most-traded genuine coins with a DEX pool
  const filteredSolanaPairsAll = useMemo(
    () =>
      mergedCoins
        .filter((c) => (c.baseToken?.address || "").length >= 32 && Number(c.priceUsd) > 0 && isGenuine(c))
        .sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0)),
    [mergedCoins]
  );
  const sparks = useHubSparks([...moonshots.slice(0, 8), ...filteredSolanaPairs.slice(0, 8)]);

  const fmtUsd = (n) =>
    n == null || !Number.isFinite(Number(n)) || !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  return (
    <div className="space-y-3 text-xs">
      <HubTicker coins={mergedCoins} onChart={onChart} />
      <KingSpotlight allCoins={mergedCoins} onChart={onChart} />

      {/* Market · Callouts · Chart Lab · AI Analyst */}
      <div role="tablist" className="grid grid-cols-5 gap-1 sm:gap-1.5 p-1.5 bg-[#08130e] border border-emerald-900/60 rounded-2xl shadow-xl">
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

      {hubTab === "lab" && <HubChartLab coins={mergedCoins} onChart={onChart} />}

      {hubTab === "ai" && <HubAnalyst />}

      {hubTab === "futures" && <HubFutures />}

      {hubTab === "callouts" && (
        <HubCallouts coins={mergedCoins} onChart={onChart} wide />
      )}

      {hubTab === "market" && (
        <div className="flex flex-col space-y-3 min-w-0">
          {/* Solana Small-Cap Moonshots */}
          <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-black text-sm text-emerald-400">
                <Flame className="w-4 h-4 text-orange-400" /> Solana Small-Cap Moonshots
              </span>
              <div className="flex items-center gap-1.5">
                {onGoToTable && (
                  <button
                    type="button"
                    onClick={onGoToTable}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[11px] sm:text-xs hover:text-white"
                  >
                    Full Terminal <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={syncHubFeeds}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-300 font-bold text-[11px] sm:text-xs hover:text-white"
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
                    className="bg-[#040a07] hover:border-emerald-400/60 border border-emerald-900/70 rounded-xl p-3 cursor-pointer transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-white truncate text-[13px] 2xl:text-sm">${c.baseToken.symbol}</span>
                      <span className="text-[11px] sm:text-xs font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 shrink-0">
                        +{pct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="text-[11px] sm:text-xs text-emerald-200/60 truncate">{c.baseToken.name}</div>
                    <CardSpark pts={sparks[c.baseToken.address]} />
                    <div className="flex items-center justify-between text-[11px] sm:text-xs pt-0.5">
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
                    className={`px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-black transition ${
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
                const pct = c.priceChange?.h24 == null ? null : Number(c.priceChange.h24);
                const up = (pct ?? 0) >= 0;
                return (
                  <div
                    key={c.baseToken.address}
                    onClick={() => onChart && onChart(c)}
                    className="bg-[#040a07] hover:border-emerald-400/60 border border-emerald-900/70 rounded-xl p-3 cursor-pointer transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-white truncate text-[13px] 2xl:text-sm">${c.baseToken.symbol}</span>
                      <span className={`text-[11px] sm:text-xs font-black ${up ? "text-emerald-400" : "text-red-400"}`}>
                        {pct == null ? "—" : `${up ? "+" : ""}${pct.toFixed(0)}%`}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] sm:text-xs text-white/90">{formatExactPrice(c.priceUsd)}</div>
                    <CardSpark pts={sparks[c.baseToken.address]} />
                    <div className="flex items-center justify-between text-[11px] sm:text-xs text-emerald-200/65">
                      <span>Liq {fmtUsd(c.liquidity?.usd)}</span>
                      <span className="text-emerald-400 font-bold">Chart</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <MarketBreadth coins={mergedCoins} onChart={onChart} />
          <HubOrderFlow coins={mergedCoins} />
          <HubScanners coins={mergedCoins} onChart={onChart} />
          <HubLeaders coins={mergedCoins} onChart={onChart} />
          <HubWhales coins={mergedCoins} onChart={onChart} />
          <HubLaunchAge coins={mergedCoins} />
          <HubMomentumMatrix coins={mergedCoins} onChart={onChart} />
          <HubDexShare coins={mergedCoins} />
          <HubMultiChart coins={filteredSolanaPairsAll} onChart={onChart} />
          <SolanaDexEmbedChart />
          <CryptoHeatmapAndCompare onChart={onChart} />
          <MarketPulse />
          <TradingViewScreener onChart={onChart} />
        </div>
      )}
    </div>
  );
}
