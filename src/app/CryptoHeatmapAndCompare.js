"use client";

import React, { useEffect, useState } from "react";
import { Columns, LayoutGrid, RefreshCw } from "lucide-react";
import AnalyzerChart from "./AnalyzerChart";
import { formatExactPrice } from "./chartHelpers";
import { fetchBinanceKlines } from "./useChartHistory";
import { normalizeRealCandles } from "./chartNormalization";

// Binance 24h tickers; data-api.binance.vision is Binance's public mirror where api.binance.com is blocked
async function fetchTickers() {
  for (const host of ["https://api.binance.com", "https://data-api.binance.vision"]) {
    try {
      const r = await fetch(`${host}/api/v3/ticker/24hr`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const all = await r.json();
      if (Array.isArray(all) && all.length > 0) return all;
    } catch {}
  }
  return null;
}

const toCandles = (rows) =>
  normalizeRealCandles(
    rows.map((k) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[7] || 0), // USDT volume
    }))
  );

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
  const [heatState, setHeatState] = useState("loading"); // loading | ok | failed
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const loadCompare = async () => {
      try {
        const [r1, r2] = await Promise.all([
          fetchBinanceKlines(`${preset.left}USDT`, "15m", 300),
          fetchBinanceKlines(`${preset.right}USDT`, "15m", 300),
        ]);
        if (cancelled) return;
        setLeftBars(toCandles(r1));
        setRightBars(toCandles(r2));
      } catch {} finally {
        if (!cancelled) setLoading(false);
      }
    };
    // A new pair never shows the previous pair's candles while it loads
    setLeftBars([]);
    setRightBars([]);
    setLoading(true);
    loadCompare();
    const id = setInterval(loadCompare, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [preset]);

  useEffect(() => {
    if (mode !== "heatmap") return;
    let cancelled = false;
    const load = () => fetchTickers().then((all) => {
        if (cancelled) return;
        if (!all) {
          setHeatState((s) => (s === "ok" ? s : "failed"));
          return;
        }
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
        setHeatState("ok");
      });
    load();
    const id = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            [preset.left, leftBars],
            [preset.right, rightBars],
          ].map(([sym, bars]) => (
            <div key={sym} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2">
              <div className="flex items-center justify-between text-xs font-black px-1 mb-1">
                <span className="text-white">{sym} / USDT · 15m</span>
                {bars.length > 0 && <span className="text-emerald-400 font-mono">{formatExactPrice(bars.at(-1).close)}</span>}
              </div>
              <AnalyzerChart
                candles={bars}
                loading={loading}
                intervalSec={900}
                showPanes={false}
                emptyText="Binance could not be reached from this network. Real candles load on the next refresh (30s)."
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {heatTiles.length === 0 && (
            <div className="col-span-full h-40 flex items-center justify-center gap-2 text-xs text-emerald-300/70">
              {heatState === "failed" ? (
                "Binance could not be reached from this network. Live prices load on the next refresh (30s)."
              ) : (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Loading live Binance prices…
                </>
              )}
            </div>
          )}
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
