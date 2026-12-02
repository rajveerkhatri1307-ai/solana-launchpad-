"use client";

import React from "react";

export default function InteractiveChartCanvas({ bars, chartType, up, hoverIdx, setHoverIdx, fmtPrice }) {
  if (!Array.isArray(bars) || bars.length === 0) {
    return <div className="h-64 flex items-center justify-center text-emerald-300/60 text-xs">Loading live price bars...</div>;
  }

  const W = 680;
  const H = 260;
  const PAD_R = 78;
  const PRICE_H = 195;
  const VOL_TOP = 205;
  const VOL_H = 48;
  const plotW = W - PAD_R - 8;

  const highs = bars.map((b) => b.h);
  const lows = bars.map((b) => b.l);
  const vols = bars.map((b) => Number(b.v || 0));
  const maxP = Math.max(...highs);
  const minP = Math.min(...lows);
  const span = maxP - minP || maxP * 0.02 || 1;
  const maxV = Math.max(...vols, 1);

  const toY = (p) => 12 + ((maxP - p) / span) * (PRICE_H - 18);
  const toX = (i) => 6 + (i / Math.max(1, bars.length - 1)) * (plotW - 12);
  const stepW = plotW / Math.max(1, bars.length);
  const candleW = Math.max(3, Math.min(11, stepW * 0.65));

  const lastBar = bars.at(-1);
  const liveY = toY(lastBar.c);
  const lastUp = lastBar.c >= lastBar.o;

  const linePts = bars.map((b, i) => `${toX(i).toFixed(1)},${toY(b.c).toFixed(1)}`).join(" ");
  const areaPts = `6,${PRICE_H} ${linePts} ${toX(bars.length - 1).toFixed(1)},${PRICE_H}`;

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const relX = ((clientX - rect.left) / rect.width) * W;
    const idx = Math.max(0, Math.min(bars.length - 1, Math.round((relX / plotW) * (bars.length - 1))));
    setHoverIdx(idx);
  };

  const activeBar = hoverIdx >= 0 && bars.at(hoverIdx) ? bars.at(hoverIdx) : null;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      onMouseMove={handleMove}
      onTouchMove={handleMove}
      onMouseLeave={() => setHoverIdx(-1)}
      className="w-full h-64 sm:h-72 select-none touch-pan-y cursor-crosshair"
    >
      <defs>
        <linearGradient id="royalAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={up ? "#10b981" : "#f87171"} stopOpacity="0.32" />
          <stop offset="100%" stopColor={up ? "#10b981" : "#f87171"} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {[0, 0.25, 0.5, 0.75, 1].map((r, idx) => {
        const y = 12 + r * (PRICE_H - 18);
        const priceVal = maxP - r * span;
        return (
          <g key={idx}>
            <line x1="0" y1={y} x2={plotW} y2={y} stroke="#10b981" strokeOpacity="0.1" strokeWidth="1" />
            <text x={plotW + 6} y={y + 3} fill="#6ee7b7" fillOpacity="0.65" fontSize="9" fontFamily="monospace">
              {fmtPrice(priceVal)}
            </text>
          </g>
        );
      })}

      {/* Bottom Volume Histogram */}
      <line x1="0" y1={VOL_TOP - 4} x2={plotW} y2={VOL_TOP - 4} stroke="#10b981" strokeOpacity="0.15" strokeWidth="1" />
      {bars.map((b, i) => {
        const cx = toX(i);
        const isGreen = b.c >= b.o;
        const barH = Math.max(2, (Number(b.v || 0) / maxV) * VOL_H);
        return (
          <rect
            key={"v-" + i}
            x={cx - candleW / 2}
            y={VOL_TOP + VOL_H - barH}
            width={candleW}
            height={barH}
            fill={isGreen ? "#10b981" : "#f43f5e"}
            fillOpacity="0.38"
            rx="1"
          />
        );
      })}

      {chartType === "line" ? (
        <>
          <polygon points={areaPts} fill="url(#royalAreaGrad)" />
          <polyline fill="none" stroke={up ? "#10b981" : "#f87171"} strokeWidth="2.2" points={linePts} />
        </>
      ) : (
        bars.map((b, i) => {
          const cx = toX(i);
          const isGreen = b.c >= b.o;
          const color = isGreen ? "#10b981" : "#f43f5e";
          const yTop = Math.min(toY(b.o), toY(b.c));
          const bodyH = Math.max(2, Math.abs(toY(b.c) - toY(b.o)));
          return (
            <g key={i}>
              <line x1={cx} y1={toY(b.h)} x2={cx} y2={toY(b.l)} stroke={color} strokeWidth="1.2" />
              <rect x={cx - candleW / 2} y={yTop} width={candleW} height={bodyH} fill={color} rx="1" />
            </g>
          );
        })
      )}

      {/* Live Current Price Dotted Line + Right Axis Pill */}
      <line x1="0" y1={liveY} x2={plotW} y2={liveY} stroke={lastUp ? "#10b981" : "#f43f5e"} strokeWidth="1" strokeDasharray="3 3" />
      <rect x={plotW + 2} y={liveY - 8} width={PAD_R - 4} height="16" rx="3" fill={lastUp ? "#10b981" : "#f43f5e"} />
      <text x={plotW + 6} y={liveY + 3} fill="#000000" fontSize="9" fontWeight="900" fontFamily="monospace">
        {fmtPrice(lastBar.c)}
      </text>

      {/* Interactive Crosshair */}
      {activeBar && (
        <g>
          <line x1={toX(hoverIdx)} y1="4" x2={toX(hoverIdx)} y2={H - 4} stroke="#a7f3d0" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />
          <line x1="0" y1={toY(activeBar.c)} x2={plotW} y2={toY(activeBar.c)} stroke="#a7f3d0" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx={toX(hoverIdx)} cy={toY(activeBar.c)} r="4" fill="#ffffff" stroke="#10b981" strokeWidth="2" />
        </g>
      )}
    </svg>
  );
}
