"use client";

import React from "react";
import KingSpotlight from "./KingSpotlight";
import SolanaDexEmbedChart from "./SolanaDexEmbedChart";
import TradingViewTechnicalWidget from "./TradingViewTechnicalWidget";
import TradingViewScreener from "./TradingViewScreener";

export default function MarketTerminal({ allCoins = [], onChart }) {
  return (
    <div className="space-y-4">
      <KingSpotlight allCoins={allCoins} onChart={onChart} />
      <SolanaDexEmbedChart />
      <TradingViewTechnicalWidget />
      <TradingViewScreener />
    </div>
  );
}
