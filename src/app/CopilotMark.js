"use client";

import React, { useId } from "react";

// CreateCrypto AI's own mark: a glowing orb with two "eyes" and a spark, drawn in SVG so it is sharp at
// every size. `ring` adds a slowly turning light ring (CSS transform only).
export default function CopilotMark({ size = 20, ring = false, className = "" }) {
  const id = useId().replace(/:/g, "");
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {ring && <span className="cp-ring absolute -inset-[3px] rounded-full" />}
      <svg viewBox="0 0 32 32" width={size} height={size} className="relative">
        <defs>
          <linearGradient id={`g${id}`} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#6ee7b7" />
            <stop offset="0.55" stopColor="#10b981" />
            <stop offset="1" stopColor="#0f766e" />
          </linearGradient>
          <radialGradient id={`h${id}`} cx="11" cy="9" r="12" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d="M16 2.5c7.6 0 13.5 5.9 13.5 13.3 0 7.5-5.9 13.7-13.5 13.7-2.2 0-4.3-.5-6.2-1.5L4 29.5l1.4-5.4A13.4 13.4 0 0 1 2.5 15.8C2.5 8.4 8.4 2.5 16 2.5Z" fill={`url(#g${id})`} />
        <path d="M16 2.5c7.6 0 13.5 5.9 13.5 13.3 0 7.5-5.9 13.7-13.5 13.7-2.2 0-4.3-.5-6.2-1.5L4 29.5l1.4-5.4A13.4 13.4 0 0 1 2.5 15.8C2.5 8.4 8.4 2.5 16 2.5Z" fill={`url(#h${id})`} />
        <rect x="9.6" y="12.2" width="3.4" height="6.4" rx="1.7" fill="#04130c" />
        <rect x="17.6" y="12.2" width="3.4" height="6.4" rx="1.7" fill="#04130c" />
        <path d="M24.6 4.2l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2Z" fill="#fde68a" />
      </svg>
    </span>
  );
}
