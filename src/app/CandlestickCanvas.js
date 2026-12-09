"use client";

import React, { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { formatExactPrice } from "./chartHelpers";

export default function CandlestickCanvas({ candles = [], loading = false }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const geo = useMemo(() => {
    if (!Array.isArray(candles) || candles.length === 0) return null;
    const w = 760;
    const h = 300;
    const volH = 50;
    const priceH = h - volH - 12;

    const maxP = Math.max(...candles.map((c) => c.high));
    const minP = Math.min(...candles.map((c) => c.low));
    const spanP = maxP - minP || maxP * 0.01 || 1;
    const maxV = Math.max(...candles.map((c) => c.volume || 0), 1);

    const stepX = w / candles.length;
    const bodyW = Math.max(2.5, Math.min(10, stepX * 0.65));

    const bars = candles.map((c, i) => {
      const cx = i * stepX + stepX / 2;
      const yHigh = 8 + ((maxP - c.high) / spanP) * (priceH - 16);
      const yLow = 8 + ((maxP - c.low) / spanP) * (priceH - 16);
      const yOpen = 8 + ((maxP - c.open) / spanP) * (priceH - 16);
      const yClose = 8 + ((maxP - c.close) / spanP) * (priceH - 16);
      return {
        ...c,
        cx,
        yHigh,
        yLow,
        yTop: Math.min(yOpen, yClose),
        bodyH: Math.max(1.5, Math.abs(yClose - yOpen)),
        isUp: c.close >= c.open,
        vBarH: ((c.volume || 0) / maxV) * (volH - 6),
      };
    });

    return { w, h, priceH, maxP, minP, bodyW, bars };
  }, [candles]);

  const active =
    geo && hoverIdx !== null && geo.bars[hoverIdx]
      ? geo.bars[hoverIdx]
      : geo?.bars[geo.bars.length - 1] || null;

  return (
    <div className="space-y-2">
      {active && (
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-emerald-200/75">
          <span>O: <b className="text-white">{formatExactPrice(active.open)}</b></span>
          <span>H: <b className="text-emerald-400">{formatExactPrice(active.high)}</b></span>
          <span>L: <b className="text-red-400">{formatExactPrice(active.low)}</b></span>
          <span>C: <b className="text-white">{formatExactPrice(active.close)}</b></span>
        </div>
      )}

      <div className="relative h-64 sm:h-72 w-full select-none">
        {loading && candles.length === 0 ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-emerald-300/70">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading real-time OHLCV candles...</span>
          </div>
        ) : !geo ? (
          <div className="h-full flex items-center justify-center text-xs text-emerald-200/50">
            No historical candles indexed for this pool yet.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${geo.w} ${geo.h}`}
            className="w-full h-full overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
              const idx = Math.min(geo.bars.length - 1, Math.floor((relX / rect.width) * geo.bars.length));
              setHoverIdx(idx);
            }}
          >
            {[0.15, 0.5, 0.85].map((ratio) => {
              const y = geo.priceH * ratio;
              const pVal = geo.maxP - ratio * (geo.maxP - geo.minP);
              return (
                <g key={ratio}>
                  <line x1={0} y1={y} x2={geo.w} y2={y} stroke="rgba(16,185,129,0.12)" strokeDasharray="3 3" />
                  <text x={geo.w - 4} y={y - 3} textAnchor="end" fill="rgba(167,243,208,0.45)" fontSize="9" fontFamily="monospace">
                    {formatExactPrice(pVal)}
                  </text>
                </g>
              );
            })}

            {geo.bars.map((b, i) => {
              const color = b.isUp ? "#10b981" : "#ef4444";
              return (
                <g key={i}>
                  <line x1={b.cx} y1={b.yHigh} x2={b.cx} y2={b.yLow} stroke={color} strokeWidth="1.2" />
                  <rect x={b.cx - geo.bodyW / 2} y={b.yTop} width={geo.bodyW} height={b.bodyH} fill={color} rx="1" />
                  <rect
                    x={b.cx - geo.bodyW / 2}
                    y={geo.h - b.vBarH}
                    width={geo.bodyW}
                    height={b.vBarH}
                    fill={b.isUp ? "rgba(16,185,129,0.28)" : "rgba(239,68,68,0.28)"}
                  />
                </g>
              );
            })}

            {hoverIdx !== null && geo.bars[hoverIdx] && (
              <line
                x1={geo.bars[hoverIdx].cx}
                y1={0}
                x2={geo.bars[hoverIdx].cx}
                y2={geo.h}
                stroke="rgba(255,255,255,0.3)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
