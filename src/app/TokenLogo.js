"use client";

import React, { useEffect, useRef, useState } from "react";
import { logoKey, useStoredLogo } from "./logoStore";

const RESOLVED_MINT_LOGOS = new Map();
const RESOLVED_SYM_LOGOS = new Map();

function rewriteIpfsUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  // ipfs.io answers "429, switching to a service worker gateway only" (Dec 2026): Pinata's gateway serves the same files
  if (s.startsWith("ipfs://")) {
    return "https://gateway.pinata.cloud/ipfs/" + s.slice(7).replace(/^ipfs\//, "");
  }
  const ipfsMatch = s.match(/\/ipfs\/([a-zA-Z0-9]+)/);
  if (ipfsMatch && !s.includes("gateway.pinata.cloud")) {
    return `https://gateway.pinata.cloud/ipfs/${ipfsMatch[1]}`;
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

// Tells a logo when it comes within a screen or so of the visible part (one observer for the whole page)
let near = null;
const NEAR_FN = new WeakMap();
function whenNear(el, fn) {
  if (typeof IntersectionObserver === "undefined") {
    fn();
    return () => {};
  }
  near ||= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        near.unobserve(e.target);
        NEAR_FN.get(e.target)?.();
      }
    },
    { rootMargin: "700px 0px" }
  );
  NEAR_FN.set(el, fn);
  near.observe(el);
  return () => near.unobserve(el);
}

// A coin's logo. First choice: the small copy from the site's logo robot (logoStore.js), there in the first
// frame once this browser has seen it. When the robot has none, the picture's own hosts are tried in turn,
// as before. The coin's letters show underneath until a picture is really there.
// `hd`: a big logo (56 px or more): the small copy shows at once, then the original replaces it.
// Pictures looked up by ticker are only used for exchange coins: a DEX coin calling itself ETH must never
// get Ethereum's logo.
export default function TokenLogo({ src, mint = "", symbol = "SP", sizeClass = "w-8 h-8 rounded-lg text-xs", hd = false }) {
  const cleanMint = String(mint || "").trim();
  const isSolanaMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanMint);
  const byTicker = !cleanMint || (!isSolanaMint && /^[a-z0-9-]{1,40}$/.test(cleanMint) && !/^0x/.test(cleanMint));

  const cleanSym = String(symbol || "SP").trim().replace(/[^a-zA-Z0-9]/g, "");
  const symLower = cleanSym.toLowerCase();
  const symUpper = cleanSym.toUpperCase();

  const key = logoKey(cleanMint);
  const box = useRef(null);
  const [close, setClose] = useState(false);
  const { src: stored0, direct: loadedHere, state } = useStoredLogo(key, close);
  // the robot's small copy, else a picture this browser already loaded for a new coin (logoStore.js)
  const stored = stored0 || (hd ? "" : loadedHere);
  useEffect(() => {
    if (close || !box.current) return;
    return whenNear(box.current, () => setClose(true));
  }, [close]);
  // the robot answers in about 0.2 s; the picture's own host is asked when it has nothing, or is slow
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!close || stored || waited) return;
    const t = setTimeout(() => setWaited(true), 1300);
    return () => clearTimeout(t);
  }, [close, stored, waited]);
  const direct = close && (hd || (!stored && (!key || state === "none" || waited)));

  const dexCdn = "https://" + ["dd", "dexscreener", "com"].join(".");
  const pumpImgCdn = "https://" + ["image", "pump", "fun"].join(".");
  const bnbOrigin = "https://" + ["bin", "bnbstatic", "com"].join(".");
  const coincapOrigin = "https://" + ["assets", "coincap", "io"].join(".");
  const ghIconsOrigin = "https://" + ["raw", "githubusercontent", "com"].join(".");

  const [fetchedLogo, setFetchedLogo] = useState(
    () => RESOLVED_MINT_LOGOS.get(cleanMint) || (byTicker ? RESOLVED_SYM_LOGOS.get(symUpper) : "") || ""
  );

  useEffect(() => {
    if (!direct) return;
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
    } else if (byTicker && symUpper.length >= 2) {
      const cgSearch = "https://" + ["api", "coingecko", "com"].join(".") + `/api/v3/search?query=${encodeURIComponent(symUpper)}`;
      fetch(cgSearch)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (cancelled) return;
          const list = j?.coins || [];
          const match = list.find((c) => cleanMint && c?.id === cleanMint) || (cleanMint ? null : list.find((c) => String(c?.symbol || "").toUpperCase() === symUpper));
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
  }, [direct, cleanMint, isSolanaMint, byTicker, symUpper, src]);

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
  const fallbacks = !direct
    ? []
    : Array.from(
        new Set(
          [
            primarySrc && !isIpfs(primarySrc) ? primarySrc : "",
            fetchedLogo && !isIpfs(fetchedLogo) ? fetchedLogo : "",
            isSolanaMint ? `${dexCdn}/ds-data/tokens/solana/${cleanMint}.png` : "",
            ipfsMirror || "",
            fetchedLogo ? rewriteIpfsUrl(fetchedLogo) : "",
            proxyUrl,
            isSolanaMint ? `${pumpImgCdn}/token/${cleanMint}` : "",
            byTicker && symUpper ? `${bnbOrigin}/static/assets/logos/${symUpper}.png` : "",
            byTicker && symLower ? `${coincapOrigin}/assets/icons/${symLower}@2x.png` : "",
            byTicker && symLower ? `${ghIconsOrigin}/spothq/cryptocurrency-icons/master/128/color/${symLower}.png` : "",
          ].filter(Boolean)
        )
      );

  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(""); // the address of the picture that really loaded

  useEffect(() => {
    setIdx(0);
  }, [src, fetchedLogo, cleanMint, symbol]);

  const currentUrl = fallbacks[idx] || "";

  const [chainTried, setChainTried] = useState(false);
  useEffect(() => {
    if (!direct || currentUrl || chainTried || !isSolanaMint) return;
    setChainTried(true);
    let cancelled = false;
    lookupChainLogo(cleanMint).then((img) => {
      if (!cancelled && img && img !== fetchedLogo && img !== src) setFetchedLogo(img);
    });
    return () => {
      cancelled = true;
    };
  }, [direct, currentUrl, chainTried, isSolanaMint, cleanMint, fetchedLogo, src]);

  const shown = Boolean(stored) || (currentUrl && loaded === currentUrl);
  return (
    <span
      ref={box}
      className={`${sizeClass} relative inline-flex items-center justify-center overflow-hidden shrink-0 border border-emerald-500/30 ${shown ? "bg-[#040a07]" : "bg-emerald-500/20"} font-black text-emerald-300 uppercase select-none`}
    >
      {!shown && <span aria-hidden="true">{cleanSym.slice(0, 2) || "?"}</span>}
      {stored && <img src={stored} alt={symbol} decoding="sync" className="absolute inset-0 w-full h-full object-cover" />}
      {currentUrl && (
        <img
          key={currentUrl}
          src={currentUrl}
          alt={stored ? "" : symbol}
          decoding="async"
          onLoad={() => setLoaded(currentUrl)}
          onError={() => setIdx((prev) => prev + 1)}
          className={`absolute inset-0 w-full h-full object-cover ${loaded === currentUrl ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
