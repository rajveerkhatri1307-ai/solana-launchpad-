"use client";

import React from "react";

export default function AmbientGlow() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <style>{`
        @keyframes royalFlameSurge {
          0%, 100% { transform: scale(1) translateY(0px); opacity: 0.72; }
          35% { transform: scale(1.16, 1.28) translateY(10px); opacity: 0.98; }
          70% { transform: scale(0.94, 1.12) translateY(-6px); opacity: 0.82; }
        }
        @keyframes royalFlameSide {
          0%, 100% { transform: scale(1) translateX(0px); opacity: 0.7; }
          40% { transform: scale(1.26, 1.15) translateX(12px); opacity: 0.96; }
          75% { transform: scale(0.95, 1.08) translateX(-5px); opacity: 0.8; }
        }
        @keyframes royalFlameFlicker {
          0%, 100% { opacity: 0.55; transform: scale(0.96); }
          50% { opacity: 1; transform: scale(1.18); }
        }
      `}</style>

      {/* TOP EDGE: Multi-Tongue Emerald & Gold Fire */}
      <div
        className="absolute -top-28 left-[12%] w-[420px] h-[240px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at top, rgba(16,185,129,0.52) 0%, rgba(251,191,36,0.22) 38%, rgba(4,10,7,0) 74%)",
          animation: "royalFlameSurge 2.8s ease-in-out infinite",
        }}
      />
      <div
        className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[270px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at top, rgba(52,211,153,0.58) 0%, rgba(16,185,129,0.28) 45%, rgba(4,10,7,0) 76%)",
          animation: "royalFlameSurge 3.5s ease-in-out infinite 0.6s",
        }}
      />
      <div
        className="absolute -top-28 right-[12%] w-[420px] h-[240px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at top, rgba(20,184,166,0.5) 0%, rgba(251,191,36,0.2) 38%, rgba(4,10,7,0) 74%)",
          animation: "royalFlameSurge 3.1s ease-in-out infinite 1.2s",
        }}
      />

      {/* BOTTOM EDGE: Rising Plasma Flames */}
      <div
        className="absolute -bottom-28 left-[15%] w-[460px] h-[250px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at bottom, rgba(16,185,129,0.55) 0%, rgba(245,158,11,0.22) 40%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSurge 3.2s ease-in-out infinite 0.4s",
        }}
      />
      <div
        className="absolute -bottom-32 left-1/2 -translate-x-1/2 w-[620px] h-[280px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at bottom, rgba(52,211,153,0.6) 0%, rgba(5,150,105,0.3) 48%, rgba(4,10,7,0) 76%)",
          animation: "royalFlameSurge 2.7s ease-in-out infinite 1.1s",
        }}
      />
      <div
        className="absolute -bottom-28 right-[15%] w-[460px] h-[250px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at bottom, rgba(20,184,166,0.52) 0%, rgba(251,191,36,0.22) 40%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSurge 3.7s ease-in-out infinite 0.8s",
        }}
      />

      {/* LEFT EDGE: Surging Side Fire Plumes */}
      <div
        className="absolute top-[18%] -left-32 w-[260px] h-[420px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at left, rgba(16,185,129,0.54) 0%, rgba(251,191,36,0.2) 42%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 3.0s ease-in-out infinite 0.3s",
        }}
      />
      <div
        className="absolute bottom-[18%] -left-32 w-[260px] h-[420px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at left, rgba(52,211,153,0.52) 0%, rgba(20,184,166,0.24) 45%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 3.8s ease-in-out infinite 1.3s",
        }}
      />

      {/* RIGHT EDGE: Surging Side Fire Plumes */}
      <div
        className="absolute top-[18%] -right-32 w-[260px] h-[420px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at right, rgba(52,211,153,0.54) 0%, rgba(251,191,36,0.2) 42%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 3.3s ease-in-out infinite 0.7s",
        }}
      />
      <div
        className="absolute bottom-[18%] -right-32 w-[260px] h-[420px] rounded-full"
        style={{
          background: "radial-gradient(ellipse at right, rgba(16,185,129,0.52) 0%, rgba(20,184,166,0.24) 45%, rgba(4,10,7,0) 75%)",
          animation: "royalFlameSide 2.9s ease-in-out infinite 1.5s",
        }}
      />

      {/* Glowing Perimeter Rim */}
      <div
        className="absolute inset-0"
        style={{
          boxShadow: "inset 0 0 85px rgba(16, 185, 129, 0.28), inset 0 0 28px rgba(251, 191, 36, 0.14)",
          animation: "royalFlameFlicker 2.4s ease-in-out infinite",
        }}
      />
    </div>
  );
}
