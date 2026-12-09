"use client";

import React, { useMemo, useState } from "react";
import { RefreshCw, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

function formatCandleTime(unixSec) {
  if (!unixSec) return "";
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const mon = d.toLocaleString("en-US", { month: "short" });
  const day = d.getDate();
  return `${mon} ${day} ${hh}:${mm}`;
}

function formatMcapCompact(v) {
  const n = Number(v || 0);
  if (!n) return "$0";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(0);
}

function computeEma(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

export default function CandlestickCanvas({ candles = [], loading = false, supplyMultiplier = 0 }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const [showEma, setShowEma] = useState(true);
  const [mcapMode, setMcapMode] = useState(false);
  const [chartStyle, setChartStyle] = useState("candles");
  const [visibleCount, setVisibleCount] = useState(90);

  const mult = mcapMode && supplyMultiplier > 0 ? supplyMultiplier : 1;
  const fmtVal = (v) => (mcapMode && supplyMultiplier > 0 ? formatMcapCompact(v) : formatExactPrice(v));

  const slicedCandles = useMemo(() => {
    if (!Array.isArray(candles) || candles.length === 0) return [];
    return candles.slice(-visibleCount);
  }, [candles, visibleCount]);

  const geo = useMemo(() => {
    if (slicedCandles.length === 0) return null;
    const w = 960;
    const h = 380;
    const volH = 62;
    const priceH = h - volH - 18;

    const scaled = slicedCandles.map((c) => ({
      ...c,
      open: c.open * mult,
      high: c.high * mult,
      low: c.low * mult,
      close: c.close * mult,
    }));

    const closes = scaled.map((c) => c.close);
    const ema9 = computeEma(closes, 9);
    const ema21 = computeEma(closes, 21);

    const maxP = Math.max(...scaled.map((c) => c.high));
    const minP = Math.min(...scaled.map((c) => c.low));
    const spanP = maxP - minP || maxP * 0.01 || 1;
    const maxV = Math.max(...scaled.map((c) => c.volume || 0), 1);

    const stepX = (w - 82) / scaled.length;
    const bodyW = Math.max(3, Math.min(14, stepX * 0.68));
    const toY = (val) => 12 + ((maxP - val) / spanP) * (priceH - 24);

    const bars = scaled.map((c, i) => {
      const cx = i * stepX + stepX / 2;
      const yOpen = toY(c.open);
      const yClose = toY(c.close);
      return {
        ...c,
        cx,
        yHigh: toY(c.high),
        yLow: toY(c.low),
        yClose,
        yTop: Math.min(yOpen, yClose),
        bodyH: Math.max(1.8, Math.abs(yClose - yOpen)),
        isUp: c.close >= c.open,
        vBarH: ((c.volume || 0) / maxV) * (volH - 8),
        yEma9: toY(ema9[i]),
        yEma21: toY(ema21[i]),
      };
    });

    const ema9Pts = bars.map((b) => `${b.cx.toFixed(1)},${b.yEma9.toFixed(1)}`).join(" ");
    const ema21Pts = bars.map((b) => `${b.cx.toFixed(1)},${b.yEma21.toFixed(1)}`).join(" ");
    const closeLinePts = bars.map((b) => `${b.cx.toFixed(1)},${b.yClose.toFixed(1)}`).join(" ");
    const areaPts = `${bars[0].cx.toFixed(1)},${priceH} ${closeLinePts} ${bars[bars.length - 1].cx.toFixed(1)},${priceH}`;
    const latestBar = bars[bars.length - 1];

    return { w, h, priceH, maxP, minP, bodyW, bars, latestBar, ema9Pts, ema21Pts, closeLinePts, areaPts };
  }, [slicedCandles, mult]);

  const active =
    geo && hoverIdx !== null && geo.bars[hoverIdx]
      ? geo.bars[hoverIdx]
      : geo?.latestBar || null;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        {active ? (
          <div className="flex flex-wrap items-center gap-3 text-emerald-200/80">
            <span>O: <b className="text-white">{fmtVal(active.open)}</b></span>
            <span>H: <b className="text-emerald-400">{fmtVal(active.high)}</b></span>
            <span>L: <b className="text-red-400">{fmtVal(active.low)}</b></span>
            <span>C: <b className="text-white">{fmtVal(active.close)}</b></span>
            <span className="text-emerald-300/65">{formatCandleTime(active.time)}</span>
          </div>
        ) : (
          <span />
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex bg-[#08130e] border border-emerald-900/60 rounded-lg p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setChartStyle("candles")}
              className={`px-2 py-0.5 rounded ${chartStyle === "candles" ? "bg-emerald-500 text-black" : "text-gray-400"}`}
            >
              Candles
            </button>
            <button
              type="button"
              onClick={() => setChartStyle("line")}
              className={`px-2 py-0.5 rounded ${chartStyle === "line" ? "bg-emerald-500 text-black" : "text-gray-400"}`}
            >
              Line
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
              showEma ? "bg-sky-500/20 border-sky-400/50 text-sky-300" : "bg-[#08130e] border-emerald-900/60 text-gray-400"
            }`}
          >
            EMA 9/21
          </button>

          {supplyMultiplier > 0 && (
            <button
              type="button"
              onClick={() => setMcapMode((m) => !m)}
              className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#08130e] border border-emerald-900/60 text-emerald-300 hover:border-emerald-500"
            >
              {mcapMode ? "View: MCap" : "View: Price"}
            </button>
          )}

          <div className="flex items-center bg-[#08130e] border border-emerald-900/60 rounded-lg p-0.5">
            <button
              type="button"
              title="Zoom In"
              onClick={() => setVisibleCount((c) => Math.max(25, c - 20))}
              className="p-1 text-emerald-300 hover:text-white"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Zoom Out"
              onClick={() => setVisibleCount((c) => Math.min(120, c + 20))}
              className="p-1 text-emerald-300 hover:text-white"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Reset Zoom"
              onClick={() => setVisibleCount(90)}
              className="p-1 text-emerald-300 hover:text-white"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      <div className="relative h-80 sm:h-96 w-full select-none bg-[#030806] rounded-xl border border-emerald-950/80 p-1">
        {loading && candles.length === 0 ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-emerald-300/70">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading verified on-chain OHLCV candles...</span>
          </div>
        ) : !geo ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1">
            <span className="text-xs font-bold text-emerald-200/70">
              Waiting for verified on-chain trades
            </span>
            <span className="text-[10px] text-emerald-200/45">
              Zero synthetic or fake candles generated — real bars appear automatically once swaps occur.
            </span>
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${geo.w} ${geo.h}`}
            className="w-full h-full overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const chartAreaW = rect.width * ((geo.w - 82) / geo.w);
              const relX = Math.max(0, Math.min(chartAreaW, e.clientX - rect.left));
              const idx = Math.min(geo.bars.length - 1, Math.floor((relX / chartAreaW) * geo.bars.length));
              setHoverIdx(idx);
            }}
          >
            {[0.1, 0.35, 0.6, 0.85].map((ratio) => {
              const y = geo.priceH * ratio;
              const pVal = geo.maxP - ratio * (geo.maxP - geo.minP);
              return (
                <g key={ratio}>
                  <line x1={0} y1={y} x2={geo.w - 80} y2={y} stroke="rgba(16,185,129,0.10)" strokeDasharray="3 3" />
                  <text x={geo.w - 4} y={y + 3} textAnchor="end" fill="rgba(167,243,208,0.5)" fontSize="9.5" fontFamily="monospace">
                    {fmtVal(pVal)}
                  </text>
                </g>
              );
            })}

            {chartStyle === "candles" ? (
              geo.bars.map((b, i) => {
                const color = b.isUp ? "#10b981" : "#ef4444";
                return (
                  <g key={i}>
                    <line x1={b.cx} y1={b.yHigh} x2={b.cx} y2={b.yLow} stroke={color} strokeWidth="1.25" />
                    <rect x={b.cx - geo.bodyW / 2} y={b.yTop} width={geo.bodyW} height={b.bodyH} fill={color} rx="1" />
                  </g>
                );
              })
            ) : (
              <g>
                <polygon points={geo.areaPts} fill={geo.latestBar?.isUp ? "rgba(16,185,129,0.14)" : "rgba(239,68,68,0.14)"} />
                <polyline
                  fill="none"
                  stroke={geo.latestBar?.isUp ? "#10b981" : "#ef4444"}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={geo.closeLinePts}
                />
              </g>
            )}

            {geo.bars.map((b, i) => (
              <rect
                key={`v_${i}`}
                x={b.cx - geo.bodyW / 2}
                y={geo.h - b.vBarH}
                width={geo.bodyW}
                height={b.vBarH}
                fill={b.isUp ? "rgba(16,185,129,0.32)" : "rgba(239,68,68,0.32)"}
              />
            ))}

            {showEma && geo.bars.length >= 4 && (
              <g>
                <polyline fill="none" stroke="#38bdf8" strokeWidth="1.35" points={geo.ema9Pts} />
                <polyline fill="none" stroke="#f59e0b" strokeWidth="1.35" points={geo.ema21Pts} />
              </g>
            )}

            {geo.latestBar && (
              <g>
                <line
                  x1={0}
                  y1={geo.latestBar.yClose}
                  x2={geo.w - 80}
                  y2={geo.latestBar.yClose}
                  stroke={geo.latestBar.isUp ? "#10b981" : "#ef4444"}
                  strokeWidth="1"
                  strokeDasharray="4 3"
                />
                <rect
                  x={geo.w - 78}
                  y={geo.latestBar.yClose - 9}
                  width={78}
                  height={18}
                  rx="4"
                  fill={geo.latestBar.isUp ? "#10b981" : "#ef4444"}
                />
                <text
                  x={geo.w - 39}
                  y={geo.latestBar.yClose + 3}
                  textAnchor="middle"
                  fill="#040a07"
                  fontSize="8.5"
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  {fmtVal(geo.latestBar.close)}
                </text>
              </g>
            )}

            {hoverIdx !== null && geo.bars[hoverIdx] && (
              <g>
                <line
                  x1={geo.bars[hoverIdx].cx}
                  y1={0}
                  x2={geo.bars[hoverIdx].cx}
                  y2={geo.h}
                  stroke="rgba(255,255,255,0.3)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <line
                  x1={0}
                  y1={geo.bars[hoverIdx].yClose}
                  x2={geo.w - 80}
                  y2={geo.bars[hoverIdx].yClose}
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
