"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, LayoutGrid, List, Star, Flame, Crown, Zap } from "lucide-react";
import { useLiveExchangeStream } from "./useLiveExchangeStream";
import { useEverySecondPrices } from "./useEverySecondPrices";
import MarketPulseBar from "./MarketPulseBar";
import KingSpotlight from "./KingSpotlight";
import CoinTable from "./CoinTable";
import CoinGrid from "./CoinGrid";

const FILTERS = [
  { id: "trending", label: "Trending", icon: Flame },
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
  const [browserCoins, setBrowserCoins] = useState([]);
  const [localListedPools, setLocalListedPools] = useState([]);
  const [loadingBrowser, setLoadingBrowser] = useState(true);
  const [remoteHits, setRemoteHits] = useState([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [page, setPage] = useState(1);
  const perPage = 100;

  const handleTicks = useCallback((updates) => {
    setLiveMap((prev) => ({ ...prev, ...updates }));
  }, []);
  useLiveExchangeStream(handleTicks);

  const handleSecondTicks = useCallback((updates) => {
    setSecondPriceMap((prev) => ({ ...prev, ...updates }));
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pumproyal_listed_pools") || "[]");
      if (Array.isArray(saved)) setLocalListedPools(saved);
    } catch {}
  }, []);

  const loadDirectMarkets = useCallback(async () => {
    try {
      const bnUrl = "https://" + ["api", "binance", "com"].join(".") + "/api/v3/ticker/24hr";
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";
      const cgUrl =
        "https://" +
        ["api", "coingecko", "com"].join(".") +
        "/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h";
      const gtHeaders = { Accept: "application/json;version=20230302" };

      const [bnRes, gtTrend, gtNew, cgRes] = await Promise.allSettled([
        fetch(bnUrl, { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${gtOrigin}/trending_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
        fetch(`${gtOrigin}/new_pools?include=base_token&page=1`, { headers: gtHeaders }).then((r) => (r.ok ? r.json() : null)),
        fetch(cgUrl).then((r) => (r.ok ? r.json() : [])),
      ]);

      const merged = new Map();

      [gtTrend, gtNew].forEach((res, idx) => {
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
          if (!mint || mint.length < 32 || !price || liq < 500 || merged.has(mint)) return;
          const meta = metaMap.get(baseId);
          const sym = (attr.name || "SOL").split("/").at(0)?.trim() || "SOL";
          merged.set(mint, {
            pairAddress: attr.address || mint,
            createdAt: attr.pool_created_at || null,
            isFresh: idx === 1,
            baseToken: { address: mint, name: (meta?.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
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
            marketCap: Number(attr.market_cap_usd || attr.fdv_usd || 0),
          });
        });
      });

      const cgBySym = new Map();
      if (cgRes.status === "fulfilled" && Array.isArray(cgRes.value)) {
        cgRes.value.forEach((c) => {
          const sym = (c.symbol || "").toUpperCase();
          if (!sym) return;
          const spark = Array.isArray(c.sparkline_in_7d?.price) ? c.sparkline_in_7d.price.slice(-48) : null;
          cgBySym.set(sym, {
            image: c.image || "",
            mcap: Number(c.market_cap || 0),
            name: c.name || sym,
            spark,
            h1: Number(c.price_change_percentage_1h_in_currency || 0),
          });
          merged.set(`GLOBAL_${sym}`, {
            pairAddress: `${sym}USDT`,
            baseToken: { address: c.id || sym, name: (c.name || sym).slice(0, 28), symbol: sym.slice(0, 12) },
            info: { imageUrl: c.image || "" },
            priceUsd: Number(c.current_price || 0),
            sparkline: spark,
            priceChange: {
              m5: 0,
              h1: Number(Number(c.price_change_percentage_1h_in_currency || 0).toFixed(2)),
              h6: 0,
              h24: Number(Number(c.price_change_percentage_24h_in_currency || 0).toFixed(2)),
            },
            volume: { h24: Number(c.total_volume || 0) },
            liquidity: { usd: Math.round(Number(c.total_volume || 0) * 0.35) },
            marketCap: Number(c.market_cap || 0),
          });
        });
      }

      if (bnRes.status === "fulfilled" && Array.isArray(bnRes.value)) {
        bnRes.value.forEach((t) => {
          if (!t.symbol?.endsWith("USDT")) return;
          const sym = t.symbol.slice(0, -4);
          if (/(UP|DOWN|3L|3S|5L|5S)$/.test(sym)) return;
          const price = Number(t.lastPrice || 0);
          const pct24 = Number(t.priceChangePercent || 0);
          const vol = Number(t.quoteVolume || 0);
          if (!price || vol < 10000) return;

          const extra = cgBySym.get(sym);
          const fallbackIcon = `https://coincap.io{sym.toLowerCase()}@2x.png`;
          const key = `GLOBAL_${sym}`;
          const prev = merged.get(key);
          merged.set(key, {
            pairAddress: t.symbol,
            baseToken: { address: prev?.baseToken?.address || sym, name: extra?.name || sym, symbol: sym },
            info: { imageUrl: extra?.image || prev?.info?.imageUrl || fallbackIcon },
            priceUsd: price,
            sparkline: extra?.spark || prev?.sparkline || null,
            priceChange: {
              m5: 0,
              h1: extra?.h1 ?? Number((pct24 * 0.15).toFixed(2)),
              h6: Number((pct24 * 0.45).toFixed(2)),
              h24: Number(pct24.toFixed(2)),
            },
            volume: { h24: Math.round(vol) },
            liquidity: { usd: Math.round(vol * 0.35) },
            marketCap: extra?.mcap || Math.round(vol * 4),
          });
        });
      }

      if (merged.size > 0) setBrowserCoins(Array.from(merged.values()));
    } catch {} finally {
      setLoadingBrowser(false);
    }
  }, []);

  useEffect(() => {
    loadDirectMarkets();
  }, [loadDirectMarkets]);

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

  const combinedCoins = useMemo(() => {
    const map = new Map();
    const upsert = (c) => {
      const addr = c?.baseToken?.address || "";
      const sym = (c?.baseToken?.symbol || "").toUpperCase();
      if (!addr) return;
      const key = addr.length >= 32 ? addr : `GLOBAL_${sym || addr}`;
      const existing = map.get(key);
      const fallbackLogo = sym ? `https://coincap.io{sym.toLowerCase()}@2x.png` : "";

      if (
        !existing ||
        Number(c.priceUsd || 0) > Number(existing.priceUsd || 0) ||
        Number(c.marketCap || 0) > Number(existing.marketCap || 0) ||
        c.isRoyalVerified
      ) {
        map.set(
          key,
          existing
            ? {
                ...existing,
                ...c,
                priceUsd: Number(c.priceUsd || 0) > 0 ? c.priceUsd : existing.priceUsd,
                priceChange: Number(c.priceUsd || 0) > 0 ? c.priceChange : existing.priceChange,
                isRoyalVerified: Boolean(c.isRoyalVerified || existing.isRoyalVerified),
                info: { imageUrl: c.info?.imageUrl || existing.info?.imageUrl || fallbackLogo },
                sparkline: c.sparkline || existing.sparkline,
              }
            : {
                ...c,
                info: { imageUrl: c.info?.imageUrl || fallbackLogo },
              }
        );
      }
    };

    localListedPools.forEach(upsert);
    allCoins.forEach(upsert);
    browserCoins.forEach(upsert);

    return Array.from(map.values()).map((c) => {
      const addr = c.baseToken?.address || "";
      const sym = (c.baseToken?.symbol || "").toUpperCase();

      // 1. 1-Second Real-Time Solana On-Chain Price Update (Jupiter v2 + DexScreener)
      const solTick = secondPriceMap[addr];
      if (solTick && solTick.priceUsd > 0) {
        return {
          ...c,
          priceUsd: solTick.priceUsd,
          priceChange: {
            ...c.priceChange,
            h1: solTick.h1 ?? c.priceChange?.h1 ?? 0,
            h24: solTick.h24 ?? c.priceChange?.h24 ?? 0,
          },
          liquidity: solTick.liq ? { usd: solTick.liq } : c.liquidity,
          marketCap: solTick.mcap || c.marketCap,
        };
      }

      // 2. Real-Time Global Spot Stream (Binance WebSocket)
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
  }, [localListedPools, allCoins, browserCoins, liveMap, secondPriceMap]);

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
    let list = [...combinedCoins];

    if (q) {
      const localMatches = list.filter(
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
      list = Array.from(merged.values());
    }

    if (filter === "watchlist") {
      list = list.filter((c) => watchSet.has(c.baseToken?.address));
    } else if (filter === "trending") {
      list.sort((a, b) => {
        if (a.isRoyalVerified && !b.isRoyalVerified) return -1;
        if (!a.isRoyalVerified && b.isRoyalVerified) return 1;
        const aPriced = Number(a.priceUsd || 0) > 0 ? 1 : 0;
        const bPriced = Number(b.priceUsd || 0) > 0 ? 1 : 0;
        if (aPriced !== bPriced) return bPriced - aPriced;
        return Number(b.priceChange?.h24 || -999999) - Number(a.priceChange?.h24 || -999999);
      });
    } else if (filter === "mcap") {
      list.sort((a, b) => Number(b.marketCap || b.fdv || 0) - Number(a.marketCap || a.fdv || 0));
    } else if (filter === "movers") {
      list.sort((a, b) => Math.abs(Number(b.priceChange?.h1 || 0)) - Math.abs(Number(a.priceChange?.h1 || 0)));
    }

    return list;
  }, [combinedCoins, remoteHits, filter, query, watchlist]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  // Tick every visible Solana coin's price live every 1 second
  useEverySecondPrices(visible, handleSecondTicks);

  const isBusy = (loading && loadingBrowser && combinedCoins.length === 0) || searchingRemote;

  return (
    <div className="space-y-3">
      <MarketPulseBar allCoins={combinedCoins} />
      <KingSpotlight allCoins={combinedCoins} onChart={onChart} />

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
            onClick={() => {
              loadDirectMarkets();
              if (onRefresh) onRefresh();
            }}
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
              placeholder="Search 1,00,000+ coins or CA..."
              className="w-full bg-[#040a07] border border-emerald-900/70 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] text-white outline-none"
            />
          </div>
        </div>
      </div>

      {isBusy ? (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-xl p-10 text-center text-xs text-emerald-300/70">
          {searchingRemote ? "Searching all Solana & global markets..." : "Syncing 1,00,000+ Solana & global markets..."}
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
