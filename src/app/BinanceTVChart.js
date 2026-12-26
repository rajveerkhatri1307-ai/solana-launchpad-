"use client";

import React, { useEffect, useRef } from "react";

// Binance's own chart for a big exchange coin: TradingView's chart of the Binance spot pair
// (e.g. BINANCE:BTCUSDT), the same candles binance.com shows. Loaded from TradingView's
// official embed script; nothing here is computed by CreateCrypto.
const TV_INTERVAL = { "1s": "1", "5s": "1", "15s": "1", "30s": "1", "1m": "1", "5m": "5", "15m": "15", "1h": "60", "4h": "240", "1d": "D" };

export default function BinanceTVChart({ pair, tf = "1d", height = 560 }) {
  const box = useRef(null);

  useEffect(() => {
    const el = box.current;
    if (!el || !pair) return undefined;
    el.innerHTML = "";
    const inner = document.createElement("div");
    inner.className = "tradingview-widget-container__widget";
    inner.style.height = "100%";
    inner.style.width = "100%";
    el.appendChild(inner);
    const s = document.createElement("script");
    s.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    s.type = "text/javascript";
    s.async = true;
    s.innerHTML = JSON.stringify({
      autosize: true,
      symbol: `BINANCE:${pair}`,
      interval: TV_INTERVAL[tf] || "D",
      timezone: "Etc/UTC",
      theme: "dark",
      style: "1",
      locale: "en",
      backgroundColor: "rgba(3, 10, 7, 1)",
      gridColor: "rgba(16, 185, 129, 0.06)",
      allow_symbol_change: false,
      hide_side_toolbar: false,
      withdateranges: true,
      details: false,
      calendar: false,
      studies: ["STD;EMA", "STD;RSI", "STD;MACD"],
      support_host: "https://www.tradingview.com",
    });
    el.appendChild(s);
    return () => {
      el.innerHTML = "";
    };
  }, [pair, tf]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-emerald-900/40" style={{ height }}>
      <div ref={box} className="tradingview-widget-container w-full h-full" />
      {/* TradingView's logo (bottom-left of the chart area) and snapshot button (top-right) open
          tradingview.com: transparent covers keep visitors on the site; the chart works as before */}
      <div aria-hidden className="absolute z-10" style={{ left: 52, bottom: 24, width: 96, height: 52 }} />
      <div aria-hidden className="absolute z-10" style={{ right: 0, top: 0, width: 48, height: 40 }} />
    </div>
  );
}
