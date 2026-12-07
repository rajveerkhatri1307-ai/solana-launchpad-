"use client";

import { useEffect, useRef } from "react";

/**
 * Fetches exact real-time USD prices every 1 second (1000ms) for all visible
 * Solana SPL token mints using Jupiter Price API v2 + DexScreener fallback.
 */
export function useEverySecondPrices(visibleCoins = [], onPriceUpdates) {
  const coinsRef = useRef(visibleCoins);
  const callbackRef = useRef(onPriceUpdates);
  const inFlightRef = useRef(false);

  coinsRef.current = visibleCoins;
  callbackRef.current = onPriceUpdates;

  useEffect(() => {
    const jupPriceOrigin = "https://" + ["lite-api", "jup", "ag"].join(".") + "/price/v2";
    const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
    let tickCount = 0;

    const pollEverySecond = async () => {
      if (inFlightRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;

      const solanaMints = Array.from(
        new Set(
          (coinsRef.current || [])
            .map((c) => c?.baseToken?.address || "")
            .filter((addr) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr))
        )
      ).slice(0, 50);

      if (solanaMints.length === 0) return;

      inFlightRef.current = true;
      tickCount += 1;

      try {
        const updates = {};
        let gotJup = false;

        // 1. Primary 1-second feed: Jupiter Price API v2 (supports 50 mints per call)
        try {
          const res = await fetch(`${jupPriceOrigin}?ids=${solanaMints.join(",")}`, {
            cache: "no-store",
          });
          if (res.ok) {
            const json = await res.json();
            const data = json?.data || {};
            for (const mint of solanaMints) {
              const p = Number(data[mint]?.price || 0);
              if (p > 0 && Number.isFinite(p)) {
                updates[mint] = { priceUsd: p, ts: Date.now() };
                gotJup = true;
              }
            }
          }
        } catch {}

        // 2. Every 3rd second (or if Jupiter misses a brand-new pool): DexScreener live pair sync
        if (!gotJup || tickCount % 3 === 0) {
          try {
            const batch = solanaMints.slice(0, 25).join(",");
            const dRes = await fetch(`${dexOrigin}/${batch}`, { cache: "no-store" });
            if (dRes.ok) {
              const dJson = await dRes.json();
              (dJson?.pairs || []).forEach((pair) => {
                const mint = pair?.baseToken?.address;
                const p = Number(pair?.priceUsd || 0);
                if (mint && p > 0 && Number.isFinite(p)) {
                  updates[mint] = {
                    priceUsd: p,
                    h1: Number(pair.priceChange?.h1 ?? 0),
                    h24: Number(pair.priceChange?.h24 ?? 0),
                    liq: Number(pair.liquidity?.usd ?? 0),
                    mcap: Number(pair.marketCap || pair.fdv || 0),
                    ts: Date.now(),
                  };
                }
              });
            }
          } catch {}
        }

        if (Object.keys(updates).length > 0 && typeof callbackRef.current === "function") {
          callbackRef.current(updates);
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    // Run immediately on mount and then strictly every 1,000 ms (1 second)
    pollEverySecond();
    const timer = setInterval(pollEverySecond, 1000);

    return () => clearInterval(timer);
  }, []);
}
