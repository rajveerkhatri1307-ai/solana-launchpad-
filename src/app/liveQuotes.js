"use client";

import { useSyncExternalStore } from "react";
import { isGenuine } from "./coinQuality";

// One place for the live per-coin figures the coin table receives every second (DexScreener's
// most-traded pool, or the bonding curve on-chain). The ticker, the King of the Hill banner and
// the chart read the same numbers as the table, instead of the coin list's older snapshot.
const QUOTES = new Map(); // mint -> { priceUsd, h1, h24, mcap, liq, vol, t }
const MAX_AGE = 3 * 60 * 1000;
let version = 0;
let timer = null;
const listeners = new Set();

// A checker update that keeps the row's price (keepPrice): the newest price already shown stays, and a market
// cap sent with it is scaled to that price
export function keptPrice(update, newest) {
  if (!update?.keepPrice || !(Number(newest) > 0)) return update;
  const { keepPrice, ...u } = update;
  const at = Number(u.priceUsd);
  if (u.mcap > 0 && at > 0) u.mcap = Math.round(u.mcap * (Number(newest) / at));
  u.priceUsd = Number(newest);
  return u;
}

export function putQuotes(updates) {
  const now = Date.now();
  for (const [mint, u] of Object.entries(updates || {})) {
    if (!mint || !(Number(u?.priceUsd) > 0)) continue;
    QUOTES.set(mint, { ...(QUOTES.get(mint) || {}), ...u, t: now });
  }
  if (QUOTES.size > 3000) QUOTES.delete(QUOTES.keys().next().value);
  // listeners hear about it at most every 2s (the ticker and banner don't need every tick)
  if (!timer) {
    timer = setTimeout(() => {
      timer = null;
      version += 1;
      listeners.forEach((l) => l());
    }, 2000);
  }
}

export function liveQuote(mint) {
  const q = QUOTES.get(mint);
  return q && Date.now() - q.t < MAX_AGE ? q : null;
}

// The coin with the table's live figures, or the coin itself when none arrived recently
export function withLiveQuote(c) {
  const q = liveQuote(c?.baseToken?.address);
  if (!q) return c;
  return {
    ...c,
    priceUsd: q.priceUsd,
    priceChange: { ...c.priceChange, h1: q.h1 ?? c.priceChange?.h1 ?? null, h24: q.h24 ?? c.priceChange?.h24 ?? null },
    // a quote with no market cap of its own: the coin's market cap moves with the price (same supply)
    marketCap:
      q.mcap > 0
        ? q.mcap
        : Number(c.marketCap) > 0 && Number(c.priceUsd) > 0 && q.priceUsd > 0
          ? Number(c.marketCap) * (q.priceUsd / Number(c.priceUsd))
          : c.marketCap,
    // an exact figure (a curve's real SOL, or the checker's main pool) counts even at 0: a drained pool must show as drained
    liquidity: q.liqExact ? { usd: Number(q.liq) || 0 } : q.liq ? { usd: q.liq } : c.liquidity,
    volume: q.vol != null ? { h24: Number(q.vol) } : c.volume,
  };
}

// The quality check on a coin's newest figures, not the list's older snapshot: a coin can pass with a full pool and then
// be drained (a rug) while the list still holds the old row (Jelly Stamps, zbond: $1B "market caps" on $0.01 and $39)
export const genuineNow = (c) => isGenuine(withLiveQuote(c));

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useLiveQuotesVersion = () => useSyncExternalStore(subscribe, () => version, () => 0);
