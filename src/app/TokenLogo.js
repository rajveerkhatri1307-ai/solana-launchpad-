"use client";

import React, { useEffect, useState } from "react";

const RESOLVED_MINT_LOGOS = new Map();

export default function TokenLogo({ src, mint = "", symbol = "SP", sizeClass = "w-8 h-8 rounded-lg text-xs" }) {
  const cleanMint = String(mint || "").trim();
  const isSolanaMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint);

  const cleanSym = String(symbol || "SP").trim().replace(/[^a-zA-Z0-9]/g, "");
  const symLower = cleanSym.toLowerCase();
  const symUpper = cleanSym.toUpperCase();

  const dexCdn = "https://" + ["dd", "dexscreener", "com"].join(".");
  const bnbOrigin = "https://" + ["bin", "bnbstatic", "com"].join(".");
  const coincapOrigin = "https://" + ["assets", "coincap", "io"].join(".");
  const ghIconsOrigin = "https://" + ["raw", "githubusercontent", "com"].join(".");

  const [fetchedLogo, setFetchedLogo] = useState(() => RESOLVED_MINT_LOGOS.get(cleanMint) || "");

  useEffect(() => {
    if (!isSolanaMint || (src && src.startsWith("http")) || RESOLVED_MINT_LOGOS.has(cleanMint)) return;
    let cancelled = false;
    const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${cleanMint}`;
    fetch(dexApi)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled) return;
        const img = (j?.pairs || []).find((p) => p?.info?.imageUrl)?.info?.imageUrl || "";
        if (img) {
          RESOLVED_MINT_LOGOS.set(cleanMint, img);
          setFetchedLogo(img);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cleanMint, isSolanaMint, src]);

  const fallbacks = [
    src && src.startsWith("http") ? src : "",
    fetchedLogo,
    isSolanaMint ? `${dexCdn}/ds-data/tokens/solana/${cleanMint}.png` : "",
    isSolanaMint ? `${dexCdn}/ds-data/tokens/solana/${cleanMint}.webp` : "",
    symUpper ? `${bnbOrigin}/static/assets/logos/${symUpper}.png` : "",
    symLower ? `${coincapOrigin}/assets/icons/${symLower}@2x.png` : "",
    symLower ? `${ghIconsOrigin}/spothq/cryptocurrency-icons/master/128/color/${symLower}.png` : "",
  ].filter(Boolean);

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [src, fetchedLogo, cleanMint, symbol]);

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
