"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { isOnScreen } from "./browserSparklines";
import { computeLiveGrowthRates } from "./useEverySecondPrices";
import { curveSeenAt } from "./useSolanaLiveTape";

// Keeps the coin table honest: every few seconds the prices and 24h gains of the rows on screen
// (then the rest, in turn) are sent to /api/verify-prices, which checks them against
// DexScreener's most-traded pool, pump.fun's newest real trades in that pool and GeckoTerminal.
// A shown figure that a verified source contradicts is replaced with the verified one.
const PRICE_FIX_PCT = 1.5; // a shown price this far from the verified one is corrected
const VERIFIED_POOL = new Map(); // mint -> { pool, t }: the pool the verifier confirmed
const STALE_DEX = new Map(); // mint -> { price, t }: a DexScreener price real trades showed was behind
const CONFIRMED = new Map(); // mint -> { price, t }: a price two sources agreed on
const STATUS = { checkedAt: 0, checked: 0, fixed: 0, verified: 0 };
let version = 0;
const listeners = new Set();
const emit = () => {
  version += 1;
  listeners.forEach((l) => l());
};

// The pool the verifier confirmed for a coin in the last minute (the per-second price feed
// sticks to it, so the table never flips between two pools' figures)
export function verifiedPoolFor(mint) {
  const v = VERIFIED_POOL.get(mint);
  return v && Date.now() - v.t < 60000 ? v.pool : null;
}

// True while DexScreener's price is still where the verifier found it behind the real trades
// (within 1%: its two views of the pool round differently); once it moves, it is used again
// Also true for 15 s after two sources agreed on a price more than 3% away (DexScreener's views of
// one pool can briefly disagree); the verifier checks again within 8 s
export function isStaleDexPrice(mint, price) {
  const s = STALE_DEX.get(mint);
  if (s && Date.now() - s.t < 60000 && Math.abs(Number(price) / s.price - 1) < 0.01 && Math.abs(Number(price) / s.verified - 1) > 0.015) return true;
  const c = CONFIRMED.get(mint);
  return !!c && Date.now() - c.t < 15000 && Math.abs(Number(price) / c.price - 1) > 0.03;
}

export function useVerifyStatus() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => 0
  );
  return STATUS;
}

const shownOf = (c) => ({
  mint: c?.baseToken?.address || "",
  price: Number(c?.priceUsd || 0) || null,
  h24: c?.priceChange?.h24 ?? null,
});

// rows: the rows exactly as the table shows them; onFix(updates) applies corrections
export function usePriceVerifier(rows, onFix) {
  const rowsRef = useRef(rows);
  const fixRef = useRef(onFix);
  rowsRef.current = rows;
  fixRef.current = onFix;

  useEffect(() => {
    let busy = false;
    let cursor = 0;
    const run = async () => {
      if (busy || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
      const all = (rowsRef.current || []).filter((c) => (!c?.chainId || c.chainId === "solana") && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c?.baseToken?.address || ""));
      if (!all.length) return;
      const onScreen = all.filter((c) => isOnScreen(c.baseToken.address));
      const rest = all.filter((c) => !isOnScreen(c.baseToken.address));
      const extra = [];
      for (let i = 0; i < Math.min(rest.length, Math.max(0, 30 - onScreen.length)); i++) extra.push(rest[(cursor + i) % rest.length]);
      cursor = rest.length ? (cursor + extra.length) % rest.length : 0;
      const batch = [...onScreen, ...extra].slice(0, 30).map(shownOf);
      const sentAt = Date.now();
      const sent = new Map(batch.map((b) => [b.mint, b.price]));
      busy = true;
      try {
        const r = await fetch("/api/verify-prices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ coins: batch }),
        });
        if (!r.ok) return;
        const { results = {} } = await r.json();
        const updates = {};
        let fixed = 0;
        let verified = 0;
        const latest = new Map((rowsRef.current || []).map((c) => [c?.baseToken?.address, shownOf(c)]));
        for (const [mint, v] of Object.entries(results)) {
          if (!(v?.price > 0)) continue;
          if (v.status === "verified") verified += 1;
          if (v.pool && v.status !== "unverified") VERIFIED_POOL.set(mint, { pool: v.pool, t: Date.now() });
          if (v.status === "verified") CONFIRMED.set(mint, { price: Number(v.price), t: Date.now() });
          else CONFIRMED.delete(mint);
          if (v.status === "verified" && v.dexPrice > 0 && v.dexPrice !== v.price) STALE_DEX.set(mint, { price: Number(v.dexPrice), verified: Number(v.price), t: Date.now() });
          else STALE_DEX.delete(mint);
          const now = latest.get(mint) || {};
          // The row got a newer live price while the check ran, or its bonding curve reported its
          // exact on-chain price since: that is fresher than the check, so it stays (unless far off)
          const moved = now.price > 0 && sent.get(mint) > 0 && now.price !== sent.get(mint);
          const curveLive = curveSeenAt(mint) >= sentAt - 15000;
          const farOff = now.price > 0 && Math.abs(now.price / v.price - 1) > 0.3;
          if ((moved || curveLive) && !farOff) continue;
          // Sources that disagree with each other still correct a shown price outside all of them
          const outside = v.low > 0 && v.high > 0 && now.price > 0 && (now.price > v.high * 1.1 || now.price < v.low * 0.9);
          if (v.status !== "verified" && v.status !== "single" && !(v.status === "conflict" && outside)) continue;
          // One source alone only corrects a row that is clearly stuck (over 10% away)
          if (v.status === "single" && now.price > 0 && Math.abs(now.price / v.price - 1) <= 0.1) continue;
          const priceOff = now.price > 0 ? Math.abs((now.price / v.price - 1) * 100) : Infinity;
          const h24Off = v.h24 != null && now.h24 != null ? Math.abs(now.h24 - v.h24) : v.h24 != null ? Infinity : 0;
          const h24Fix = v.h24 != null && (v.h24Status === "verified" || v.h24Status === "single") && h24Off > Math.max(2, Math.abs(v.h24) * 0.03);
          // Curve coins show the on-chain spot price; trades there fill a few % around it
          if (priceOff <= (v.onCurve ? 4 : PRICE_FIX_PCT) && !h24Fix) continue;
          // Set the 24h/1h reference from the verified figures, so the table's live % follows them
          // (a pool younger than the coin gives no 24h figure: the coin's own one moves with the price)
          const g = computeLiveGrowthRates(mint, v.price, h24Fix ? v.h24 : null, v.h1, true);
          updates[mint] = {
            priceUsd: v.price,
            h24: g.h24,
            h1: g.h1,
            ...(v.mcap > 0 ? { mcap: v.mcap } : {}),
            ...(v.liq != null ? { liq: v.liq } : {}),
            ...(v.vol != null ? { vol: v.vol } : {}),
            ...(v.onCurve != null ? { onCurve: v.onCurve } : {}),
          };
          fixed += 1;
        }
        if (fixed && typeof fixRef.current === "function") fixRef.current(updates);
        if (typeof window !== "undefined") window.__priceVerify = { results, updates, at: Date.now() };
        STATUS.checkedAt = Date.now();
        STATUS.checked = Object.keys(results).length;
        STATUS.fixed = fixed;
        STATUS.verified = verified;
        emit();
      } catch {} finally {
        busy = false;
      }
    };
    const first = setTimeout(run, 3000);
    const phone = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const timer = setInterval(run, phone ? 15000 : 8000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
}
