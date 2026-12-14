"use client";

import React, { useEffect, useRef } from "react";

export default function LiveTicker() {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // TradingView's widget is heavy: load it once the page itself is ready
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
    el.innerHTML = "";

    const widgetDiv = document.createElement("div");
    widgetDiv.className = "tradingview-widget-container__widget";
    el.appendChild(widgetDiv);

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      symbols: [
        { proName: "BINANCE:SOLUSDT", title: "Solana" },
        { proName: "BINANCE:BTCUSDT", title: "Bitcoin" },
        { proName: "BINANCE:ETHUSDT", title: "Ethereum" },
        { proName: "BINANCE:BONKUSDT", title: "BONK" },
        { proName: "BINANCE:WIFUSDT", title: "WIF" },
        { proName: "BINANCE:JUPUSDT", title: "Jupiter" },
        { proName: "BINANCE:RAYUSDT", title: "Raydium" },
        { proName: "BINANCE:PEPEUSDT", title: "PEPE" },
        { proName: "BINANCE:SUIUSDT", title: "SUI" },
      ],
      showSymbolLogo: true,
      isTransparent: true,
      displayMode: "adaptive",
      colorTheme: "dark",
      locale: "en",
    });
    el.appendChild(script);
    };
    const t = setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 4000 }) : start()), 2500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, []);

  return (
    <div className="bg-[#050d0a] border-b border-emerald-900/60 overflow-hidden h-[46px]">
      <div ref={containerRef} className="tradingview-widget-container w-full h-full" />
    </div>
  );
}
