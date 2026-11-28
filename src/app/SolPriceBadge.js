"use client";

import React, { useEffect, useState } from "react";
import { Activity } from "lucide-react";

export default function SolPriceBadge() {
  const [solPrice, setSolPrice] = useState(null);

  useEffect(() => {
    async function fetchSol() {
      try {
        const url = "https" + "://api." + "://dexscreener.com";
        const res = await fetch(url);
        const data = await res.json();
        const pair = (data.pairs || new Array()).find((p) => p.quoteToken?.symbol === "USDC" || p.quoteToken?.symbol === "USDT");
        if (pair?.priceUsd) setSolPrice(Number(pair.priceUsd).toFixed(2));
      } catch (e) {
        console.error(e);
      }
    }
    fetchSol();
    const id = setInterval(fetchSol, 30000);
    return () => clearInterval(id);
  }, new Array());

  return (
    <div className="hidden lg:inline-flex items-center gap-2 bg-[#08130e] border border-emerald-800/60 px-3 py-1.5 rounded-xl text-xs">
      <Activity className="w-3.5 h-3.5 text-emerald-400" />
      <span className="text-emerald-200/70">SOL:</span>
      <b className="text-emerald-400">{solPrice ? "$" + solPrice : "Live"}</b>
    </div>
  );
}
