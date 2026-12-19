"use client";

import React from "react";
import { useTheme, cyanize } from "./theme";

// Site-wide illumination: emerald-and-gold aurora flames around the screen edges and a glowing rim,
// painted once (static), plus one slow drifting wash. Many big animated layers over the whole page
// made phones lag, so only the wash moves.

const FLAMES = [
  // [position classes, size, gradient, animation]
  ["-top-24 left-[8%]", "w-[460px] h-[270px]", "radial-gradient(ellipse at top, rgba(16,185,129,0.62) 0%, rgba(251,191,36,0.3) 40%, rgba(4,10,7,0) 74%)", "ambSurge 2.7s ease-in-out infinite"],
  ["-top-28 left-1/2 -ml-[310px]", "w-[620px] h-[300px]", "radial-gradient(ellipse at top, rgba(110,231,183,0.7) 0%, rgba(16,185,129,0.34) 45%, rgba(4,10,7,0) 76%)", "ambSurge 3.4s ease-in-out infinite 0.5s"],
  ["-top-24 right-[8%]", "w-[460px] h-[270px]", "radial-gradient(ellipse at top, rgba(20,184,166,0.6) 0%, rgba(251,191,36,0.28) 40%, rgba(4,10,7,0) 74%)", "ambSurge 3.0s ease-in-out infinite 1.1s"],
  ["-bottom-24 left-[10%]", "w-[500px] h-[280px]", "radial-gradient(ellipse at bottom, rgba(16,185,129,0.64) 0%, rgba(245,158,11,0.3) 42%, rgba(4,10,7,0) 75%)", "ambSurgeUp 3.1s ease-in-out infinite 0.4s"],
  ["-bottom-28 left-1/2 -ml-[330px]", "w-[660px] h-[310px]", "radial-gradient(ellipse at bottom, rgba(52,211,153,0.7) 0%, rgba(5,150,105,0.36) 48%, rgba(4,10,7,0) 76%)", "ambSurgeUp 2.6s ease-in-out infinite 1.0s"],
  ["-bottom-24 right-[10%]", "w-[500px] h-[280px]", "radial-gradient(ellipse at bottom, rgba(20,184,166,0.62) 0%, rgba(251,191,36,0.3) 42%, rgba(4,10,7,0) 75%)", "ambSurgeUp 3.6s ease-in-out infinite 0.8s"],
  ["top-[14%] -left-28", "w-[290px] h-[460px]", "radial-gradient(ellipse at left, rgba(16,185,129,0.64) 0%, rgba(251,191,36,0.28) 42%, rgba(4,10,7,0) 75%)", "ambSide 2.9s ease-in-out infinite 0.3s"],
  ["bottom-[14%] -left-28", "w-[290px] h-[460px]", "radial-gradient(ellipse at left, rgba(52,211,153,0.62) 0%, rgba(20,184,166,0.3) 45%, rgba(4,10,7,0) 75%)", "ambSide 3.7s ease-in-out infinite 1.2s"],
  ["top-[14%] -right-28", "w-[290px] h-[460px]", "radial-gradient(ellipse at right, rgba(52,211,153,0.64) 0%, rgba(251,191,36,0.28) 42%, rgba(4,10,7,0) 75%)", "ambSideR 3.2s ease-in-out infinite 0.6s"],
  ["bottom-[14%] -right-28", "w-[290px] h-[460px]", "radial-gradient(ellipse at right, rgba(16,185,129,0.62) 0%, rgba(20,184,166,0.3) 45%, rgba(4,10,7,0) 75%)", "ambSideR 2.8s ease-in-out infinite 1.4s"],
];

export default function AmbientGlow() {
  const light = useTheme() === "light";
  const paint = (css) => (light ? cyanize(css) : css);
  return (
    <div aria-hidden="true" className="amb-root pointer-events-none fixed inset-0 z-[1] overflow-hidden">

      {/* Aurora wash drifting across the top */}
      <div
        className="absolute -top-40 left-[-10%] w-[120%] h-[420px]"
        style={{
          background: paint("radial-gradient(40% 60% at 25% 30%, rgba(16,185,129,0.28), transparent 70%), radial-gradient(35% 55% at 70% 25%, rgba(251,191,36,0.18), transparent 70%), radial-gradient(30% 50% at 50% 10%, rgba(45,212,191,0.22), transparent 70%)"),
          animation: "ambDrift 14s ease-in-out infinite",
        }}
      />

      {FLAMES.map(([pos, size, bg, anim], i) => (
        <div key={i} className={`amb-static absolute ${pos} ${size} rounded-full`} style={{ background: paint(bg), opacity: 0.85 }} />
      ))}

      {/* Glowing rim around the whole screen (opacity-only flicker) */}
      <div
        className="amb-static absolute inset-0"
        style={{
          boxShadow: paint("inset 0 0 110px rgba(16,185,129,0.38), inset 0 0 36px rgba(251,191,36,0.2)"),
          opacity: 0.85,
        }}
      />
    </div>
  );
}
