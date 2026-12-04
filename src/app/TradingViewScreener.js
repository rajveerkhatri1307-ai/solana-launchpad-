"use client";

import React, { useEffect, useRef } from "react";

export default function TradingViewScreener() {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.innerHTML = "";

    const widgetDiv = document.createElement("div");
    widgetDiv.className = "tradingview-widget-container__widget";
    el.appendChild(widgetDiv);

    const script = document.createElement("script");
    script.src = ["https://s3", "tradingview", "com"].join(".") + "/external-embedding/embed-widget-screener.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      width: "100%",
      height: 620,
      defaultColumn: "overview",
      screener_type: "crypto_mkt",
      displayCurrency: "USD",
      colorTheme: "dark",
      locale: "en",
      isTransparent: true,
    });
    el.appendChild(script);
  }, []);

  return (
    <div className="bg-[#08130e] border border-emerald-900/60 rounded-2xl overflow-hidden shadow-xl">
      <div className="px-4 py-2.5 bg-[#050d0a] border-b border-emerald-900/60 flex items-center justify-between text-xs">
        <span className="font-black text-white">pump.royal Global Crypto Market Screener</span>
        <span className="text-[10px] font-bold text-emerald-400">100% Verified Prices • Click Any Coin for Full Chart</span>
      </div>
      <div ref={containerRef} className="tradingview-widget-container w-full h-[620px]" />
    </div>
  );
}
