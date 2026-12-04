"use client";

import React, { useEffect, useState } from "react";
import LiveOraclePulseBar from "./LiveOraclePulseBar";
import LiveTradeTapeAndMovers from "./LiveTradeTapeAndMovers";
import SolanaMoonshotRunners from "./SolanaMoonshotRunners";
import SolanaLiveDiscoveryFeed from "./SolanaLiveDiscoveryFeed";
import KingSpotlight from "./KingSpotlight";
import LiveTopGainersAndLosers from "./LiveTopGainersAndLosers";
import SolanaDexEmbedChart from "./SolanaDexEmbedChart";
import CryptoHeatmapAndCompare from "./CryptoHeatmapAndCompare";
import TradingViewTechnicalWidget from "./TradingViewTechnicalWidget";
import TradingViewScreener from "./TradingViewScreener";

export default function HomeHubPage({ allCoins = [], onChart, onGoToTable }) {
  const [showProCharts, setShowProCharts] = useState(false);

  // Defer heavy chart & screener scripts by 900ms so Pro Hub opens instantaneously
  useEffect(() => {
    const t = setTimeout(() => setShowProCharts(true), 900);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="space-y-4">
      <LiveOraclePulseBar />
      <LiveTradeTapeAndMovers onChart={onChart} />
      <KingSpotlight allCoins={allCoins} onChart={onChart} />
      <SolanaMoonshotRunners onChart={onChart} />
      <SolanaLiveDiscoveryFeed onChart={onChart} />
      <LiveTopGainersAndLosers onChart={onChart} />

      {showProCharts ? (
        <>
          <SolanaDexEmbedChart />
          <CryptoHeatmapAndCompare />
          <TradingViewTechnicalWidget />
          <TradingViewScreener />
        </>
      ) : (
        <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-6 text-center text-xs text-emerald-300/75">
          Initializing Pro Charts &amp; Global Screener...
        </div>
      )}

      {onGoToTable && (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={onGoToTable}
            className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-500/50 text-emerald-300 hover:text-black font-black text-xs transition"
          >
            Switch to Classic Market Table View →
          </button>
        </div>
      )}
    </div>
  );
}
