"use client";

import React from "react";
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
  return (
    <div className="space-y-4">
      <LiveOraclePulseBar />
      <LiveTradeTapeAndMovers onChart={onChart} />
      <SolanaMoonshotRunners onChart={onChart} />
      <SolanaLiveDiscoveryFeed onChart={onChart} />
      <KingSpotlight allCoins={allCoins} onChart={onChart} />
      <LiveTopGainersAndLosers onChart={onChart} />
      <SolanaDexEmbedChart />
      <CryptoHeatmapAndCompare />
      <TradingViewTechnicalWidget />
      <TradingViewScreener />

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
