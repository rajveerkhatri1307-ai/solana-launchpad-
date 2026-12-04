"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, Copy, Check, Star } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";
import { gradeCoin } from "./coinGrader";
import TokenAlertBox from "./TokenAlertBox";
import ChartFooterBar from "./ChartFooterBar";

function TradingViewCoinWidget({ symbol }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = "";
    const div = document.createElement("div");
    div.className = "tradingview-widget-container__widget w-full h-full";
    el.appendChild(div);

    const script = document.createElement("script");
    script.src = "https://tradingview.com";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: `BINANCE:${(symbol || "SOL").toUpperCase()}USDT`,
      interval: "D",
      timezone: "Asia/Kolkata",
      theme: "dark",
      style: "1",
      locale: "en",
      backgroundColor: "#040a07",
      gridColor: "rgba(16, 185, 129, 0.08)",
      hide_top_toolbar: false,
      allow_symbol_change: true,
      save_image: false,
      support_host: "https://tradingview.com",
    });
    el.appendChild(script);
  }, [symbol]);

  return <div ref={ref} className="tradingview-widget-container w-full h-[360px]" />;
}

export default function ChartModal({
  coin,
  onClose,
  watchlist = [],
  onToggleWatch,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [coin]);

  if (!coin) return null;

  const mint = coin.baseToken?.address || "";
  const pair = coin.pairAddress || mint;
  const symbol = coin.baseToken?.symbol || "SOL";
  const name = coin.baseToken?.name || symbol;
  const imgUrl = coin.info?.imageUrl || "";
  const isSolana = mint.length >= 32;
  const c24 = Number(coin.priceChange?.h24 || 0);
  const up = c24 >= 0;
  const rating = gradeCoin(coin);
  const starred = Array.isArray(watchlist) && watchlist.includes(mint);

  const fmtUsd = (n) =>
    !n ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

  const gtEmbedUrl = `https://geckoterminal.com{encodeURIComponent(pair)}?embed=1&info=0&swaps=0&grayscale=0&light_chart=0&chart_type=price&resolution=15m`;

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col my-auto">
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
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-black text-sm text-white truncate">{name} <span className="text-emerald-400">(${symbol})</span></h3>
                <span className={`text-[11px] font-black px-1.5 py-0.5 rounded shrink-0 ${up ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                  {up ? "+" + c24.toFixed(1) + "%" : c24.toFixed(1) + "%"}
                </span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded border shrink-0 ${rating.cls}`}>
                  {rating.grade} • {rating.label}
                </span>
              </div>
              <button type="button" onClick={() => { navigator.clipboard.writeText(mint); setCopied(true); setTimeout(() => setCopied(false), 1800); }} className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-300 mt-0.5">
                <span>CA: {mint.length > 18 ? `${mint.slice(0, 6)}...${mint.slice(-6)}` : mint}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy CA"}</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleWatch && (
              <button type="button" onClick={() => onToggleWatch(mint)} className="p-1.5 rounded-lg bg-[#08130e] border border-emerald-900/70 text-gray-400 hover:text-yellow-400">
                <Star className={`w-4 h-4 ${starred ? "fill-yellow-400 text-yellow-400" : ""}`} />
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-3 sm:p-4 space-y-2.5 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">{formatExactPrice(coin.priceUsd)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl overflow-hidden h-[360px] w-full">
            {isSolana ? (
              <iframe
                key={pair}
                src={gtEmbedUrl}
                title={`${symbol} Live Chart`}
                className="w-full h-full border-0"
                allow="clipboard-write"
              />
            ) : (
              <TradingViewCoinWidget symbol={symbol} />
            )}
          </div>

          <TokenAlertBox coin={coin} alerts={alerts} onAddAlert={onAddAlert} onDeleteAlert={onDeleteAlert} />

          <ChartFooterBar coin={coin} />
        </div>
      </div>
    </div>
  );
}
