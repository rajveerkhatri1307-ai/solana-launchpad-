"use client";

import React, { useEffect, useRef } from "react";

export default function TradingViewBox({ symbol }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.innerHTML = "";

    const widgetDiv = document.createElement("div");
    widgetDiv.id = "tv_royal_" + Date.now();
    widgetDiv.style.width = "100%";
    widgetDiv.style.height = "100%";
    el.appendChild(widgetDiv);

    const initWidget = () => {
      if (window.TradingView && document.getElementById(widgetDiv.id)) {
        new window.TradingView.widget({
          autosize: true,
          symbol: `BINANCE:${symbol}USDT`,
          interval: "15",
          timezone: "Asia/Kolkata",
          theme: "dark",
          style: "1",
          locale: "en",
          toolbar_bg: "#050d0a",
          enable_publishing: false,
          allow_symbol_change: false,
          withdateranges: true,
          backgroundColor: "#040a07",
          gridColor: "rgba(16, 185, 129, 0.08)",
          container_id: widgetDiv.id,
        });
      }
    };

    if (window.TradingView) {
      initWidget();
    } else {
      const script = document.createElement("script");
      script.src = "https://" + ["s3", "tradingview", "com"].join(".") + "/tv.js";
      script.async = true;
      script.onload = initWidget;
      document.head.appendChild(script);
    }

    return () => {
      if (el) el.innerHTML = "";
    };
  }, [symbol]);

  return <div ref={containerRef} className="w-full h-[350px] sm:h-[400px] bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden" />;
}
