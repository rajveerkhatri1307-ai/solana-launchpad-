"use client";

import React, { useEffect, useState } from "react";
import { Columns, LayoutGrid, RefreshCw } from "lucide-react";
import InteractiveChartCanvas from "./InteractiveChartCanvas";
import { formatExactPrice } from "./chartHelpers";

const COMPARE_PRESETS = [
  { label: "SOL vs BTC", left: "SOL", right: "BTC" },
  { label: "WIF vs BONK", left: "WIF", right: "BONK" },
  { label: "JUP vs RAY", left: "JUP", right: "RAY" },
  { label: "ETH vs SOL", left: "ETH", right: "SOL" },
];

const HEATMAP_SYMBOLS = ["BTC", "ETH", "SOL", "XRP", "BNB", "DOGE", "ADA", "AVAX", "LINK", "SUI", "PEPE", "WIF", "BONK", "JUP", "RAY", "APT"];

export default function CryptoHeatmapAndCompare({ onChart }) {
  const [mode, setMode] = useState("compare");
  const [preset, setPreset] = useState(COMPARE_PRESETS[0]);
  const [leftBars, setLeftBars] = useState([]);
  const [rightBars, setRightBars] = useState([]);
  const [heatTiles, setHeatTiles] = useState([]);
  const [loading, setLoading] = useState(true);

  const bnOrigin = "https://" + ["api", "binance", "com"].join(".") + "/api/v3";

  useEffect(() => {
    let cancelled = false;
    const loadCompare = async () => {
      setLoading(true);
      try {
        const [r1, r2] = await Promise.all([
          fetch(`${bnOrigin}/klines?symbol=${preset.left}USDT&interval=15m&limit=100`).then((r) => (r.ok ? r.json() : [])),
          fetch(`${bnOrigin}/klines?symbol=${preset.right}USDT&interval=15m&limit=100`).then((r) => (r.ok ? r.json() : [])),
        ]);
        if (cancelled) return;
        const mapK = (rows) =>
          (Array.isArray(rows) ? rows : []).map((k) => ({
            t: Math.floor(Number(k[0]) / 1000),
            o: Number(k[1]),
            h: Number(k[2]),
            l: Number(k[3]),
            c: Number(k[4]),
            v: Number(k[7] || 0),
          }));
        setLeftBars(mapK(r1));
        setRightBars(mapK(r2));
      } catch {} finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadCompare();
    return () => {
      cancelled = true;
    };
  }, [preset]);

  useEffect(() => {
    if (mode !== "heatmap") return;
    let cancelled = false;
    fetch(`${bnOrigin}/ticker/24hr`)
      .then((r) => (r.ok ? r.json() : []))
      .then((all) => {
        if (cancelled || !Array.isArray(all)) return;
        const tiles = HEATMAP_SYMBOLS.map((sym) => {
          const hit = all.find((x) => x.symbol === `${sym}USDT`);
          return {
            symbol: sym,
            price: Number(hit?.lastPrice || 0),
            pct: Number(hit?.priceChangePercent || 0),
            vol: Number(hit?.quoteVolume || 0),
          };
        }).filter((t) => t.price > 0);
        setHeatTiles(tiles);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode]);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-2.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode("compare")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition ${
              mode === "compare" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <Columns className="w-3.5 h-3.5" /> Split-Screen Compare
          </button>
          <button
            type="button"
            onClick={() => setMode("heatmap")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition ${
              mode === "heatmap" ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/75"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Live Market Heatmap
          </button>
        </div>

        {mode === "compare" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {COMPARE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setPreset(p)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                  preset.label === p.label ? "bg-emerald-500/25 border border-emerald-400 text-emerald-300" : "bg-[#040a07] border border-emerald-900/70 text-gray-400 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === "compare" ? (
        loading ? (
          <div className="h-[310px] flex items-center justify-center gap-2 text-xs text-emerald-300/75">
            <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" /> Syncing {preset.label}...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2">
              <div className="flex items-center justify-between text-xs font-black px-1 mb-1">
                <span className="text-white">{preset.left} / USDT</span>
                <span className="text-emerald-400 font-mono">{formatExactPrice(leftBars.at(-1)?.c)}</span>
              </div>
              <InteractiveChartCanvas bars={leftBars} chartType="candles" up={(leftBars.at(-1)?.c || 0) >= (leftBars[0]?.o || 0)} />
            </div>

            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2">
              <div className="flex items-center justify-between text-xs font-black px-1 mb-1">
                <span className="text-white">{preset.right} / USDT</span>
                <span className="text-emerald-400 font-mono">{formatExactPrice(rightBars.at(-1)?.c)}</span>
              </div>
              <InteractiveChartCanvas bars={rightBars} chartType="candles" up={(rightBars.at(-1)?.c || 0) >= (rightBars[0]?.o || 0)} />
            </div>
          </div>
        )
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {heatTiles.map((t) => {
            const up = t.pct >= 0;
            return (
              <div
                key={t.symbol}
                onClick={() =>
                  onChart &&
                  onChart({
                    pairAddress: `${t.symbol}USDT`,
                    baseToken: { address: t.symbol, name: t.symbol, symbol: t.symbol },
                    priceUsd: t.price,
                    priceChange: { h24: t.pct },
                    volume: { h24: t.vol },
                  })
                }
                className={`rounded-xl p-3 border cursor-pointer transition hover:scale-[1.01] ${
                  up
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    : "bg-red-500/15 border-red-500/40 text-red-200"
                }`}
              >
                <div className="flex items-center justify-between font-black text-xs text-white">
                  <span>{t.symbol}</span>
                  <span className={up ? "text-emerald-400" : "text-red-400"}>
                    {up ? "+" : ""}{t.pct.toFixed(2)}%
                  </span>
                </div>
                <div className="font-mono text-[11px] text-white/90 mt-1">{formatExactPrice(t.price)}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
