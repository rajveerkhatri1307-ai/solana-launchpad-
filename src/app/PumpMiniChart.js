"use client";

import React from "react";
import PumpSparkline from "./PumpSparkline";

export default function Sparkline(props) {
  const coin = props.coin || null;
  const mint = props.mint || coin?.baseToken?.address || props.address || "";
  const pair = props.pair || coin?.pairAddress || "";
  const symbol = props.symbol || coin?.baseToken?.symbol || "";
  const price = Number(props.price ?? coin?.priceUsd ?? 0);
  const change24h = Number(props.change24h ?? props.change ?? coin?.priceChange?.h24 ?? 0);
  const data = Array.isArray(props.data) ? props.data : Array.isArray(props.points) ? props.points : null;

  return (
    <PumpSparkline
      mint={mint}
      pair={pair}
      symbol={symbol}
      price={price}
      change24h={change24h}
      data={data}
      width={props.width || 136}
      height={props.height || 40}
    />
  );
}
