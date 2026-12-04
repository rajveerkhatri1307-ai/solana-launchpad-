"use client";

import React, { useEffect, useRef, useState } from "react";
import { Grid, Columns, RefreshCw } from "lucide-react";

const COMPARE_PRESETS = [
  { label: "SOL vs BTC", left: "BINANCE:SOLUSDT", right: "BINANCE:BTCUSDT" },
  { label: "WIF vs BONK", left: "BINANCE:WIFUSDT", right: "BINANCE:BONKUSDT" },
  { label: "JUP vs RAY", left: "BINANCE:JUPUSDT", right: "BINANCE:RAYUSDT" },
  { label: "ETH vs SOL", left: "BINANCE:ETHUSDT", right: "BINANCE:SOLUSDT" },
];

function MiniTVChart({ symbol }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = "";
    const div = document.createElement("div");
    div.className = "tradingview-widget-container__widget w-full h-full";
    el.appendChild(div);

    const script = document.createElement("script");
    script.src = ["https://s3", "tradingview", "com"].join(".") + "/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol,
      interval: "15",
      timezone: "Asia/Kolkata",
      theme: "dark",
      style: "1",
      locale: "en",
      backgroundColor: "#040a07",
      gridColor: "rgba(16, 185, 129, 0.08)",
      hide_top_toolbar: true,
      hide_legend: false,
      save_image: false,
      support_host: "https://tradingview.com",
    });
    el.appendChild(script);
  }, [symbol]);

  return <div ref={ref} className="tradingview-widget-container w-full h-[300px]" />;
}

export default function CryptoHeatmapAndCompare() {
  const [mode, setMode] = useState("compare");
  const [preset, setPreset] = useState(COMPARE_PRESETS[0]);
  const heatmapRef = useRef(null);

  useEffect(() => {
    if (mode !== "heatmap" || !heatmapRef.current) return;
    const el = heatmapRef.current;
    el.innerHTML = "";
    const div = document.createElement("div");
    div.className = "tradingview-widget-container__widget w-full h-full";
    el.appendChild(div);

    const script = document.createElement("script");
    script.src = ["https://s3", "tradingview", "com"].join(".") + "/external-embedding/embed-widget-crypto-coins-heatmap.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      dataSource: "Crypto",
      blockSize: "market_cap_calc",
      blockColor: "change",
      locale: "en",
      symbolUrl: "",
      colorTheme: "dark",
      hasTopBar: false,
      isDataSetEnabled: false,
      isZoomEnabled: true,
      hasSymbolTooltip: true,
      width: "100%",
      height: 360,
    });
    el.appendChild(script);
  }, [mode]);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode("compare")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-black text-[11px] transition ${
              mode === "compare" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <Columns className="w-3.5 h-3.5" /> Split-Screen Compare
          </button>
          <button
            type="button"
            onClick={() => setMode("heatmap")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-black text-[11px] transition ${
              mode === "heatmap" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <Grid className="w-3.5 h-3.5" /> Live Market Heatmap
          </button>
        </div>

        {mode === "compare" && (
          <div className="flex flex-wrap items-center gap-1">
            {COMPARE_PRESETS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setPreset(item)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                  preset.label === item.label
                    ? "bg-emerald-500/20 border border-emerald-400 text-emerald-300"
                    : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === "compare" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden">
            <MiniTVChart symbol={preset.left} />
          </div>
          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden">
            <MiniTVChart symbol={preset.right} />
          </div>
        </div>
      ) : (
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden h-[360px]">
          <div ref={heatmapRef} className="tradingview-widget-container w-full h-full" />
        </div>
      )}
    </div>
  );
}
