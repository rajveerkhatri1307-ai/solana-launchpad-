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

        // 1. Direct DexScreener batch lookup for graduated PumpSwap & Raydium pools
        const dRes = await fetch(`${dexOrigin}/${solanaMints.join(",")}`, { cache: "no-store" }).catch(() => null);
        if (dRes && dRes.ok) {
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
                  createdAt: pair.pairCreatedAt || null,
                  imageUrl: pair.info?.imageUrl || "",
                };
              }
            }
          });
        }

        // 2. For any ungraduated Pump.fun bonding-curve mints not yet on DexScreener, read exact Solana RPC reserves
        const missingMints = solanaMints.filter((m) => !updates[m]);
        if (missingMints.length > 0) {
          const onchainRes = await fetch("/api/pumpfun-onchain", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mints: missingMints }),
          }).catch(() => null);

          if (onchainRes && onchainRes.ok) {
            const oJson = await onchainRes.json();
            const map = oJson?.prices || {};
            Object.entries(map).forEach(([mint, info]) => {
              if (info && info.priceUsd > 0) {
                updates[mint] = info;
              }
            });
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
    const timer = setInterval(pollLivePrices, 2200);
    return () => clearInterval(timer);
  }, []);
}
