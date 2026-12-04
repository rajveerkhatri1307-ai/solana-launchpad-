"use client";

import React, { useCallback, useRef, useState } from "react";
import { Zap, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { useLiveExchangeStream } from "./useLiveExchangeStream";

const WATCH_SYMS = new Set(["SOL", "BTC", "ETH", "BONK", "WIF", "JUP", "RAY", "PEPE", "DOGE", "SUI", "POPCAT", "BOME", "PNUT", "TRUMP", "SHIB", "AVAX"]);

export default function LiveTradeTapeAndMovers({ onChart }) {
  const [tape, setTape] = useState([]);
  const prevRef = useRef({});

  const onTicks = useCallback((updates) => {
    const newEvents = [];
    const now = Date.now();

    Object.entries(updates).forEach(([sym, info]) => {
      const prev = prevRef.current[sym];
      prevRef.current[sym] = info.price;
      if (!prev || prev === info.price) return;

      const deltaPct = ((info.price - prev) / prev) * 100;
      if (WATCH_SYMS.has(sym) || Math.abs(deltaPct) >= 0.08) {
        newEvents.push({
          id: `${sym}-${now}-${Math.random().toString(36).slice(2, 6)}`,
          sym,
          price: info.price,
          pct24: info.pct24,
          vol: info.vol,
          up: info.price > prev,
          deltaPct,
        });
      }
    });

    if (newEvents.length > 0) {
      setTape((old) => [...newEvents.slice(0, 6), ...old].slice(0, 14));
    }
  }, []);

  useLiveExchangeStream(onTicks);

  const fmtPrice = (p) =>
    p >= 1 ? `$${p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : p >= 0.01 ? `$${p.toFixed(4)}` : `$${p.toFixed(7)}`;

  return (
    <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl p-2.5 shadow-xl space-y-2 text-xs">
      <div className="flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1.5 font-black text-[11px] text-emerald-300">
          <Zap className="w-3.5 h-3.5 text-yellow-400 animate-pulse" /> LIVE EXECUTION TAPE (REAL-TIME TICKS)
        </span>
        <span className="text-[10px] font-bold text-emerald-200/60">Click any flash to open chart</span>
      </div>

      {tape.length === 0 ? (
        <div className="py-2 px-2 text-[11px] text-emerald-300/70">Listening for live exchange price ticks...</div>
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {tape.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() =>
                onChart &&
                onChart({
                  pairAddress: `${ev.sym}USDT`,
                  baseToken: { address: ev.sym, name: ev.sym, symbol: ev.sym },
                  info: { imageUrl: "" },
                  priceUsd: ev.price,
                  priceChange: { m5: 0, h1: 0, h6: 0, h24: Number(ev.pct24.toFixed(2)) },
                  volume: { h24: Math.round(ev.vol) },
                  liquidity: { usd: Math.round(ev.vol * 0.35) },
                  marketCap: Math.round(ev.vol * 4),
                })
              }
              className={`shrink-0 px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all duration-300 ${
                ev.up
                  ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow-sm shadow-emerald-500/20"
                  : "bg-red-500/20 border-red-400/70 text-red-200 shadow-sm shadow-red-500/20"
              }`}
            >
              {ev.up ? (
                <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )}
              <span className="font-black text-white text-[11px]">{ev.sym}</span>
              <span className={`font-mono font-black text-[11px] ${ev.up ? "text-emerald-300" : "text-red-300"}`}>
                {fmtPrice(ev.price)}
              </span>
              <span className={`text-[9px] font-black px-1 rounded ${ev.up ? "bg-emerald-500/30 text-emerald-300" : "bg-red-500/30 text-red-300"}`}>
                {ev.up ? "▲" : "▼"} {Math.abs(ev.deltaPct).toFixed(2)}%
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
