"use client";

import React, { useEffect, useRef, useState } from "react";
import { Activity } from "lucide-react";

const PAIRS = [
  { label: "SOL/USDT", sym: "BINANCE:SOLUSDT" },
  { label: "BTC/USDT", sym: "BINANCE:BTCUSDT" },
  { label: "ETH/USDT", sym: "BINANCE:ETHUSDT" },
  { label: "BONK/USDT", sym: "BINANCE:BONKUSDT" },
  { label: "WIF/USDT", sym: "BINANCE:WIFUSDT" },
  { label: "JUP/USDT", sym: "BINANCE:JUPUSDT" },
];

export default function TradingViewTechnicalWidget() {
  const [selected, setSelected] = useState(PAIRS[0]);
  const chartRef = useRef(null);
  const gaugeRef = useRef(null);

  useEffect(() => {
    const widgetBase = ["https://s3", "tradingview", "com"].join(".") + "/external-embedding";

    if (chartRef.current) {
      chartRef.current.innerHTML = "";
      const cDiv = document.createElement("div");
      cDiv.className = "tradingview-widget-container__widget";
      chartRef.current.appendChild(cDiv);

      const cScript = document.createElement("script");
      cScript.src = `${widgetBase}/embed-widget-mini-symbol-overview.js`;
      cScript.type = "text/javascript";
      cScript.async = true;
      cScript.innerHTML = JSON.stringify({
        symbol: selected.sym,
        width: "100%",
        height: 260,
        locale: "en",
        dateRange: "1D",
        colorTheme: "dark",
        isTransparent: true,
        autosize: true,
        largeChartUrl: "",
      });
      chartRef.current.appendChild(cScript);
    }

    if (gaugeRef.current) {
      gaugeRef.current.innerHTML = "";
      const gDiv = document.createElement("div");
      gDiv.className = "tradingview-widget-container__widget";
      gaugeRef.current.appendChild(gDiv);

      const gScript = document.createElement("script");
      gScript.src = `${widgetBase}/embed-widget-technical-analysis.js`;
      gScript.type = "text/javascript";
      gScript.async = true;
      gScript.innerHTML = JSON.stringify({
        interval: "15m",
        width: "100%",
        isTransparent: true,
        height: 260,
        symbol: selected.sym,
        showIntervalTabs: true,
        displayMode: "single",
        locale: "en",
        colorTheme: "dark",
      });
      gaugeRef.current.appendChild(gScript);
    }
  }, [selected]);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-xs text-emerald-400">
          <Activity className="w-4 h-4" /> Live Pro Market Pulse &amp; Technical Signals
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {PAIRS.map((p) => (
            <button
              key={p.sym}
              type="button"
              onClick={() => setSelected(p)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                selected.sym === p.sym
                  ? "bg-emerald-500 text-black"
                  : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden h-[260px]">
          <div ref={chartRef} className="tradingview-widget-container w-full h-full" />
        </div>
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden h-[260px]">
          <div ref={gaugeRef} className="tradingview-widget-container w-full h-full" />
        </div>
      </div>
    </div>
  );
}
