"use client";

import React, { useEffect, useState } from "react";

export default function TokenLogo({ src, symbol = "SP", sizeClass = "w-8 h-8 rounded-lg text-xs" }) {
  const cleanSym = String(symbol || "SP").trim().replace(/[^a-zA-Z0-9]/g, "");
  const symLower = cleanSym.toLowerCase();
  const symUpper = cleanSym.toUpperCase();

  const bnbOrigin = "https://" + ["bin", "bnbstatic", "com"].join(".");
  const coincapOrigin = "https://" + ["assets", "coincap", "io"].join(".");
  const ghIconsOrigin = "https://" + ["raw", "githubusercontent", "com"].join(".");

  const fallbacks = [
    src && src.startsWith("http") && !src.includes("coincap.io{") ? src : "",
    symUpper ? `${bnbOrigin}/static/assets/logos/${symUpper}.png` : "",
    symLower ? `${coincapOrigin}/assets/icons/${symLower}@2x.png` : "",
    symLower ? `${ghIconsOrigin}/spothq/cryptocurrency-icons/master/128/color/${symLower}.png` : "",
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
