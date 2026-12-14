"use client";

import { useEffect, useRef } from "react";

const BASELINE_24H_CACHE = new Map();
const BASELINE_1H_CACHE = new Map();

// Keeps % changes live between data refreshes without inventing anything: a real figure
// (DexScreener's own % change, passed with fresh=true) sets the reference price
// (price now / (1 + change)); on-chain price ticks in between move the % with the price.
// With no real figure yet, the change stays unknown (null).
const okPct = (v) => v != null && Number.isFinite(Number(v)) && Number(v) > -100;
export function computeLiveGrowthRates(mint, livePrice, h24 = null, h1 = null, fresh = false) {
  const p = Number(livePrice || 0);
  if (!mint || !(p > 0)) return { h24: okPct(h24) ? Number(h24) : null, h1: okPct(h1) ? Number(h1) : null };
  if ((fresh || !BASELINE_24H_CACHE.has(mint)) && okPct(h24)) BASELINE_24H_CACHE.set(mint, p / (1 + Number(h24) / 100));
  if ((fresh || !BASELINE_1H_CACHE.has(mint)) && okPct(h1)) BASELINE_1H_CACHE.set(mint, p / (1 + Number(h1) / 100));
  const b24 = BASELINE_24H_CACHE.get(mint);
  const b1 = BASELINE_1H_CACHE.get(mint);
  return {
    h24: b24 > 0 ? Number(((p / b24 - 1) * 100).toFixed(2)) : null,
    h1: b1 > 0 ? Number(((p / b1 - 1) * 100).toFixed(2)) : null,
  };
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
            .filter((c) => !c?.chainId || c.chainId === "solana")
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
          const best = new Map(); // deepest pool per token
          (dJson?.pairs || []).forEach((pair) => {
            if (pair.chainId !== "solana") return;
            const mint = pair?.baseToken?.address;
            const p = Number(pair?.priceUsd || 0);
            if (!mint || !(p > 0) || !Number.isFinite(p)) return;
            if (!best.has(mint) || Number(pair.liquidity?.usd || 0) > Number(best.get(mint).liquidity?.usd || 0)) best.set(mint, pair);
          });
          best.forEach((pair, mint) => {
            const p = Number(pair.priceUsd);
            const growth = computeLiveGrowthRates(mint, p, pair.priceChange?.h24 ?? null, pair.priceChange?.h1 ?? null, true);
            updates[mint] = {
              priceUsd: p,
              h1: growth.h1,
              h24: growth.h24,
              liq: Number(pair.liquidity?.usd ?? 0),
              mcap: Number(pair.marketCap || pair.fdv || 0),
              vol: pair.volume?.h24 ?? null,
              onCurve: pair.dexId === "pumpfun",
              createdAt: pair.pairCreatedAt || null,
              imageUrl: pair.info?.imageUrl || "",
            };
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
                const growth = computeLiveGrowthRates(mint, info.priceUsd, info.h24, info.h1, info.source === "dex");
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
