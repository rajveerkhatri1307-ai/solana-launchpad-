"use client";

// Pro Hub → Charts: the wall of live charts, the comparison and how closely coins move together.
import React from "react";
import ChartWall from "./ChartWall";
import { ComparePanel, Correlation } from "./Compare";

export default function ChartsDesk({ coins, watchlist, onChart }) {
  return (
    <div className="space-y-3">
      <ChartWall coins={coins} watchlist={watchlist} onChart={onChart} />
      <ComparePanel coins={coins} onChart={onChart} />
      <Correlation coins={coins} />
    </div>
  );
}
