"use client";

import React, { useEffect, useState } from "react";
import { Flame, Sparkles, TrendingUp, RefreshCw } from "lucide-react";
import Navbar from "./Navbar";
import LiveTicker from "./LiveTicker";
import KingSpotlight from "./KingSpotlight";
import LiveTrendingTags from "./LiveTrendingTags";
import ViewToggleBar from "./ViewToggleBar";
import SortSelector from "./SortSelector";
import CoinGrid from "./CoinGrid";
import CoinTable from "./CoinTable";
import EmptySearchState from "./EmptySearchState";
import ToolsTab from "./ToolsTab";
import CalculatorsTab from "./CalculatorsTab";
import ComplianceFooter from "./ComplianceFooter";
import MobileBottomNav from "./MobileBottomNav";
import CreateModal from "./CreateModal";
import WalletModal from "./WalletModal";
import ChartModal from "./ChartModal";

const DEX_API = "https" + "://api." + "dexscreener.com";

export default function HomePage() {
  const [trending, setTrending] = useState(new Array());
  const [newest, setNewest] = useState(new Array());
  const [tab, setTab] = useState("trending");
  const [section, setSection] = useState("market");
  const [viewMode, setViewMode] = useState("grid");
  const [sortBy, setSortBy] = useState("default");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [chartCoin, setChartCoin] = useState(null);
  const [walletCoin, setWalletCoin] = useState(null);

  const loadCoins = async () => {
    try {
      const [bRes, lRes] = await Promise.all([
        fetch(DEX_API + "/token-boosts/top/v1"),
        fetch(DEX_API + "/token-profiles/latest/v1"),
      ]);
      const boosts = await bRes.json();
      const latest = await lRes.json();
      const tAddrs = Array.from(new Set((Array.isArray(boosts) ? boosts : new Array()).filter((b) => b.chainId === "solana").map((b) => b.tokenAddress))).slice(0, 24);
      const nAddrs = Array.from(new Set((Array.isArray(latest) ? latest : new Array()).filter((b) => b.chainId === "solana").map((b) => b.tokenAddress))).slice(0, 24);
      const enrich = async (addrs) => {
        if (!addrs.length) return new Array();
        const res = await fetch(DEX_API + "/latest/dex/tokens/" + addrs.join(","));
        const data = await res.json();
        const map = new Map();
        (data.pairs || new Array()).forEach((p) => { if (p.chainId === "solana" && p.baseToken?.address && !map.has(p.baseToken.address)) map.set(p.baseToken.address, p); });
        return Array.from(map.values());
      };
      const [tList, nList] = await Promise.all([enrich(tAddrs), enrich(nAddrs)]);
      setTrending(tList);
      setNewest(nList);
    } catch (e) { console.error(e); } finally { setLoading(false); }
  };

  useEffect(() => {
    loadCoins();
    const id = setInterval(loadCoins, 30000);
    return () => clearInterval(id);
  }, new Array());

  const formatMoney = (num) => !num ? "—" : num >= 1000000 ? "$" + (num / 1000000).toFixed(2) + "M" : num >= 1000 ? "$" + (num / 1000).toFixed(1) + "K" : "$" + num.toFixed(0);
  const gainers = Array.from(new Map([...trending, ...newest].map((c) => [c.baseToken.address, c])).values()).sort((a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999));
  const rawList = tab === "trending" ? trending : tab === "new" ? newest : gainers;
  const filtered = rawList.filter((c) => c.baseToken.name.toLowerCase().includes(search.toLowerCase()) || c.baseToken.symbol.toLowerCase().includes(search.toLowerCase()) || c.baseToken.address.toLowerCase().includes(search.toLowerCase()));
  const list = [...filtered].sort((a, b) => sortBy === "mcap" ? (b.marketCap || 0) - (a.marketCap || 0) : sortBy === "vol" ? (b.volume?.h24 || 0) - (a.volume?.h24 || 0) : sortBy === "gainers" ? (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999) : 0);
  const king = gainers.at(0) || trending.at(0) || null;
  const activeTab = "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 text-black shadow-lg shadow-emerald-500/20 active:scale-95 transition";
  const idleTab = "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#08130e] text-emerald-100/80 border border-emerald-900/60 hover:border-emerald-500/50 active:scale-95 transition";

  return (
    <div className="min-h-screen bg-[#040a07] text-white flex flex-col justify-between pb-16 md:pb-0">
      <div><LiveTicker coins={gainers} onSelectCoin={setChartCoin} /><Navbar onOpenCreate={() => setShowCreate(true)} section={section} setSection={setSection} /></div>
      <main className="max-w-7xl w-full mx-auto px-4 py-6 flex-1">
        {section === "market" && (
          <>
            <KingSpotlight king={king} formatMoney={formatMoney} onChart={setChartCoin} onWallet={setWalletCoin} />
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setTab("trending")} className={tab === "trending" ? activeTab : idleTab}><Flame className="w-3.5 h-3.5" /> Trending</button>
                <button onClick={() => setTab("new")} className={tab === "new" ? activeTab : idleTab}><Sparkles className="w-3.5 h-3.5" /> New</button>
                <button onClick={() => setTab("gainers")} className={tab === "gainers" ? activeTab : idleTab}><TrendingUp className="w-3.5 h-3.5" /> Top Gainers %</button>
                <button onClick={loadCoins} className={idleTab} title="Refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ViewToggleBar viewMode={viewMode} setViewMode={setViewMode} /><SortSelector sortBy={sortBy} setSortBy={setSortBy} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search coin or paste CA..." className="w-full sm:w-56 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-3.5 py-2 text-xs text-white outline-none" />
              </div>
            </div>
            <LiveTrendingTags currentSearch={search} onSelectTag={setSearch} />
            {!loading && list.length === 0 ? <EmptySearchState query={search} onReset={() => setSearch("")} /> : viewMode === "grid" ? <CoinGrid list={list} loading={loading} formatMoney={formatMoney} onChart={setChartCoin} onWallet={setWalletCoin} /> : <CoinTable list={list} formatMoney={formatMoney} onChart={setChartCoin} onWallet={setWalletCoin} />}
          </>
        )}
        {section === "tools" && <ToolsTab />}
        {section === "calculators" && <CalculatorsTab onOpenCreate={() => setShowCreate(true)} />}
      </main>
      <ComplianceFooter /><MobileBottomNav section={section} setSection={setSection} onOpenCreate={() => setShowCreate(true)} />
      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}<WalletModal coin={walletCoin} onClose={() => setWalletCoin(null)} /><ChartModal coin={chartCoin} onClose={() => setChartCoin(null)} />
    </div>
  );
}
