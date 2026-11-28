"use client";

import React, { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Plus, LineChart, Wallet, Flame, Sparkles, TrendingUp, Crown, Zap, ShieldCheck } from "lucide-react";
import CreateModal from "./CreateModal";
import WalletModal from "./WalletModal";
import ChartModal from "./ChartModal";
import CoinGrid from "./CoinGrid";
import LiveTicker from "./LiveTicker";
import HeroBanner from "./HeroBanner";
import LiveStatsBar from "./LiveStatsBar";
import MyPortfolio from "./MyPortfolio";
import TokenInspector from "./TokenInspector";
import TokenomicsSim from "./TokenomicsSim";
import TokenCompare from "./TokenCompare";
import HowItWorks from "./HowItWorks";
import FaqSection from "./FaqSection";

const DEX_API = "https://" + "api." + "dexscreener.com";

export default function HomePage() {
  const [trending, setTrending] = useState(new Array());
  const [newest, setNewest] = useState(new Array());
  const [tab, setTab] = useState("trending");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [chartCoin, setChartCoin] = useState(null);
  const [walletCoin, setWalletCoin] = useState(null);

  useEffect(() => {
    async function loadCoins() {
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
          (data.pairs || new Array()).forEach((p) => { if (p.chainId === "solana" && !map.has(p.baseToken.address)) map.set(p.baseToken.address, p); });
          return Array.from(map.values());
        };
        const [tList, nList] = await Promise.all([enrich(tAddrs), enrich(nAddrs)]);
        setTrending(tList);
        setNewest(nList);
      } catch (e) { console.error(e); } finally { setLoading(false); }
    }
    loadCoins();
    const id = setInterval(loadCoins, 25000);
    return () => clearInterval(id);
  }, new Array());

  const formatMoney = (num) => !num ? "—" : num >= 1000000 ? "$" + (num / 1000000).toFixed(2) + "M" : num >= 1000 ? "$" + (num / 1000).toFixed(1) + "K" : "$" + num.toFixed(0);
  const gainers = Array.from(new Map([...trending, ...newest].map((c) => [c.baseToken.address, c])).values()).sort((a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999));
  const rawList = tab === "trending" ? trending : tab === "new" ? newest : gainers;
  const list = rawList.filter((c) => c.baseToken.name.toLowerCase().includes(search.toLowerCase()) || c.baseToken.symbol.toLowerCase().includes(search.toLowerCase()));
  const king = gainers[0] || trending[0];
  const activeTab = "flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-500 text-black shadow-lg shadow-emerald-500/25 transition";
  const idleTab = "flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#08130e] text-emerald-100/80 border border-emerald-900/60 hover:border-emerald-500/50 transition";

  return (
    <div className="min-h-screen bg-[#040a07] text-white flex flex-col justify-between">
      <div>
        <LiveTicker coins={gainers} onSelectCoin={setChartCoin} />
        <header className="sticky top-0 z-30 bg-[#040a07]/90 backdrop-blur-md border-b border-emerald-900/50 px-4 py-3.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400"><Zap className="w-5 h-5" /></div>
              <span className="text-xl font-black text-white">pump<span className="text-emerald-400">.royal</span></span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full animate-pulse">● Live Solana</span>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs md:text-sm px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-500/30 transition transform hover:scale-105">
                <Plus className="w-4 h-4" /> <span>Start a New Coin</span>
              </button>
              <WalletMultiButton />
            </div>
          </div>
        </header>
      </div>

      <main className="max-w-7xl w-full mx-auto px-4 py-8 flex-1">
        <HeroBanner onOpenCreate={() => setShowCreate(true)} totalCoins={gainers.length} />
        <MyPortfolio />
        <LiveStatsBar coins={gainers} formatMoney={formatMoney} />

        {king && (
          <div className="mb-8 rounded-2xl bg-gradient-to-r from-[#081710] via-[#0b2217] to-[#06120c] border-2 border-emerald-500/50 p-5 md:p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
            <div className="flex items-center gap-4">
              <img src={king.info?.imageUrl || "https://placehold.co"} alt={king.baseToken.name} className="w-16 h-16 md:w-20 md:h-20 rounded-2xl object-cover border-2 border-emerald-400 shadow-lg" />
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300 bg-emerald-500/20 px-2.5 py-0.5 rounded-full mb-1.5"><Crown className="w-3.5 h-3.5 text-yellow-400" /> KING OF THE HILL</div>
                <h2 className="text-xl md:text-2xl font-black">{king.baseToken.name} <span className="text-emerald-400/80 text-sm">(${king.baseToken.symbol})</span></h2>
                <p className="text-xs text-emerald-100/80 mt-1">Price: <b className="text-white">${Number(king.priceUsd || 0).toFixed(6)}</b> • MCap: <b className="text-emerald-400">{formatMoney(king.marketCap || king.fdv)}</b> • Vol: <b className="text-white">{formatMoney(king.volume?.h24)}</b></p>
              </div>
            </div>
            <div className="flex gap-2.5 w-full md:w-auto">
              <button onClick={() => setChartCoin(king)} className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-700/60 text-emerald-300 text-xs font-bold px-4 py-3 rounded-xl transition"><LineChart className="w-4 h-4" /> Live Chart</button>
              <button onClick={() => setWalletCoin(king)} className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black px-5 py-3 rounded-xl shadow-lg shadow-emerald-500/25 transition"><Wallet className="w-4 h-4" /> View in Wallet</button>
            </div>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setTab("trending")} className={tab === "trending" ? activeTab : idleTab}><Flame className="w-3.5 h-3.5" /> Trending Movers</button>
            <button onClick={() => setTab("new")} className={tab === "new" ? activeTab : idleTab}><Sparkles className="w-3.5 h-3.5" /> Newly Minted</button>
            <button onClick={() => setTab("gainers")} className={tab === "gainers" ? activeTab : idleTab}><TrendingUp className="w-3.5 h-3.5" /> Top Gainers %</button>
          </div>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search coin name or ticker..." className="w-full md:w-72 bg-[#08130e] border border-emerald-900/70 focus:border-emerald-400 rounded-xl px-4 py-2.5 text-xs text-white placeholder-emerald-200/40 outline-none" />
        </div>

        <CoinGrid list={list} loading={loading} formatMoney={formatMoney} onChart={setChartCoin} onWallet={setWalletCoin} />
        <TokenInspector />
        <TokenomicsSim onOpenCreate={() => setShowCreate(true)} />
        <TokenCompare />
        <HowItWorks />
        <FaqSection />
      </main>

      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}
      <WalletModal coin={walletCoin} onClose={() => setWalletCoin(null)} />
      <ChartModal coin={chartCoin} onClose={() => setChartCoin(null)} />
      <footer className="max-w-7xl mx-auto text-center text-[11px] text-emerald-200/40 py-6 px-4 border-t border-emerald-950/60 flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Non-custodial Solana SPL token creator & live market data viewer. We do not facilitate token swaps, custody assets, or hold liquidity.
      </footer>
    </div>
  );
}
