"use client";

import React from "react";

export default function AmbientGlow() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[1] overflow-hidden">
      <style>{`
        @keyframes royalFlameSurge {
          0%, 100% { transform: scale(1) translateY(0px); opacity: 0.78; }
          35% { transform: scale(1.18, 1.32) translateY(12px); opacity: 1; }
          70% { transform: scale(0.95, 1.14) translateY(-6px); opacity: 0.85; }
        }
        @keyframes royalFlameSide {
          0%, 100% { transform: scale(1) translateX(0px); opacity: 0.76; }
          40% { transform: scale(1.28, 1.18) translateX(14px); opacity: 1; }
          75% { transform: scale(0.95, 1.08) translateX(-5px); opacity: 0.84; }
        }
        @keyframes royalFlameFlicker {
          0%, 100% { opacity: 0.65; }
          50% { opacity: 1; }
        }
      `}</style>

      {/* TOP EDGE: Multi-Tongue Emerald & Gold Fire */}
      <div
        className="absolute -top-24 left-[10%] w-[440px] h-[260px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at top, rgba(16,185,129,0.58) 0%, rgba(251,191,36,0.26) 40%, rgba(4,10,7,0) 74%)",
          animation: "royalFlameSurge 2.7s ease-in-out infinite",
        }}
      />
      <div
        className="absolute -top-28 left-1/2 -translate-x-1/2 w-[580px] h-[290px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at top, rgba(52,211,153,0.65) 0%, rgba(16,185,129,0.32) 45%, rgba(4,10,7,0) 76%)",
          animation: "royalFlameSurge 3.4s ease-in-out infinite 0.5s",
        }}
      />
      <div
        className="absolute -top-24 right-[10%] w-[440px] h-[260px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at top, rgba(20,184,166,0.56) 0%, rgba(251,191,36,0.24) 40%, rgba(4,10,7,0) 74%)",
          animation: "royalFlameSurge 3.0s ease-in-out infinite 1.1s",
        }}
      />

      {/* BOTTOM EDGE: Rising Plasma Flames */}
      <div
        className="absolute -bottom-24 left-[12%] w-[480px] h-[270px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at bottom, rgba(16,185,129,0.6) 0%, rgba(245,158,11,0.26) 42%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSurge 3.1s ease-in-out infinite 0.4s",
        }}
      />
      <div
        className="absolute -bottom-28 left-1/2 -translate-x-1/2 w-[640px] h-[300px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at bottom, rgba(52,211,153,0.66) 0%, rgba(5,150,105,0.34) 48%, rgba(4,10,7,0) 76%)",
          animation: "royalFlameSurge 2.6s ease-in-out infinite 1.0s",
        }}
      />
      <div
        className="absolute -bottom-24 right-[12%] w-[480px] h-[270px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at bottom, rgba(20,184,166,0.58) 0%, rgba(251,191,36,0.26) 42%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSurge 3.6s ease-in-out infinite 0.8s",
        }}
      />

      {/* LEFT EDGE: Surging Side Fire Plumes */}
      <div
        className="absolute top-[15%] -left-28 w-[280px] h-[440px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at left, rgba(16,185,129,0.6) 0%, rgba(251,191,36,0.24) 42%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 2.9s ease-in-out infinite 0.3s",
        }}
      />
      <div
        className="absolute bottom-[15%] -left-28 w-[280px] h-[440px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at left, rgba(52,211,153,0.58) 0%, rgba(20,184,166,0.28) 45%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 3.7s ease-in-out infinite 1.2s",
        }}
      />

      {/* RIGHT EDGE: Surging Side Fire Plumes */}
      <div
        className="absolute top-[15%] -right-28 w-[280px] h-[440px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at right, rgba(52,211,153,0.6) 0%, rgba(251,191,36,0.24) 42%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 3.2s ease-in-out infinite 0.6s",
        }}
      />
      <div
        className="absolute bottom-[15%] -right-28 w-[280px] h-[440px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at right, rgba(16,185,129,0.58) 0%, rgba(20,184,166,0.28) 45%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 2.8s ease-in-out infinite 1.4s",
        }}
      />

      {/* Glowing Perimeter Fire Rim */}
      <div
        className="absolute inset-0"
        style={{
          boxShadow: "inset 0 0 95px rgba(16, 185, 129, 0.34), inset 0 0 32px rgba(251, 191, 36, 0.18)",
          animation: "royalFlameFlicker 2.3s ease-in-out infinite",
        }}
      />
    </div>
  );
}
