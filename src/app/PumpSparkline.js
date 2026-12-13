"use client";

import React, { useId } from "react";
import { useSparklineSeries } from "./useSparklineSeries";

export default function PumpSparkline({
  mint = "",
  pair = "",
  symbol = "",
  price = 0,
  change24h = 0,
  data = null,
  width = 136,
  height = 40,
}) {
  const gradId = useId().replace(/:/g, "");
  const series = useSparklineSeries({
    mint,
    pair,
    symbol,
    livePrice: price,
    initialPoints: data,
  });

  const isPositive = Number(change24h) >= 0;
  const strokeColor = isPositive ? "#0ecb81" : "#f6465d";

  if (!Array.isArray(series) || series.length < 2) {
    return (
      <div
        style={{ width: `${width}px`, height: `${height}px` }}
        className="flex items-center justify-center opacity-35"
      >
        <div className="w-full h-[1px] bg-emerald-500/40" />
      </div>
    );
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  for (const v of series) {
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  const span = maxVal - minVal || minVal * 0.01 || 1;
  const padX = 4;
  const padY = 5;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = series.map((val, idx) => {
    const x = padX + (idx / (series.length - 1)) * innerW;
    const norm = (val - minVal) / span;
    const y = padY + innerH - norm * innerH;
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  });

  const linePoints = coords.map((pt) => `${pt.x},${pt.y}`).join(" ");
  const firstPt = coords.at(0);
  const lastPt = coords.at(-1);
  const areaPoints = `${firstPt.x},${height} ${linePoints} ${lastPt.x},${height}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible select-none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      <polygon points={areaPoints} fill={`url(#${gradId})`} />

      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={linePoints}
      />

      {lastPt && (
        <circle
          cx={lastPt.x}
          cy={lastPt.y}
          r="2.3"
          fill={strokeColor}
        />
      )}
    </svg>
  );
}
