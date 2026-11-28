"use client";

import React, { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Plus, LineChart, Wallet, X, Flame, Sparkles, TrendingUp, Users } from "lucide-react";
import CreateModal from "./CreateModal";
import WalletModal from "./WalletModal";

export default function HomePage() {
  const [trending, setTrending] = useState(new Array());
  const [newest, setNewest] = useState(new Array());
  const [tab, setTab] = useState("trending");
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [chartCoin, setChartCoin] = useState(null);
  const [walletCoin, setWalletCoin] = useState(null);

  useEffect(() => {
    async function loadCoins() {
      try {
        const [bRes, lRes] = await Promise.all([
          fetch("https://dexscreener.com"),
          fetch("https://dexscreener.com"),
        ]);
        const boosts = await bRes.json();
        const latest = await lRes.json();
        const safeBoosts = Array.isArray(boosts) ? boosts : new Array();
        const safeLatest = Array.isArray(latest) ? latest : new Array();

        const tAddrs = Array.from(new Set(safeBoosts.filter((b) => b.chainId === "solana").map((b) => b.tokenAddress))).slice(0, 20);
        const nAddrs = Array.from(new Set(safeLatest.filter((b) => b.chainId === "solana").map((b) => b.tokenAddress))).slice(0, 20);

        const enrich = async (addrs) => {
          if (!addrs.length) return new Array();
          const res = await fetch("https://dexscreener.com" + addrs.join(","));
          const data = await res.json();
          const map = new Map();
          (data.pairs || new Array()).forEach((p) => {
            if (p.chainId === "solana" && !map.has(p.baseToken.address)) map.set(p.baseToken.address, p);
          });
          return Array.from(map.values());
        };

        const [tList, nList] = await Promise.all([enrich(tAddrs), enrich(nAddrs)]);
        setTrending(tList);
        setNewest(nList);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    loadCoins();
    const id = setInterval(loadCoins, 30000);
    return () => clearInterval(id);
  }, new Array());

  const formatMoney = (num) => {
    if (!num) return "—";
    if (num >= 1000000) return "$" + (num / 1000000).toFixed(2) + "M";
    if (num >= 1000) return "$" + (num / 1000).toFixed(1) + "K";
    return "$" + num.toFixed(0);
  };

  const gainers = Array.from(new Map([...trending, ...newest].map((c) => [c.baseToken.address, c])).values()).sort(
    (a, b) => (b.priceChange?.h24 || -999) - (a.priceChange?.h24 || -999)
  );
  const list = tab === "trending" ? trending : tab === "new" ? newest : gainers;
  const activeClass = "flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold bg-[#86efac] text-black";
  const idleClass = "flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold bg-[#13171d] text-gray-300 border border-gray-800";

  return (
    <div className="min-h-screen bg-[#0b0e11] text-white flex flex-col justify-between">
      <header className="sticky top-0 z-30 bg-[#0b0e11]/95 backdrop-blur border-b border-gray-800 px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <span className="text-lg md:text-xl font-bold text-[#86efac]">[pump.launch]</span>
          <div className="flex items-center gap-3">
            <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 bg-[#86efac] hover:bg-[#4ade80] text-black font-bold text-xs md:text-sm px-4 py-2.5 rounded">
              <Plus className="w-4 h-4" /> <span>create coin</span>
            </button>
            <WalletMultiButton />
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 py-8 flex-1">
        <div className="flex flex-wrap gap-2 mb-6">
          <button onClick={() => setTab("trending")} className={tab === "trending" ? activeClass : idleClass}><Flame className="w-3.5 h-3.5" /> Trending Movers</button>
          <button onClick={() => setTab("new")} className={tab === "new" ? activeClass : idleClass}><Sparkles className="w-3.5 h-3.5" /> Newly Minted</button>
          <button onClick={() => setTab("gainers")} className={tab === "gainers" ? activeClass : idleClass}><TrendingUp className="w-3.5 h-3.5" /> Top Gainers %</button>
        </div>

        {loading ? (
          <div className="text-center py-20 text-gray-400 text-sm">Loading live Solana trending & newly minted coins...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {list.map((coin) => {
              const chg = coin.priceChange?.h24 || 0;
              return (
                <div key={coin.baseToken.address} className="bg-[#13171d] border border-gray-800 hover:border-[#86efac]/60 rounded-lg p-4 flex flex-col justify-between">
                  <div className="flex items-start gap-3 mb-4">
                    <img src={coin.info?.imageUrl || "https://placehold.co"} alt={coin.baseToken.name} className="w-14 h-14 rounded object-cover bg-[#0b0e11] border border-gray-700 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-sm truncate">{coin.baseToken.name}</h3>
                        <span className={chg >= 0 ? "text-xs font-bold px-1.5 py-0.5 rounded bg-[#86efac]/10 text-[#86efac]" : "text-xs font-bold px-1.5 py-0.5 rounded bg-red-500/10 text-red-400"}>
                          {chg >= 0 ? "+" + chg.toFixed(1) + "%" : chg.toFixed(1) + "%"}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400">${coin.baseToken.symbol} • ${Number(coin.priceUsd || 0).toFixed(6)}</p>
                      <div className="flex gap-2 text-[11px] text-gray-300 mt-1.5">
                        <span className="text-[#86efac] font-bold">MCap: {formatMoney(coin.marketCap || coin.fdv)}</span>
                        <span>•</span>
                        <span>Vol: {formatMoney(coin.volume?.h24)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-3 border-t border-gray-800">
                    <button onClick={() => setChartCoin(coin)} className="flex items-center justify-center gap-1 bg-[#0b0e11] border border-gray-700 text-[11px] py-2 rounded"><LineChart className="w-3.5 h-3.5 text-[#86efac]" /> Chart</button>
                    <a href={"https://solscan.io" + coin.baseToken.address + "#holders"} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 bg-[#0b0e11] border border-gray-700 text-[11px] py-2 rounded"><Users className="w-3.5 h-3.5 text-[#86efac]" /> Holders</a>
                    <button onClick={() => setWalletCoin(coin)} className="flex items-center justify-center gap-1 bg-[#86efac]/15 hover:bg-[#86efac] text-[#86efac] hover:text-black border border-[#86efac]/40 font-bold text-[11px] py-2 rounded"><Wallet className="w-3.5 h-3.5" /> Wallet</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button onClick={() => setShowCreate(true)} title="Create New Coin" className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-[#86efac] hover:bg-[#4ade80] text-black flex items-center justify-center shadow-2xl">
          <Plus className="w-7 h-7" />
        </button>
      </main>

      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}
      <WalletModal coin={walletCoin} onClose={() => setWalletCoin(null)} />

      {chartCoin && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#13171d] border border-gray-700 rounded-lg w-full max-w-4xl h-[75vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
              <span className="font-bold text-sm text-[#86efac]">{chartCoin.baseToken.name} (${chartCoin.baseToken.symbol}) • MCap: {formatMoney(chartCoin.marketCap || chartCoin.fdv)}</span>
              <button onClick={() => setChartCoin(null)} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <iframe src={"https://dexscreener.com" + chartCoin.baseToken.address + "?embed=1&theme=dark&trades=0&info=0"} className="w-full h-full border-0" title="Live Chart" />
          </div>
        </div>
      )}

      <footer className="max-w-7xl mx-auto text-center text-[11px] text-gray-500 py-6 px-4 border-t border-gray-900">
        Non-custodial Solana SPL token creator & live market data viewer. We do not facilitate token swaps, custody assets, or hold liquidity.
      </footer>
    </div>
  );
}
