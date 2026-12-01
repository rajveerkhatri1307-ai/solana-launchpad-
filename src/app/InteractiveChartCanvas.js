"use client";

import React from "react";

export default function InteractiveChartCanvas({ bars, chartType, up, hoverIdx, setHoverIdx, fmtPrice }) {
  if (!bars || bars.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-xs text-emerald-300/60 animate-pulse">
        Rendering market chart...
      </div>
    );
  }

  const highs = bars.map((b) => b.h);
  const lows = bars.map((b) => b.l);
  const maxP = Math.max(...highs);
  const minP = Math.min(...lows);
  const span = maxP - minP || maxP * 0.02 || 1;

  const W = 640;
  const H = 220;
  const plotW = 545;
  const padTop = 16;
  const padBot = 20;
  const plotH = H - padTop - padBot;

  const toY = (val) => Math.round(padTop + plotH - ((val - minP) / span) * plotH);
  const toX = (idx) => Math.round(14 + (idx / Math.max(bars.length - 1, 1)) * (plotW - 24));

  const gridLevels = [maxP, minP + span * 0.66, minP + span * 0.33, minP];
  const strokeCol = up ? "#10b981" : "#f87171";

  const linePts = bars.map((b, i) => `${toX(i)},${toY(b.c)}`).join(" ");
  const areaPts = `${toX(0)},${padTop + plotH} ${linePts} ${toX(bars.length - 1)},${padTop + plotH}`;
  const barW = Math.max(4, Math.min(9, Math.floor((plotW - 30) / bars.length) - 2));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-52 select-none" onMouseLeave={() => setHoverIdx(-1)}>
      <defs>
        <linearGradient id="royalChartGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeCol} stopOpacity="0.32" />
          <stop offset="100%" stopColor={strokeCol} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {gridLevels.map((lvl, i) => {
        const y = toY(lvl);
        return (
          <g key={i}>
            <line x1="10" y1={y} x2={plotW} y2={y} stroke="#10b981" strokeOpacity="0.14" strokeDasharray="3 3" />
            <text x={plotW + 8} y={y + 3} fill="#9ca3af" fontSize="9.5" fontFamily="monospace">
              {fmtPrice(lvl)}
            </text>
          </g>
        );
      })}

      {hoverIdx >= 0 && bars.at(hoverIdx) && (
        <line
          x1={toX(hoverIdx)}
          y1={padTop}
          x2={toX(hoverIdx)}
          y2={padTop + plotH}
          stroke="#ffffff"
          strokeOpacity="0.28"
          strokeDasharray="2 2"
        />
      )}

      {chartType === "candles" ? (
        bars.map((b, idx) => {
          const cx = toX(idx);
          const col = b.c >= b.o ? "#10b981" : "#f87171";
          const top = toY(Math.max(b.o, b.c));
          const bot = toY(Math.min(b.o, b.c));
          return (
            <g key={b.t || idx} onMouseEnter={() => setHoverIdx(idx)} className="cursor-crosshair">
              <rect x={cx - barW} y={padTop} width={barW * 2} height={plotH} fill="transparent" />
              <line x1={cx} y1={toY(b.h)} x2={cx} y2={toY(b.l)} stroke={col} strokeWidth="1.3" />
              <rect x={cx - Math.floor(barW / 2)} y={top} width={barW} height={Math.max(bot - top, 2)} fill={col} rx="1" />
            </g>
          );
        })
      ) : (
        <>
          <polygon points={areaPts} fill="url(#royalChartGrad)" />
          <polyline fill="none" stroke={strokeCol} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={linePts} />
          {bars.map((b, idx) => (
            <rect
              key={b.t || idx}
              x={toX(idx) - 5}
              y={padTop}
              width="10"
              height={plotH}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          ))}
        </>
      )}
    </svg>
  );
}

