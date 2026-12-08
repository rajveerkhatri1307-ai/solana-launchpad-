"use client";

import { useEffect, useRef } from "react";

const BASELINE_24H_CACHE = new Map();
const BASELINE_1H_CACHE = new Map();

export function computeLiveGrowthRates(mint, livePrice, fallbackH24 = 0, fallbackH1 = 0) {
  const p = Number(livePrice || 0);
  if (!mint || p <= 0) {
    return { h24: fallbackH24, h1: fallbackH1 };
  }

  let base24 = BASELINE_24H_CACHE.get(mint);
  if (!base24 && Number.isFinite(fallbackH24) && fallbackH24 > -99.9) {
    base24 = p / (1 + fallbackH24 / 100);
    if (base24 > 0) BASELINE_24H_CACHE.set(mint, base24);
  }

  let base1 = BASELINE_1H_CACHE.get(mint);
  if (!base1 && Number.isFinite(fallbackH1) && fallbackH1 > -99.9) {
    base1 = p / (1 + fallbackH1 / 100);
    if (base1 > 0) BASELINE_1H_CACHE.set(mint, base1);
  }

  const liveH24 = base24 && base24 > 0 ? Number((((p - base24) / base24) * 100).toFixed(2)) : fallbackH24;
  const liveH1 = base1 && base1 > 0 ? Number((((p - base1) / base1) * 100).toFixed(2)) : fallbackH1;

  return { h24: liveH24, h1: liveH1 };
}

export function useEverySecondPrices(visibleCoins = [], onPriceUpdates) {
  const coinsRef = useRef(visibleCoins);
  const callbackRef = useRef(onPriceUpdates);
  const inFlightRef = useRef(false);
  const cycleRef = useRef(0);

  coinsRef.current = visibleCoins;
  callbackRef.current = onPriceUpdates;

  useEffect(() => {
    const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";

    const pollEverySecond = async () => {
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
      cycleRef.current += 1;

      try {
        const updates = {};

        // 1. Every 1.0s: Fetch exact live DEX prices for all visible Solana coins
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
                const rawH24 = Number(pair.priceChange?.h24 ?? 0);
                const rawH1 = Number(pair.priceChange?.h1 ?? 0);
                const growth = computeLiveGrowthRates(mint, p, rawH24, rawH1);

                updates[mint] = {
                  priceUsd: p,
                  h1: growth.h1,
                  h24: growth.h24,
                  liq: Number(pair.liquidity?.usd ?? 0),
                  mcap: Number(pair.marketCap || pair.fdv || 0),
                  createdAt: pair.pairCreatedAt || null,
                  imageUrl: pair.info?.imageUrl || "",
                };
              }
            }
          });
        }

        // 2. Every 2nd tick (2.0s) or for any ungraduated Pump.fun mint: sync exact Solana RPC bonding-curve reserves
        const missingMints = solanaMints.filter((m) => !updates[m]);
        const curveCheckMints = missingMints.length > 0 ? missingMints : cycleRef.current % 2 === 0 ? solanaMints.slice(0, 15) : [];

        if (curveCheckMints.length > 0) {
          const onchainRes = await fetch("/api/pumpfun-onchain", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mints: curveCheckMints }),
          }).catch(() => null);

          if (onchainRes && onchainRes.ok) {
            const oJson = await onchainRes.json();
            const map = oJson?.prices || {};
            Object.entries(map).forEach(([mint, info]) => {
              if (info && info.priceUsd > 0 && !updates[mint]) {
                const growth = computeLiveGrowthRates(mint, info.priceUsd, info.h24 || 0, info.h1 || 0);
                updates[mint] = {
                  ...info,
                  h24: growth.h24,
                  h1: growth.h1,
                };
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

    pollEverySecond();
    const timer = setInterval(pollEverySecond, 1000);
    return () => clearInterval(timer);
  }, []);
}
