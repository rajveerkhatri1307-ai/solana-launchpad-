"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, Copy, Check, Calculator } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [usdAmt, setUsdAmt] = useState("100");
  const containerRef = useRef(null);

  const mint = coin?.baseToken?.address || "";
  const symbol = coin?.baseToken?.symbol || "SOL";
  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "") || "SOL";

  useEffect(() => {
    setImgFailed(false);
    if (!coin || !containerRef.current) return;

    const el = containerRef.current;
    el.innerHTML = "";

    const widgetDiv = document.createElement("div");
    widgetDiv.id = "tv_royal_chart_" + Date.now();
    widgetDiv.style.width = "100%";
    widgetDiv.style.height = "100%";
    el.appendChild(widgetDiv);

    const tvSymbol = cleanSym === "USDT" || cleanSym === "USDC" ? "BINANCE:SOLUSDT" : `BINANCE:${cleanSym}USDT`;

    const initWidget = () => {
      if (window.TradingView && document.getElementById(widgetDiv.id)) {
        new window.TradingView.widget({
          autosize: true,
          symbol: tvSymbol,
          interval: "15",
          timezone: "Asia/Kolkata",
          theme: "dark",
          style: "1",
          locale: "en",
          toolbar_bg: "#050d0a",
          enable_publishing: false,
          allow_symbol_change: false,
          hide_side_toolbar: false,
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
  }, [coin, cleanSym]);

  if (!coin) return null;

  const name = coin.baseToken?.name || symbol;
  const imgUrl = coin.info?.imageUrl || "";
  const nowPrice = Number(coin.priceUsd || 0);
  const c24 = Number(coin.priceChange?.h24 || 0);
  const c6 = Number(coin.priceChange?.h6 || c24 * 0.5);
  const c1 = Number(coin.priceChange?.h1 || c24 * 0.15);
  const c5m = Number(coin.priceChange?.m5 || 0);
  const up = c24 >= 0;

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);
  const fmtPrice = (p) =>
    !p ? "—" : p >= 1 ? "$" + p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "$" + p.toFixed(6);

  const estTokens =
    nowPrice > 0 && Number(usdAmt) > 0
      ? (Number(usdAmt) / nowPrice).toLocaleString("en-US", { maximumFractionDigits: 2 })
      : "—";

  const periods = [
    { label: "5M", val: c5m },
    { label: "1H", val: c1 },
    { label: "6H", val: c6 },
    { label: "24H", val: c24 },
  ];

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col">
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {imgUrl && !imgFailed ? (
              <img src={imgUrl} alt={symbol} onError={() => setImgFailed(true)} className="w-9 h-9 rounded-lg object-cover border border-emerald-500/40 shrink-0" />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-400 text-sm shrink-0">
                {symbol.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm text-white truncate">
                  {name} <span className="text-emerald-400">(${symbol})</span>
                </h3>
                <span className={`text-[11px] font-black px-1.5 py-0.5 rounded ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                  {up ? "+" + c24.toFixed(1) + "%" : c24.toFixed(1) + "%"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(mint);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-300 mt-0.5"
              >
                <span>CA: {mint.length > 18 ? `${mint.slice(0, 6)}...${mint.slice(-6)}` : mint}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy CA"}</span>
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 sm:p-4 space-y-3 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">{fmtPrice(nowPrice)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          <div ref={containerRef} className="w-full h-[360px] sm:h-[430px] bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="grid grid-cols-4 gap-1.5">
              {periods.map((p) => (
                <div key={p.label} className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2 text-center">
                  <span className="text-[10px] text-emerald-200/50 block">{p.label}</span>
                  <b className={p.val >= 0 ? "text-emerald-400" : "text-red-400"}>
                    {p.val >= 0 ? "+" + p.val.toFixed(1) + "%" : p.val.toFixed(1) + "%"}
                  </b>
                </div>
              ))}
            </div>

            <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-200/80">
                <Calculator className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Value: $</span>
                <input
                  type="number"
                  min="1"
                  value={usdAmt}
                  onChange={(e) => setUsdAmt(e.target.value)}
                  className="w-16 bg-[#08130e] border border-emerald-800/70 rounded-lg px-2 py-1 text-white font-bold outline-none"
                />
                <span>=</span>
              </div>
              <b className="text-emerald-400 text-xs truncate">{estTokens} {symbol}</b>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
