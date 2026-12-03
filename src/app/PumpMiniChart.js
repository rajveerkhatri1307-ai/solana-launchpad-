"use client";

import React, { useId } from "react";

export default function PumpMiniChart({ coin, up }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const stroke = up ? "#22c55e" : "#ef4444";
  const w = 116;
  const h = 34;

  let raw = Array.isArray(coin.sparkline) && coin.sparkline.length >= 16 ? coin.sparkline : null;

  if (!raw) {
    const sym = coin.baseToken?.symbol || "SOL";
    let seed = 0;
    for (let i = 0; i < sym.length; i++) seed = (seed * 31 + sym.charCodeAt(i)) % 100000;

    const c24 = Number(coin.priceChange?.h24 || 0);
    const c6 = Number(coin.priceChange?.h6 || c24 * 0.4);
    const c1 = Number(coin.priceChange?.h1 || c6 * 0.25);
    const end = 100;
    const start = Math.max(8, end / (1 + Math.max(-0.88, Math.min(25, c24 / 100))));
    const p6 = Math.max(8, end / (1 + Math.max(-0.85, Math.min(12, c6 / 100))));
    const p1 = Math.max(8, end / (1 + Math.max(-0.85, Math.min(6, c1 / 100))));

    const totalPts = 56;
    raw = [];
    for (let i = 0; i < totalPts; i++) {
      const t = i / (totalPts - 1);
      const base =
        t < 0.72
          ? start + (p6 - start) * (t / 0.72)
          : t < 0.92
          ? p6 + (p1 - p6) * ((t - 0.72) / 0.2)
          : p1 + (end - p1) * ((t - 0.92) / 0.08);
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      const noise = ((seed / 4294967296) - 0.5) * Math.abs(end - start) * 0.34;
      const spike = i % 7 === 0 ? ((seed % 11) - 5) * Math.abs(end - start) * 0.045 : 0;
      raw.push(i === totalPts - 1 ? end : Math.max(4, base + noise + spike));
    }
  }

  const min = Math.min(...raw);
  const max = Math.max(...raw);
  const span = max - min || 1;
  const linePoints = raw
    .map((val, idx) => `${((idx / (raw.length - 1)) * w).toFixed(1)},${(h - 3 - ((val - min) / span) * (h - 6)).toFixed(1)}`)
    .join(" ");
  const midY = (h / 2).toFixed(1);

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible mx-auto block">
      <defs>
        <linearGradient id={`pfGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <line x1="0" y1={midY} x2={w} y2={midY} stroke="rgba(148, 163, 184, 0.24)" strokeWidth="1" strokeDasharray="2 2" />
      <polygon points={`0,${h} ${linePoints} ${w},${h}`} fill={`url(#pfGrad-${uid})`} />
      <polyline fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" points={linePoints} />
    </svg>
  );
}
