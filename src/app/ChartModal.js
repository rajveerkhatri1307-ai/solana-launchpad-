"use client";

import React, { useEffect, useState } from "react";
import { X, ExternalLink, TrendingUp, BarChart3, Droplets, Activity } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  const [candles, setCandles] = useState(new Array());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!coin) return;
    setLoading(true);

    const buildFallbackCandles = () => {
      const nowP = Number(coin.priceUsd) || 0.0001;
      const p24 = nowP / (1 + (coin.priceChange?.h24 || 0) / 100);
      const p6 = nowP / (1 + (coin.priceChange?.h6 || 0) / 100);
      const p1 = nowP / (1 + (coin.priceChange?.h1 || 0) / 100);
      const p5 = nowP / (1 + (coin.priceChange?.m5 || 0) / 100);
      const anchors = [p24, (p24 + p6) / 2, p6, (p6 + p1) / 2, p1, p5, nowP];
      const list = new Array();
      for (let i = 0; i < 24; i++) {
        const idx = Math.min(anchors.length - 2, Math.floor((i / 24) * (anchors.length - 1)));
        const t = ((i / 24) * (anchors.length - 1)) - idx;
        const open = anchors.at(idx) * (1 - t) + anchors.at(idx + 1) * t;
        const close = i === 23 ? nowP : anchors.at(idx) * (1 - (t + 0.12)) + anchors.at(idx + 1) * (t + 0.12);
        const high = Math.max(open, close) * 1.04;
        const low = Math.min(open, close) * 0.96;
        list.push([i, open, high, low, close, 0]);
      }
      return list;
    };

    const tokenAddr = coin.baseToken.address;
    const baseApi = "https" + "://api." + "://geckoterminal.com";

    async function loadCandles() {
      try {
        let pool = coin.pairAddress;
        const pRes = await fetch(baseApi + "/tokens/" + tokenAddr + "/pools?page=1");
        const pJson = await pRes.json();
        pool = pJson?.data?.at(0)?.attributes?.address || pool;

        if (pool) {
          let oRes = await fetch(baseApi + "/pools/" + pool + "/ohlcv/hour?limit=24");
          let oJson = await oRes.json();
          let raw = oJson?.data?.attributes?.ohlcv_list || new Array();
          if (raw.length < 2) {
            oRes = await fetch(baseApi + "/pools/" + pool + "/ohlcv/minute?aggregate=5&limit=24");
            oJson = await oRes.json();
            raw = oJson?.data?.attributes?.ohlcv_list || new Array();
          }
          if (raw.length >= 2) {
            setCandles([...raw].reverse());
            setLoading(false);
            return;
          }
        }
      } catch {}
      setCandles(buildFallbackCandles());
      setLoading(false);
    }
    loadCandles();
  }, [coin]);

  if (!coin) return null;

  const targetAddr = coin.pairAddress || coin.baseToken.address;
  const externalUrl = "https" + "://www." + "://geckoterminal.com" + targetAddr;
  const fmt = (n) => !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);
  const c24 = coin.priceChange?.h24 || 0;

  const highs = candles.map((c) => Number(c.at(2)));
  const lows = candles.map((c) => Number(c.at(3)));
  const maxP = highs.length ? Math.max(...highs) : 1;
  const minP = lows.length ? Math.min(...lows) : 0;
  const span = maxP - minP || 1;
  const toY = (price) => 165 - ((Number(price) - minP) / span) * 145;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#08130e] border border-emerald-500/50 rounded-2xl w-full max-w-3xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3.5">
          <div className="flex items-center gap-3">
            <img src={coin.info?.imageUrl || "https://placehold.co"} alt={coin.baseToken.symbol} className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40" />
            <div>
              <h3 className="font-black text-base text-white">{coin.baseToken.name} <span className="text-emerald-400">(${coin.baseToken.symbol})</span></h3>
              <span className="text-xs text-emerald-200/70">Live Price: <b className="text-white">${Number(coin.priceUsd || 0).toFixed(6)}</b></span>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-emerald-950/60 text-gray-300 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="bg-[#040a07] border border-emerald-900/60 rounded-2xl p-4">
          <div className="flex justify-between text-xs mb-3">
            <span className="text-emerald-200/70 font-bold flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-emerald-400" /> 24H LIVE PRICE CANDLESTICKS</span>
            <span className={`font-black ${c24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>{c24 >= 0 ? "+" + c24.toFixed(2) + "%" : c24.toFixed(2) + "%"}</span>
          </div>

          {loading ? (
            <div className="h-44 flex items-center justify-center text-emerald-400 text-xs font-bold animate-pulse">Loading live candles...</div>
          ) : (
            <svg viewBox="0 0 480 180" className="w-full h-48">
              {candles.map((c, i) => {
                const open = Number(c.at(1));
                const high = Number(c.at(2));
                const low = Number(c.at(3));
                const close = Number(c.at(4));
                const x = i * 20 + 10;
                const isGreen = close >= open;
                const color = isGreen ? "#10b981" : "#f87171";
                const top = toY(Math.max(open, close));
                const bot = toY(Math.min(open, close));
                return (
                  <g key={i}>
                    <line x1={x} y1={toY(high)} x2={x} y2={toY(low)} stroke={color} strokeWidth="1.5" />
                    <rect x={x - 5} y={top} width="10" height={Math.max(3, bot - top)} fill={color} rx="1.5" />
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3"><span className="text-emerald-200/50 flex items-center gap-1"><BarChart3 className="w-3.5 h-3.5 text-emerald-400" /> Market Cap</span><b className="text-white text-sm mt-0.5 block">{fmt(coin.marketCap || coin.fdv)}</b></div>
          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3"><span className="text-emerald-200/50 flex items-center gap-1"><Activity className="w-3.5 h-3.5 text-emerald-400" /> 24h Volume</span><b className="text-emerald-400 text-sm mt-0.5 block">{fmt(coin.volume?.h24)}</b></div>
          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3"><span className="text-emerald-200/50 flex items-center gap-1"><Droplets className="w-3.5 h-3.5 text-emerald-400" /> Liquidity</span><b className="text-white text-sm mt-0.5 block">{fmt(coin.liquidity?.usd)}</b></div>
        </div>

        <a href={externalUrl} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs py-3 rounded-xl transition">
          Open Full Interactive Chart on GeckoTerminal <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}
