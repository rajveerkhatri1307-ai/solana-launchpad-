"use client";

import React, { useEffect, useState } from "react";

export default function TokenLogo({ src, symbol = "SP", sizeClass = "w-8 h-8 rounded-lg text-xs" }) {
  const symLower = String(symbol || "sp").toLowerCase().replace(/[^a-z0-9]/g, "");
  const fallbacks = [
    src,
    symLower ? `https://coincap.io{symLower}@2x.png` : "",
  ].filter(Boolean);

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [src, symbol]);

  const currentUrl = fallbacks[idx] || "";

  if (!currentUrl) {
    return (
      <div
        className={`${sizeClass} bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center font-black text-emerald-300 shrink-0 uppercase`}
      >
        {String(symbol || "SP").slice(0, 2)}
      </div>
    );
  }

  return (
    <img
      src={currentUrl}
      alt={symbol}
      loading="lazy"
      onError={() => setIdx((prev) => prev + 1)}
      className={`${sizeClass} object-cover border border-emerald-500/30 shrink-0 bg-[#040a07]`}
    />
  );
}
