"use client";

import React, { useEffect, useState } from "react";
import { X, Copy, Check, ExternalLink } from "lucide-react";

export default function ChartModal({ coin, onClose }) {
  const [copied, setCopied] = useState(false);
  const [candles, setCandles] = useState(new Array());
  const [loadingChart, setLoadingChart] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const mint = coin?.baseToken?.address || "";
  const symbol = coin?.baseToken?.symbol || "CRYPTO";

  useEffect(() => {
    setImgFailed(false);
    if (!mint) return;
    setLoadingChart(true);
    setCandles(new Array());

    const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const binanceUrl =
      "https://" +
      ["api", "binance", "com"].join(".") +
      `/api/v3/klines?symbol=${cleanSym}USDT&interval=15m&limit=60`;

    fetch(binanceUrl)
      .then((r) => (r.ok ? r.json() : new Array()))
      .then((raw) => {
        if (Array.isArray(raw) && raw.length > 0) {
          setCandles(
            raw.map((c) => ({
              t: c.at(0),
              o: Number(c.at(1)),
              h: Number(c.at(2)),
              l: Number(c.at(3)),
              c: Number(c.at(4)),
              v: Number(c.at(5)),
            }))
          );
        }
      })
      .catch(() => {})
      .finally(() => setLoadingChart(false));
  }, [mint, symbol]);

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

  const fmtPrice = (p) => {
    if (!p) return "—";
    if (p >= 1) return "$" + p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return "$" + p.toFixed(6);
  };

  const copyId = () => {
    navigator.clipboard.writeText(mint);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const p24 = nowPrice / (1 + c24 / 100 || 1);
  const p6 = nowPrice / (1 + c6 / 100 || 1);
  const p1 = nowPrice / (1 + c1 / 100 || 1);
  const p5 = nowPrice / (1 + c5m / 100 || 1);
  const fallbackPts = [p24, (p24 + p6) / 2, p6, (p6 + p1) / 2, p1, p5, nowPrice];

  const highs = candles.length ? candles.map((c) => c.h) : fallbackPts;
  const lows = candles.length ? candles.map((c) => c.l) : fallbackPts;
  const maxP = Math.max(...highs);
  const minP = Math.min(...lows);
  const span = maxP - minP || nowPrice * 0.05 || 1;
  const toY = (val) => Math.round(180 - ((val - minP) / span) * 150);

  const isSolMint = mint.length >= 32;
  const explorerUrl = isSolMint
    ? "https://" + ["solscan", "io"].join(".") + "/token/" + mint
    : "https://" + ["coinpaprika", "com"].join(".") + "/coin/" + mint;
  const meteoraUrl = "https://" + ["app", "meteora", "ag"].join(".");

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3">
      <div onClick={(e) => e.stopPropagation()} className="bg-[#08130e] border border-emerald-500/40 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#050d0a] border-b border-emerald-900/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {imgUrl && !imgFailed ? (
              <img
                src={imgUrl}
                alt={symbol}
                onError={() => setImgFailed(true)}
                className="w-9 h-9 rounded-lg object-cover border border-emerald-500/40 shrink-0"
              />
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
              <button type="button" onClick={copyId} className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-300 mt-0.5">
                <span>ID: {mint.length > 18 ? `${mint.slice(0, 6)}...${mint.slice(-6)}` : mint}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-4 gap-2 bg-[#040a07] border border-emerald-900/60 rounded-xl p-2.5 text-center">
            <div><span className="text-[10px] text-emerald-200/50 block">Live Price</span><b className="text-white">{fmtPrice(nowPrice)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Market Cap</span><b className="text-white">{fmtUsd(coin.marketCap || coin.fdv)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">24h Vol</span><b className="text-emerald-300">{fmtUsd(coin.volume?.h24)}</b></div>
            <div><span className="text-[10px] text-emerald-200/50 block">Est. Liquidity</span><b className="text-white">{fmtUsd(coin.liquidity?.usd)}</b></div>
          </div>

          <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
            <div className="flex justify-between text-[10px] text-emerald-200/60 mb-2">
              <span>{candles.length ? `Live 15M Candlesticks (${candles.length} Bars)` : loadingChart ? "Loading live candlesticks..." : "24H Trajectory (5m / 1h / 6h / 24h)"}</span>
              <span className="text-emerald-400 font-bold">High: {fmtPrice(maxP)} • Low: {fmtPrice(minP)}</span>
            </div>

            <svg viewBox="0 0 600 200" className="w-full h-48 overflow-visible">
              {candles.length > 0 ? (
                candles.map((c, idx) => {
                  const x = Math.round((idx / candles.length) * 580 + 10);
                  const isGreen = c.c >= c.o;
                  const col = isGreen ? "#10b981" : "#f87171";
                  const top = toY(Math.max(c.o, c.c));
                  const bot = toY(Math.min(c.o, c.c));
                  const h = Math.max(bot - top, 2);
                  return (
                    <g key={c.t || idx}>
                      <line x1={x + 3} y1={toY(c.h)} x2={x + 3} y2={toY(c.l)} stroke={col} strokeWidth="1.2" />
                      <rect x={x} y={top} width="6" height={h} fill={col} rx="1" />
                    </g>
                  );
                })
              ) : (
                <polyline
                  fill="none"
                  stroke={up ? "#10b981" : "#f87171"}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={fallbackPts.map((v, i) => `${Math.round((i / (fallbackPts.length - 1)) * 560 + 20)},${toY(v)}`).join(" ")}
                />
              )}
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a href={explorerUrl} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-[#040a07] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-300 font-bold py-2.5 rounded-xl">
              Market Explorer <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a href={meteoraUrl} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black py-2.5 rounded-xl">
              Open Meteora Pools <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
