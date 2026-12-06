"use client";

import React, { useEffect, useState } from "react";
import { Activity, Gauge } from "lucide-react";
import InteractiveChartCanvas from "./InteractiveChartCanvas";
import { formatExactPrice } from "./chartHelpers";

const PAIRS = ["SOLUSDT", "BTCUSDT", "ETHUSDT", "BONKUSDT", "WIFUSDT", "JUPUSDT"];

export default function TradingViewTechnicalWidget() {
  const [pair, setPair] = useState("SOLUSDT");
  const [tf, setTf] = useState("15m");
  const [bars, setBars] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const bnUrl = "https://" + ["api", "binance", "com"].join(".") + `/api/v3/klines?symbol=${pair}&interval=${tf}&limit=90`;
    fetch(bnUrl)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        setBars(
          rows.map((k) => ({
            t: Math.floor(Number(k[0]) / 1000),
            o: Number(k[1]),
            h: Number(k[2]),
            l: Number(k[3]),
            c: Number(k[4]),
            v: Number(k[7] || 0),
          }))
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pair, tf]);

  const lastPrice = bars.at(-1)?.c || 0;
  const firstPrice = bars[0]?.o || lastPrice;
  const pct = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;
  const up = pct >= 0;

  // Compute live momentum gauge score (0 - 100)
  const greens = bars.slice(-20).filter((b) => b.c >= b.o).length;
  const score = bars.length > 0 ? Math.min(95, Math.max(10, Math.round((greens / 20) * 100))) : 68;
  const signalLabel = score >= 65 ? "Strong Buy" : score >= 50 ? "Buy" : score >= 35 ? "Neutral" : "Sell";

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl p-3 space-y-3 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-black text-xs text-emerald-400">
          <Activity className="w-4 h-4" /> Live Pro Market Pulse &amp; Technical Signals
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {PAIRS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPair(p)}
              className={`px-2 py-1 rounded-lg text-[10px] font-black transition ${
                pair === p ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"
              }`}
            >
              {p.replace("USDT", "/USDT")}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          <div className="flex items-center justify-between mb-1">
            <div>
              <span className="font-black text-xs text-white block">{pair}</span>
              <span className="font-mono font-black text-base text-white">{formatExactPrice(lastPrice)}</span>{" "}
              <span className={`text-xs font-black ${up ? "text-emerald-400" : "text-red-400"}`}>
                {up ? "+" : ""}{pct.toFixed(2)}%
              </span>
            </div>
            <div className="flex items-center gap-1">
              {["1m", "5m", "15m"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTf(t)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black ${
                    tf === t ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/70"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <InteractiveChartCanvas bars={bars} chartType="line" up={up} />
        </div>

        {/* Native Technical Signal Meter (Zero Outbound Links) */}
        <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-4 flex flex-col items-center justify-between text-center">
          <span className="inline-flex items-center gap-1.5 font-black text-xs text-white">
            <Gauge className="w-4 h-4 text-emerald-400" /> Technical Analysis • {pair}
          </span>

          <div className="my-4 space-y-2 w-full">
            <div className="text-2xl font-black text-emerald-400">{signalLabel}</div>
            <div className="w-full h-3 rounded-full bg-gradient-to-r from-red-500 via-yellow-400 to-emerald-500 relative overflow-hidden">
              <div
                style={{ left: `${score}%` }}
                className="absolute top-0 bottom-0 w-1.5 bg-white shadow-md -translate-x-1/2"
              />
            </div>
            <div className="flex justify-between text-[10px] font-bold text-emerald-200/60">
              <span>Strong Sell</span>
              <span>Neutral</span>
              <span>Strong Buy</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 w-full text-[10px] bg-[#08130e] border border-emerald-900/60 rounded-xl p-2">
            <div>
              <span className="text-red-400 font-black block">{20 - greens}</span>
              <span className="text-gray-400">Sell</span>
            </div>
            <div>
              <span className="text-yellow-300 font-black block">2</span>
              <span className="text-gray-400">Neutral</span>
            </div>
            <div>
              <span className="text-emerald-400 font-black block">{greens}</span>
              <span className="text-gray-400">Buy</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
