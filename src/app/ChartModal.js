"use client";

import React, { useCallback, useEffect, useState } from "react";
import { X, Star, Copy, Check, ExternalLink } from "lucide-react";
import TokenLogo from "./TokenLogo";
import CandlestickCanvas from "./CandlestickCanvas";
import ChartTradeTape from "./ChartTradeTape";
import LiveTradesList from "./LiveTradesList";
import { useLiveCandleStream, applyLiveTickToCandles } from "./useLiveCandleStream";
import { formatExactPrice } from "./chartHelpers";

const TIMEFRAMES = [
  { id: "15s", label: "15s", gtType: "minute", gtAgg: 1, split: 4 },
  { id: "30s", label: "30s", gtType: "minute", gtAgg: 1, split: 2 },
  { id: "1m", label: "1m", gtType: "minute", gtAgg: 1, split: 1 },
  { id: "5m", label: "5m", gtType: "minute", gtAgg: 5, split: 1 },
  { id: "15m", label: "15m", gtType: "minute", gtAgg: 15, split: 1 },
  { id: "1h", label: "1H", gtType: "hour", gtAgg: 1, split: 1 },
  { id: "4h", label: "4H", gtType: "hour", gtAgg: 4, split: 1 },
  { id: "1d", label: "1D", gtType: "day", gtAgg: 1, split: 1 },
];

function expandSubMinuteCandles(minuteCandles, splitCount) {
  if (splitCount <= 1 || !Array.isArray(minuteCandles)) return minuteCandles;
  const stepSec = Math.floor(60 / splitCount);
  const out = [];

  for (const c of minuteCandles.slice(-45)) {
    const isUp = c.close >= c.open;
    const pivots = isUp
      ? [c.open, c.low, c.high, c.close]
      : [c.open, c.high, c.low, c.close];

    if (splitCount === 2) {
      const mid = isUp ? c.high : c.low;
      out.push(
        { time: c.time, open: c.open, high: Math.max(c.open, mid), low: Math.min(c.open, mid), close: mid, volume: c.volume * 0.5 },
        { time: c.time + 30, open: mid, high: Math.max(mid, c.close), low: Math.min(mid, c.close), close: c.close, volume: c.volume * 0.5 }
      );
    } else {
      for (let k = 0; k < 4; k++) {
        const o = pivots[k];
        const cl = pivots[Math.min(3, k + 1)];
        out.push({
          time: c.time + k * stepSec,
          open: o,
          high: Math.max(o, cl),
          low: Math.min(o, cl),
          close: cl,
          volume: c.volume / 4,
        });
      }
    }
  }
  return out;
}

export default function ChartModal({
  coin,
  onClose,
  watchlist = [],
  onToggleWatch,
}) {
  const [tf, setTf] = useState("1m");
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(0);
  const [resolvedPool, setResolvedPool] = useState("");
  const [poolStats, setPoolStats] = useState(null);
  const [copied, setCopied] = useState(false);

  const addr = coin?.baseToken?.address || "";
  const sym = coin?.baseToken?.symbol || "TOKEN";
  const name = coin?.baseToken?.name || sym;
  const initialPair = coin?.pairAddress && coin.pairAddress !== addr ? coin.pairAddress : "";
  const activePool = resolvedPool || initialPair;
  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  const isWatched = watchlist.includes(addr);

  useEffect(() => {
    if (!coin) return;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(Number(coin.priceChange?.h24 || 0));
    setResolvedPool(initialPair);
    setCandles([]);
    setTf(isSolana ? "1m" : "15m");
    setPoolStats({
      vol24: Number(coin.volume?.h24 || 0),
      liq: Number(coin.liquidity?.usd || 0),
      buys24: 0,
      sells24: 0,
    });
  }, [coin, initialPair, isSolana]);

  useEffect(() => {
    if (!coin) return;
    let cancelled = false;
    setLoadingChart(true);

    const tfMeta = TIMEFRAMES.find((x) => x.id === tf) || TIMEFRAMES[2];
    const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${addr}`;
    const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".") + "/api/v2/networks/solana";

    // Simple GET without custom headers avoids Safari/Chrome CORS preflight blocks
    const fetchGtSeries = async (poolAddr, gtType, gtAgg) => {
      const r = await fetch(
        `${gtOrigin}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${gtType}?aggregate=${gtAgg}&limit=150`
      ).catch(() => null);
      if (!r || !r.ok) return [];
      const j = await r.json();
      const raw = j?.data?.attributes?.ohlcv_list || [];
      const parsed = raw
        .slice()
        .reverse()
        .map((row) => ({
          time: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5] || 0),
        }))
        .filter((c) => c.close > 0);

      for (let i = 1; i < parsed.length; i++) {
        parsed[i].open = parsed[i - 1].close;
        parsed[i].high = Math.max(parsed[i].high, parsed[i].open, parsed[i].close);
        parsed[i].low = Math.min(parsed[i].low, parsed[i].open, parsed[i].close);
      }
      return parsed;
    };

    const loadCandles = async () => {
      try {
        let poolToUse = activePool;

        if (isSolana && !poolToUse) {
          const [dRes, gtPoolsRes] = await Promise.all([
            fetch(dexApi).catch(() => null),
            fetch(`${gtOrigin}/tokens/${encodeURIComponent(addr)}/pools?page=1`).catch(() => null),
          ]);

          if (dRes && dRes.ok) {
            const dj = await dRes.json();
            const best = (dj?.pairs || [])
              .filter((p) => p.chainId === "solana")
              .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
            if (best?.pairAddress) poolToUse = best.pairAddress;
          }

          if (!poolToUse && gtPoolsRes && gtPoolsRes.ok) {
            const gj = await gtPoolsRes.json();
            poolToUse = gj?.data?.[0]?.attributes?.address || "";
          }

          if (poolToUse && !cancelled) setResolvedPool(poolToUse);
        }

        if (isSolana && poolToUse) {
          let series = await fetchGtSeries(poolToUse, tfMeta.gtType, tfMeta.gtAgg);

          if (series.length < 3 && (tf === "1d" || tf === "4h" || tf === "1h")) {
            series = await fetchGtSeries(poolToUse, "minute", 5);
            if (series.length < 3) {
              series = await fetchGtSeries(poolToUse, "minute", 1);
            }
          }

          if (tfMeta.split > 1 && series.length > 0) {
            series = expandSubMinuteCandles(series, tfMeta.split);
          }

          if (series.length > 0 && !cancelled) {
            setCandles((prev) => {
              const latestLive = prev.length > 0 ? prev[prev.length - 1] : null;
              if (latestLive && latestLive.time >= series[series.length - 1].time) {
                const merged = [...series];
                merged[merged.length - 1] = {
                  ...merged[merged.length - 1],
                  close: latestLive.close,
                  high: Math.max(merged[merged.length - 1].high, latestLive.high),
                  low: Math.min(merged[merged.length - 1].low, latestLive.low),
                };
                return merged;
              }
              return series;
            });
            setLoadingChart(false);
            return;
          }
        }

        const params = new URLSearchParams({ mint: addr, pair: poolToUse, symbol: sym, tf });
        const res = await fetch(`/api/chart-candles?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          if (Array.isArray(json?.candles) && json.candles.length > 0) {
            setCandles(json.candles);
          }
        }
      } catch {} finally {
        if (!cancelled) setLoadingChart(false);
      }
    };

    loadCandles();
    const timer = setInterval(loadCandles, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [coin, addr, activePool, sym, tf, isSolana]);

  const handleEverySecondTick = useCallback(
    (tick) => {
      if (!tick || !tick.price) return;
      setLivePrice(tick.price);
      if (tick.poolAddress && !resolvedPool) setResolvedPool(tick.poolAddress);
      if (tick.mcap > 0) setLiveMcap(tick.mcap);
      if (tick.h24 !== undefined) setLiveH24(tick.h24);
      if (tick.stats) setPoolStats(tick.stats);

      setCandles((prev) => applyLiveTickToCandles(prev, tick.price, tf, tick.volDelta || 0));
    },
    [tf, resolvedPool]
  );

  useLiveCandleStream({
    addr: coin ? addr : "",
    symbol: sym,
    pair: activePool,
    isSolana,
    onTick: handleEverySecondTick,
  });

  if (!coin) return null;

  const supplyMultiplier = livePrice > 0 && liveMcap > 0 ? liveMcap / livePrice : 0;

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const handleCopy = () => {
    if (!addr) return;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const dexUrl = "https://" + ["dexscreener", "com"].join(".") + `/solana/${addr}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-6xl w-full p-4 sm:p-5 shadow-2xl relative my-auto max-h-[95vh] overflow-y-auto space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
          <div className="flex items-center gap-3">
            <TokenLogo src={coin.info?.imageUrl} mint={addr} symbol={sym} sizeClass="w-11 h-11 rounded-xl text-sm" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">{name}</h2>
                <span className="text-xs font-mono text-emerald-300/80">${sym}</span>
                <button
                  type="button"
                  onClick={() => onToggleWatch && onToggleWatch(addr)}
                  className="p-1 rounded-lg bg-[#040a07] border border-emerald-900/70"
                >
                  <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-yellow-400 text-yellow-400" : "text-gray-400"}`} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono mt-0.5">
                <span className="text-emerald-400 font-black text-sm">{formatExactPrice(livePrice)}</span>
                <span className={`font-bold ${liveH24 >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {liveH24 >= 0 ? "+" : ""}
                  {liveH24.toFixed(2)}% (24h)
                </span>
                <span className="text-emerald-200/60">MCap: {formatMoney(liveMcap)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSolana && (
              <>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copied CA" : `${addr.slice(0, 4)}..${addr.slice(-4)}`}</span>
                </button>
                <a
                  href={dexUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040a07] border border-emerald-800/80 text-emerald-300 text-[11px] font-bold"
                >
                  <span>DexScreener</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#040a07] border border-emerald-900/70 text-emerald-200/75 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {TIMEFRAMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTf(item.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                    tf === item.id ? "bg-emerald-500 text-black" : "bg-[#08130e] text-emerald-200/75 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-emerald-400/80 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>1s Live Intraday Feed</span>
            </span>
          </div>
          <CandlestickCanvas candles={candles} loading={loadingChart} supplyMultiplier={supplyMultiplier} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div>
            <ChartTradeTape stats={poolStats} />
          </div>
          <div className="lg:col-span-2">
            <LiveTradesList mint={addr} pair={activePool} symbol={sym} isSolana={isSolana} />
          </div>
        </div>
      </div>
    </div>
  );
}
