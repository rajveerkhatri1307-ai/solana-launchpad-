"use client";

import React, { useEffect, useState } from "react";

const RESOLVED_MINT_LOGOS = new Map();
const RESOLVED_SYM_LOGOS = new Map();

function rewriteIpfsUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("ipfs://")) {
    return "https://ipfs.io/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  }
  const ipfsMatch = s.match(/\/ipfs\/([a-zA-Z0-9]+)/);
  if (ipfsMatch && !s.includes("ipfs.io")) {
    return `https://ipfs.io/ipfs/${ipfsMatch[1]}`;
  }
  return s.startsWith("http") ? s : "";
}

const LOGO_WAITERS = new Map(); // mint -> [resolve]
let logoTimer = null;
function lookupMintLogo(mint) {
  if (RESOLVED_MINT_LOGOS.has(mint)) return Promise.resolve(RESOLVED_MINT_LOGOS.get(mint));
  return new Promise((resolve) => {
    if (!LOGO_WAITERS.has(mint)) LOGO_WAITERS.set(mint, []);
    LOGO_WAITERS.get(mint).push(resolve);
    if (logoTimer) return;
    logoTimer = setTimeout(async () => {
      logoTimer = null;
      const all = Array.from(LOGO_WAITERS.keys());
      for (let i = 0; i < all.length; i += 30) {
        const batch = all.slice(i, i + 30);
        const found = {};
        try {
          const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${batch.join(",")}`);
          const j = r.ok ? await r.json() : null;
          for (const p of j?.pairs || []) {
            const m = p?.baseToken?.address;
            const img = p?.info?.imageUrl;
            if (m && img && img.startsWith("http") && !found[m]) found[m] = img;
          }
        } catch {}
        const missing = batch.filter((m) => !found[m]);
        if (missing.length) {
          try {
            const r = await fetch("/api/logos", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mints: missing }),
            });
            const j = r.ok ? await r.json() : null;
            for (const [m, img] of Object.entries(j?.logos || {})) {
              if (typeof img === "string" && img.startsWith("http")) found[m] = img;
            }
          } catch {}
        }
        for (const m of batch) {
          const img = found[m] || "";
          RESOLVED_MINT_LOGOS.set(m, img); // remembered even when empty: no repeat lookups
          (LOGO_WAITERS.get(m) || []).forEach((fn) => fn(img));
          LOGO_WAITERS.delete(m);
        }
      }
    }, 400);
  });
}

// Coins whose listed image never loads: ask the coin's own on-chain metadata instead
const CHAIN_LOGOS = new Map(); // mint -> Promise<string>
const CHAIN_WAIT = new Map();
let chainTimer = null;
function lookupChainLogo(mint) {
  if (CHAIN_LOGOS.has(mint)) return CHAIN_LOGOS.get(mint);
  const p = new Promise((resolve) => {
    CHAIN_WAIT.set(mint, resolve);
    if (chainTimer) return;
    chainTimer = setTimeout(async () => {
      chainTimer = null;
      const all = Array.from(CHAIN_WAIT.entries());
      CHAIN_WAIT.clear();
      for (let i = 0; i < all.length; i += 100) {
        const batch = all.slice(i, i + 100);
        let logos = {};
        try {
          const r = await fetch("/api/logos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mints: batch.map(([m]) => m) }),
          });
          logos = (r.ok ? (await r.json())?.logos : null) || {};
        } catch {}
        for (const [m, fn] of batch) fn(typeof logos[m] === "string" ? logos[m] : "");
      }
    }, 500);
  });
  CHAIN_LOGOS.set(mint, p);
  return p;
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
      // One DexScreener request per 30 logos (not one per logo), so the table's live
      // price requests stay well inside DexScreener's 300-a-minute limit
      lookupMintLogo(cleanMint).then((img) => {
        if (!cancelled && img) setFetchedLogo(img);
      });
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
    primarySrc || fetchedLogo
      ? `/api/logo-proxy?mint=${encodeURIComponent(cleanMint)}&url=${encodeURIComponent(primarySrc || fetchedLogo || "")}`
      : "";

  // Images load straight from the coin's own image host or a public CDN first. The site's
  // resizing proxy is only a fallback: one proxy request per logo (180+ on a page) made Hostinger
  // answer "429 Too Many Requests" to the visitor, which also blocked the charts' data and the
  // page itself on refresh.
  const isIpfs = (u) => /\/ipfs\/|ipfs\.io|mypinata|nftstorage|w3s\.link|cf-ipfs/i.test(u || "");
  const fallbacks = Array.from(
    new Set(
      [
        primarySrc && !isIpfs(primarySrc) ? primarySrc : "",
        fetchedLogo && !isIpfs(fetchedLogo) ? fetchedLogo : "",
        isSolanaMint ? `${dexCdn}/ds-data/tokens/solana/${cleanMint}.png` : "",
        ipfsMirror || "",
        fetchedLogo ? rewriteIpfsUrl(fetchedLogo) : "",
        proxyUrl,
        isSolanaMint ? `${pumpImgCdn}/token/${cleanMint}` : "",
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

  const [chainTried, setChainTried] = useState(false);
  useEffect(() => {
    if (currentUrl || chainTried || !isSolanaMint) return;
    setChainTried(true);
    let cancelled = false;
    lookupChainLogo(cleanMint).then((img) => {
      if (!cancelled && img && img !== fetchedLogo && img !== src) setFetchedLogo(img);
    });
    return () => {
      cancelled = true;
    };
  }, [currentUrl, chainTried, isSolanaMint, cleanMint, fetchedLogo, src]);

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
      decoding="async"
      onError={() => setIdx((prev) => prev + 1)}
      className={`${sizeClass} object-cover border border-emerald-500/30 shrink-0 bg-[#040a07]`}
    />
  );
}
