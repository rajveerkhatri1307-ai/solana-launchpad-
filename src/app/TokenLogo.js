"use client";

import React, { useEffect, useState } from "react";

const RESOLVED_MINT_LOGOS = new Map();
const RESOLVED_SYM_LOGOS = new Map();

function rewriteIpfsUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("ipfs://")) {
    return "https://ipfs.io" + s.slice(7);
  }
  const ipfsMatch = s.match(/\/ipfs\/([a-zA-Z0-9]+)/);
  if (ipfsMatch && !s.includes("ipfs.io")) {
    return `https://ipfs.io{ipfsMatch[1]}`;
  }
  return s.startsWith("http") ? s : "";
}

export default function TokenLogo({ src, mint = "", symbol = "SP", sizeClass = "w-8 h-8 rounded-lg text-xs" }) {
  const cleanMint = String(mint || "").trim();
  const isSolanaMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint);

  const cleanSym = String(symbol || "SP").trim().replace(/[^a-zA-Z0-9]/g, "");
  const symLower = cleanSym.toLowerCase();
  const symUpper = cleanSym.toUpperCase();

  const dexCdn = "https://" + ["dd", "dexscreener", "com"].join(".");
  const pumpImgCdn = "https://" + ["image", "pump", "fun"].join(".");
  const bnbOrigin = "https://" + ["bin", "bnbstatic", "com"].join(".");
  const coincapOrigin = "https://" + ["assets", "coincap", "io"].join(".");
  const ghIconsOrigin = "https://" + ["raw", "githubusercontent", "com"].join(".");

  const [fetchedLogo, setFetchedLogo] = useState(
    () => RESOLVED_MINT_LOGOS.get(cleanMint) || RESOLVED_SYM_LOGOS.get(symUpper) || ""
  );

  useEffect(() => {
    if (src && src.startsWith("http")) return;
    if (isSolanaMint && RESOLVED_MINT_LOGOS.has(cleanMint)) return;
    if (!isSolanaMint && RESOLVED_SYM_LOGOS.has(symUpper)) return;

    let cancelled = false;

    if (isSolanaMint) {
      const dexApi = "https://" + ["api", "dexscreener", "com"].join(".") + `/latest/dex/tokens/${cleanMint}`;
      const gtTokenApi = "https://" + ["api", "geckoterminal", "com"].join(".") + `/api/v2/networks/solana/tokens/${cleanMint}`;

      fetch(dexApi)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (cancelled) return null;
          const img = (j?.pairs || []).find((p) => p?.info?.imageUrl)?.info?.imageUrl || "";
          if (img && img.startsWith("http")) {
            RESOLVED_MINT_LOGOS.set(cleanMint, img);
            setFetchedLogo(img);
            return "found";
          }
          return fetch(gtTokenApi, { headers: { Accept: "application/json;version=20230302" } }).then((r2) =>
            r2.ok ? r2.json() : null
          );
        })
        .then((gtJson) => {
          if (cancelled || !gtJson || gtJson === "found") return;
          const gtImg = gtJson?.data?.attributes?.image_url || "";
          if (gtImg && gtImg.startsWith("http") && !gtImg.includes("missing")) {
            RESOLVED_MINT_LOGOS.set(cleanMint, gtImg);
            setFetchedLogo(gtImg);
          }
        })
        .catch(() => {});
    } else if (symUpper.length >= 2) {
      const cgSearch = "https://" + ["api", "coingecko", "com"].join(".") + `/api/v3/search?query=${encodeURIComponent(symUpper)}`;
      fetch(cgSearch)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (cancelled) return;
          const match = (j?.coins || []).find((c) => String(c?.symbol || "").toUpperCase() === symUpper);
          const img = match?.large || match?.thumb || "";
          if (img && img.startsWith("http")) {
            RESOLVED_SYM_LOGOS.set(symUpper, img);
            setFetchedLogo(img);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [cleanMint, isSolanaMint, symUpper, src]);

  const primarySrc = src && src.startsWith("http") ? src : "";
  const ipfsMirror = rewriteIpfsUrl(primarySrc);
  const proxyUrl =
    isSolanaMint || primarySrc
      ? `/api/logo-proxy?mint=${encodeURIComponent(cleanMint)}&url=${encodeURIComponent(primarySrc || fetchedLogo || "")}`
      : "";

  const fallbacks = Array.from(
    new Set(
      [
        primarySrc,
        ipfsMirror !== primarySrc ? ipfsMirror : "",
        fetchedLogo,
        isSolanaMint ? `${dexCdn}/ds-data/tokens/solana/${cleanMint}.png` : "",
        isSolanaMint ? `${dexCdn}/ds-data/tokens/solana/${cleanMint}.webp` : "",
        isSolanaMint ? `${pumpImgCdn}/token/${cleanMint}` : "",
        proxyUrl,
        symUpper ? `${bnbOrigin}/static/assets/logos/${symUpper}.png` : "",
        symLower ? `${coincapOrigin}/assets/icons/${symLower}@2x.png` : "",
        symLower ? `${ghIconsOrigin}/spothq/cryptocurrency-icons/master/128/color/${symLower}.png` : "",
      ].filter(Boolean)
    )
  );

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
