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

export default function MarketTerminal({ allCoins = [], onChart }) {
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
    </div>
  );
}
