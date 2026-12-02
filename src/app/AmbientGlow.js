"use client";

import React from "react";

export default function AmbientGlow() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Top Crown Emerald Aurora */}
      <div
        className="absolute -top-44 left-1/2 -translate-x-1/2 w-[900px] h-[420px] rounded-full animate-pulse"
        style={{
          background:
            "radial-gradient(circle, rgba(16,185,129,0.22) 0%, rgba(5,150,105,0.08) 45%, rgba(4,10,7,0) 75%)",
          animationDuration: "6s",
        }}
      />

      {/* Left Edge Teal Glow */}
      <div
        className="absolute top-1/3 -left-56 w-[520px] h-[640px] rounded-full animate-pulse"
        style={{
          background:
            "radial-gradient(circle, rgba(20,184,166,0.16) 0%, rgba(6,78,59,0.06) 50%, rgba(4,10,7,0) 75%)",
          animationDuration: "8s",
        }}
      />

      {/* Right Edge Emerald & Gold Rim Glow */}
      <div
        className="absolute top-1/4 -right-56 w-[520px] h-[640px] rounded-full animate-pulse"
        style={{
          background:
            "radial-gradient(circle, rgba(52,211,153,0.16) 0%, rgba(16,185,129,0.06) 50%, rgba(4,10,7,0) 75%)",
          animationDuration: "7s",
        }}
      />

      {/* Bottom Horizon Glow */}
      <div
        className="absolute -bottom-48 left-1/2 -translate-x-1/2 w-[960px] h-[380px] rounded-full animate-pulse"
        style={{
          background:
            "radial-gradient(circle, rgba(16,185,129,0.18) 0%, rgba(4,120,87,0.07) 48%, rgba(4,10,7,0) 75%)",
          animationDuration: "9s",
        }}
      />

      {/* Subtle Edge Vignette Border */}
      <div
        className="absolute inset-0"
        style={{
          boxShadow: "inset 0 0 90px rgba(16, 185, 129, 0.12)",
        }}
      />
    </div>
  );
}
