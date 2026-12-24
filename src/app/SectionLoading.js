"use client";

import React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import TokenLogo from "./TokenLogo";

// Shown for the moment a section's code is still loading (lazyPart.js). Plain shapes, no invented figures.
const Bar = ({ className = "" }) => <span aria-hidden="true" className={`block rounded-lg bg-white/[0.06] animate-pulse ${className}`} />;

export function SectionLoading() {
  return (
    <div className="space-y-3 py-2" role="status" aria-label="Loading">
      <Bar className="h-10 w-64" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Bar key={i} className="h-24" />
        ))}
      </div>
      <Bar className="h-[420px]" />
    </div>
  );
}

export function CoinPageLoading({ coin, onClose }) {
  if (!coin) return null;
  const b = coin.baseToken || {};
  return (
    <div className="fixed inset-0 z-50 bg-[#020604] text-white overflow-hidden" role="status" aria-label={`Loading ${b.symbol || "coin"}`}>
      <div className="max-w-[1880px] mx-auto px-3 sm:px-4 py-3">
        <div className="flex items-center gap-3">
          <TokenLogo src={coin.info?.imageUrl} mint={b.address} symbol={b.symbol} sizeClass="w-9 h-9 rounded-xl text-xs" />
          <span className="text-lg font-bold truncate">{b.symbol}</span>
          <span className="text-sm text-gray-400 truncate">{b.name}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto w-9 h-9 flex items-center justify-center rounded-lg border border-white/10 text-gray-300">
            <X className="w-4 h-4" />
          </button>
        </div>
        <Bar className="mt-4 h-10" />
        <Bar className="mt-3 h-[60vh]" />
      </div>
    </div>
  );
}

export function WindowLoading({ onClose }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-4" onClick={onClose} role="status" aria-label="Loading">
      <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#07110c] p-5 space-y-3">
        <Bar className="h-8 w-48" />
        <Bar className="h-12" />
        <Bar className="h-12" />
        <Bar className="h-28" />
      </div>
    </div>,
    document.body
  );
}
