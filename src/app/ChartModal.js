"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Star,
  Copy,
  Check,
  ExternalLink,
  Bell,
  Trash2,
  RefreshCw,
  ArrowUpDown,
} from "lucide-react";
import TokenLogo from "./TokenLogo";
import { formatExactPrice } from "./chartHelpers";

const TIMEFRAMES = [
  { id: "1m", label: "1m" },
  { id: "5m", label: "5m" },
  { id: "15m", label: "15m" },
  { id: "1h", label: "1H" },
  { id: "4h", label: "4H" },
  { id: "1d", label: "1D" },
];

export default function ChartModal({
  coin,
  onClose,
  watchlist = [],
  onToggleWatch,
  alerts = [],
  onAddAlert,
  onDeleteAlert,
}) {
  const [tf, setTf] = useState("15m");
  const [candles, setCandles] = useState([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [livePrice, setLivePrice] = useState(0);
  const [liveMcap, setLiveMcap] = useState(0);
  const [liveH24, setLiveH24] = useState(0);
  const [hoverIdx, setHoverIdx] = useState(null);
  const [copied, setCopied] = useState(false);
  const [alertTarget, setAlertTarget] = useState("");
  const [swapSide, setSwapSide] = useState("buy");
  const [swapAmount, setSwapAmount] = useState("0.5");

  const svgRef = useRef(null);

  const addr = coin?.baseToken?.address || "";
  const sym = coin?.baseToken?.symbol || "TOKEN";
  const name = coin?.baseToken?.name || sym;
  const pair = coin?.pairAddress || "";
  const isSolana = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  const isWatched = watchlist.includes(addr);

  useEffect(() => {
    if (!coin) return;
    setLivePrice(Number(coin.priceUsd || 0));
    setLiveMcap(Number(coin.marketCap || coin.fdv || 0));
    setLiveH24(Number(coin.priceChange?.h24 || 0));
  }, [coin]);

  useEffect(() => {
    if (!coin) return;
    let cancelled = false;
    setLoadingChart(true);

    const loadCandles = async () => {
      try {
        const params = new URLSearchParams({ mint: addr, pair, symbol: sym, tf });
        const res = await fetch(`/api/chart-candles?${params.toString()}`, { cache: "no-store" });
        if (res.ok && !cancelled) {
          const json = await res.json();
          setCandles(Array.isArray(json?.candles) ? json.candles : []);
        }
      } catch {} finally {
        if (!cancelled) setLoadingChart(false);
      }
    };

    loadCandles();
    const refreshTimer = setInterval(loadCandles, 12000);
    return () => {
      cancelled = true;
      clearInterval(refreshTimer);
    };
  }, [coin, addr, pair, sym, tf]);

  useEffect(() => {
    if (!coin || !isSolana) return;
    const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${addr}`;

    const tick = async () => {
      try {
        const r = await fetch(dexApi, { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        const best = (j?.pairs || [])
          .filter((p) => p.chainId === "solana")
          .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];

        const p = Number(best?.priceUsd || 0);
        if (p > 0) {
          setLivePrice(p);
          if (best?.marketCap || best?.fdv) setLiveMcap(Number(best.marketCap || best.fdv));
          if (best?.priceChange?.h24 !== undefined) setLiveH24(Number(best.priceChange.h24));

          setCandles((prev) => {
            if (!Array.isArray(prev) || prev.length === 0) return prev;
            const copy = [...prev];
            const last = { ...copy[copy.length - 1] };
            last.close = p;
            if (p > last.high) last.high = p;
            if (p < last.low) last.low = p;
            copy[copy.length - 1] = last;
            return copy;
          });
        }
      } catch {}
    };

    const id = setInterval(tick, 1200);
    return () => clearInterval(id);
  }, [coin, addr, isSolana]);

  const chartGeometry = useMemo(() => {
    if (!Array.isArray(candles) || candles.length === 0) return null;
    const w = 760;
    const h = 320;
    const volH = 54;
    const priceH = h - volH - 12;

    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const vols = candles.map((c) => c.volume || 0);

    const maxP = Math.max(...highs);
    const minP = Math.min(...lows);
    const spanP = maxP - minP || maxP * 0.01 || 1;
    const maxV = Math.max(...vols, 1);

    const stepX = w / candles.length;
    const bodyW = Math.max(2.5, Math.min(10, stepX * 0.65));

    const bars = candles.map((c, i) => {
      const cx = i * stepX + stepX / 2;
      const yHigh = 8 + ((maxP - c.high) / spanP) * (priceH - 16);
      const yLow = 8 + ((maxP - c.low) / spanP) * (priceH - 16);
      const yOpen = 8 + ((maxP - c.open) / spanP) * (priceH - 16);
      const yClose = 8 + ((maxP - c.close) / spanP) * (priceH - 16);
      const isUp = c.close >= c.open;
      const vBarH = ((c.volume || 0) / maxV) * (volH - 6);

      return {
        ...c,
        cx,
        yHigh,
        yLow,
        yTop: Math.min(yOpen, yClose),
        bodyH: Math.max(1.5, Math.abs(yClose - yOpen)),
        isUp,
        vBarH,
      };
    });

    return { w, h, priceH, maxP, minP, bodyW, bars };
  }, [candles]);

  if (!coin) return null;

  const formatMoney = (n) => {
    const val = Number(n || 0);
    if (!val) return "$0";
    if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return "$" + (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return "$" + (val / 1e3).toFixed(1) + "K";
    return "$" + val.toFixed(0);
  };

  const activeBar =
    chartGeometry && hoverIdx !== null && chartGeometry.bars[hoverIdx]
      ? chartGeometry.bars[hoverIdx]
      : chartGeometry?.bars[chartGeometry.bars.length - 1] || null;

  const coinAlerts = alerts.filter((a) => a.addr === addr);

  const handleCopy = () => {
    if (!addr) return;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCreateAlert = (e) => {
    e.preventDefault();
    const target = Number(alertTarget);
    if (!target || target <= 0 || !onAddAlert) return;
    onAddAlert({
      id: `${addr}_${Date.now()}`,
      addr,
      symbol: sym,
      target,
      direction: target >= livePrice ? "above" : "below",
      triggered: false,
    });
    setAlertTarget("");
  };

  const dexUrl = "https://" + ["dexscreener", "com"].join(".") + `/solana/${addr}`;
  const swapUrl = isSolana
    ? swapSide === "buy"
      ? "https://" + ["jup", "ag"].join(".") + `/swap/SOL-${addr}`
      : "https://" + ["jup", "ag"].join(".") + `/swap/${addr}-SOL`
    : "https://" + ["www", "binance", "com"].join(".") + `/en/trade/${sym}_USDT`;
