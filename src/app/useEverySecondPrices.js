"use client";

import { useEffect, useRef } from "react";

export function useEverySecondPrices(visibleCoins = [], onPriceUpdates) {
  const coinsRef = useRef(visibleCoins);
  const callbackRef = useRef(onPriceUpdates);
  const inFlightRef = useRef(false);

  coinsRef.current = visibleCoins;
  callbackRef.current = onPriceUpdates;

  useEffect(() => {
    const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
    const jupOrigin = "https://" + ["lite-api", "jup", "ag"].join(".") + "/price/v2";

    const pollLivePrices = async () => {
      if (inFlightRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;

      const solanaMints = Array.from(
        new Set(
          (coinsRef.current || [])
            .map((c) => c?.baseToken?.address || "")
            .filter((addr) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr))
        )
      ).slice(0, 30);

      if (solanaMints.length === 0) return;

      inFlightRef.current = true;
      try {
        const updates = {};

        // Primary live feed: DexScreener batch token endpoint (updates every 1.2s)
        const dRes = await fetch(`${dexOrigin}/${solanaMints.join(",")}`, { cache: "no-store" });
        if (dRes.ok) {
          const dJson = await dRes.json();
          (dJson?.pairs || []).forEach((pair) => {
            if (pair.chainId !== "solana") return;
            const mint = pair?.baseToken?.address;
            const p = Number(pair?.priceUsd || 0);
            if (mint && p > 0 && Number.isFinite(p)) {
              const prev = updates[mint];
              if (!prev || Number(pair.liquidity?.usd || 0) >= Number(prev.liq || 0)) {
                updates[mint] = {
                  priceUsd: p,
                  h1: Number(pair.priceChange?.h1 ?? 0),
                  h24: Number(pair.priceChange?.h24 ?? 0),
                  liq: Number(pair.liquidity?.usd ?? 0),
                  mcap: Number(pair.marketCap || pair.fdv || 0),
                  ts: Date.now(),
                };
              }
            }
          });
        }

        // Fill any remaining mints from Jupiter Price v2
        const missing = solanaMints.filter((m) => !updates[m]);
        if (missing.length > 0) {
          const jRes = await fetch(`${jupOrigin}?ids=${missing.join(",")}`, { cache: "no-store" }).catch(() => null);
          if (jRes && jRes.ok) {
            const jJson = await jRes.json();
            const data = jJson?.data || {};
            for (const m of missing) {
              const p = Number(data[m]?.price || 0);
              if (p > 0 && Number.isFinite(p)) {
                updates[m] = { priceUsd: p, ts: Date.now() };
              }
            }
          }
        }

        if (Object.keys(updates).length > 0 && typeof callbackRef.current === "function") {
          callbackRef.current(updates);
        }
      } catch {} finally {
        inFlightRef.current = false;
      }
    };

    pollLivePrices();
    const timer = setInterval(pollLivePrices, 1200);
    return () => clearInterval(timer);
  }, []);
}
