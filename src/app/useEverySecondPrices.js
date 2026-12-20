"use client";

import { useEffect, useRef } from "react";
import { isOnScreen } from "./browserSparklines";
import { verifiedPoolFor, isStaleDexPrice } from "./priceVerifier";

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
  // A coin that lost (almost) everything: the source rounds it to -100%, which has no
  // reference price to work from, so pass the source's own figure through
  const wiped = (v) => (v != null && Number.isFinite(Number(v)) && Number(v) <= -100 ? -100 : null);
  return {
    h24: b24 > 0 ? Number(((p / b24 - 1) * 100).toFixed(2)) : wiped(h24),
    h1: b1 > 0 ? Number(((p / b1 - 1) * 100).toFixed(2)) : wiped(h1),
  };
}

export function useEverySecondPrices(visibleCoins = [], onPriceUpdates) {
  const coinsRef = useRef(visibleCoins);
  const callbackRef = useRef(onPriceUpdates);
  const inFlightRef = useRef(false);
  const cycleRef = useRef(0);
  const cursorRef = useRef(0);

  coinsRef.current = visibleCoins;
  callbackRef.current = onPriceUpdates;

  useEffect(() => {
    const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";

    const pollEverySecond = async () => {
      if (inFlightRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;

      // Every row on the page, not just the first 30: DexScreener takes 30 tokens per
      // request, so each second fetches the next batch in turn (100 rows = every 4s)
      const allMints = Array.from(
        new Set(
          (coinsRef.current || [])
            .filter((c) => !c?.chainId || c.chainId === "solana")
            .map((c) => c?.baseToken?.address || "")
            .filter((addr) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr))
        )
      );
      if (allMints.length === 0) return;
      const batches = [];
      for (let i = 0; i < allMints.length; i += 30) batches.push(allMints.slice(i, i + 30));
      // Rows on screen first: two seconds out of three their prices are fetched (so their mini
      // charts move every second or two); the third second goes to the next batch of the rest
      const onScreen = allMints.filter((a) => isOnScreen(a)).slice(0, 30);
      let batch;
      if (onScreen.length && cycleRef.current % 3 !== 2) batch = onScreen;
      else {
        batch = batches[cursorRef.current % batches.length];
        cursorRef.current = (cursorRef.current + 1) % batches.length;
      }
      const solanaMints = batch;

      inFlightRef.current = true;
      cycleRef.current += 1;

      try {
        const updates = {};
        const held = new Set(); // coins whose verified pool wasn't in this answer: keep their verified figures

        // 1. Every second: exact live DEX prices for the next 30 coins on the page
        // Two DexScreener views of the same 30 coins: tokens/v1 always covers every coin (one
        // pool each, sometimes its old bonding curve), latest/dex lists more pools but stops
        // at 30 pools in all. Each coin then uses the pool where it is trading right now.
        const [v1, all] = await Promise.all([
          fetch(`https://api.dexscreener.com/tokens/v1/solana/${batch.join(",")}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`${dexOrigin}/${batch.join(",")}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        const pairs = [...(Array.isArray(v1) ? v1 : []), ...(all?.pairs || [])];
        if (pairs.length > 0) {
          const best = new Map(); // most-traded pool per token
          const thin = new Map(); // mint -> its biggest pool when every pool is under $500
          // Pool where the price is being set now: most trades in the last hour (a graduated
          // coin's old bonding curve has none), then 24h volume
          const score = (p) => [
            Number(p.txns?.h1?.buys || 0) + Number(p.txns?.h1?.sells || 0),
            Number(p.volume?.h24 || 0) + Number(p.liquidity?.usd || 0) / 1e6,
          ];
          pairs.forEach((pair) => {
            if (pair.chainId !== "solana") return;
            const mint = pair?.baseToken?.address;
            if (!solanaMints.includes(mint)) return; // the coin must be the pool's base token
            // Pools with almost no money in them don't set a price (a $0 side pool can show
            // anything); bonding curves report no liquidity figure and still count
            if (pair.liquidity?.usd != null && Number(pair.liquidity.usd) < 500) {
              const t = thin.get(mint);
              if (!t || Number(pair.liquidity.usd) > Number(t.liquidity.usd)) thin.set(mint, pair);
              return;
            }
            const p = Number(pair?.priceUsd || 0);
            if (!mint || !(p > 0) || !Number.isFinite(p)) return;
            const cur = best.get(mint);
            if (!cur) return best.set(mint, pair);
            const [va, la] = score(pair);
            const [vb, lb] = score(cur);
            if (va > vb || (va === vb && la > lb)) best.set(mint, pair);
          });
          // Every pool drained (e.g. a rug pull): report the real, tiny liquidity so the quality
          // check removes the coin, instead of the row keeping its old price and liquidity
          thin.forEach((pair, mint) => {
            if (best.has(mint) || pair.dexId === "pumpfun") return;
            const p = Number(pair.priceUsd || 0);
            if (!(p > 0)) return;
            updates[mint] = {
              priceUsd: p,
              h1: null,
              h24: null,
              liq: Math.max(Number(pair.liquidity?.usd || 0), 0.01),
              mcap: Number(pair.marketCap || pair.fdv || 0),
              vol: pair.volume?.h24 ?? null,
              onCurve: false,
              drained: true,
              createdAt: pair.pairCreatedAt || null,
              imageUrl: pair.info?.imageUrl || "",
            };
          });
          const ms = (v) => (typeof v === "number" ? v : Date.parse(v || "") || 0);
          const coinBorn = new Map((coinsRef.current || []).map((c) => [c?.baseToken?.address, ms(c?.createdAt)]));
          best.forEach((pair0, mint) => {
            // Stick to the pool the verifier confirmed (DexScreener's two views list different pools)
            let pair = pair0;
            const vp = verifiedPoolFor(mint);
            if (vp && pair.pairAddress !== vp) {
              const exact = pairs.find((x) => x.pairAddress === vp && x.baseToken?.address === mint && Number(x.priceUsd) > 0);
              if (!exact) return held.add(mint);
              pair = exact;
            }
            // DexScreener still shows the pool price real trades already moved past: keep the verified one
            if (isStaleDexPrice(mint, pair.priceUsd)) return held.add(mint);
            const p = Number(pair.priceUsd);
            // A pool that opened less than 24h ago, well after the coin (e.g. its post-graduation
            // pool), measures "24h" from its own opening price: that is not the coin's 24h change,
            // so the coin's own figure (from its list) keeps moving with the price instead
            const opened = Number(pair.pairCreatedAt || 0);
            const born = coinBorn.get(mint) || 0;
            const notCoin24h = pair.dexId !== "pumpfun" && opened > 0 && Date.now() - opened < 86400000 && born > 0 && opened - born > 600000;
            const growth = computeLiveGrowthRates(mint, p, notCoin24h ? null : pair.priceChange?.h24 ?? null, pair.priceChange?.h1 ?? null, true);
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
        const missingMints = solanaMints.filter((m) => !updates[m] && !held.has(m));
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
    // Phones poll every 2 s: each answer repaints the visible rows, and small screens lagged at 1 s
    const phone = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const timer = setInterval(pollEverySecond, phone ? 2000 : 1000);
    return () => clearInterval(timer);
  }, []);
}
