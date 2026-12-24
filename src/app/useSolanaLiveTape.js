"use client";

// When each coin's bonding curve last reported its exact on-chain price (mint -> ms): the per-second feed
// marks it for every curve price it shows (the server robot's reads and the live stream, curveStream.js),
// and the price checker never replaces such a fresh on-chain price with an older figure.
// (The old per-page websocket that lived here followed the first 15 rows with "processed" states and no
// ordering; curveStream.js replaced it.)
const CURVE_SEEN = new Map();
export function curveSeenAt(mint) {
  return CURVE_SEEN.get(mint) || 0;
}
export function markCurveSeen(mint) {
  CURVE_SEEN.set(mint, Date.now());
  if (CURVE_SEEN.size > 5000) CURVE_SEEN.delete(CURVE_SEEN.keys().next().value);
}
