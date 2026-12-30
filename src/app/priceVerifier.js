"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { isOnScreen } from "./browserSparklines";
import { noteExactCurve, computeLiveGrowthRates, setCheckedBaselines } from "./useEverySecondPrices";
import { curveSeenAt } from "./useSolanaLiveTape";
import { putQuotes, liveQuote } from "./liveQuotes";
import { dropSafety } from "./coinSafety";

// Keeps the coin table honest: every few seconds the price, market cap, liquidity and 24h gain of the
// rows on screen (then the rest, in turn) are sent to /api/verify-prices, where the server's price
// robot checks them: a coin still on its bonding curve against the curve on-chain (exact), any other
// against the newest real trades in its most-traded pool, Jupiter and DexScreener.
// A shown figure that a verified source contradicts is replaced with the verified one. % changes follow
// the reference prices the robot checked against the coin's real price history (where the price was
// 24h / 1h ago, or a young coin's first trade), even on rows whose price moved during the check.
const PRICE_FIX_PCT = 1.5; // a shown price this far from the verified one is corrected
const EXACT_FIX_PCT = 1; // ... from a bonding curve's exact on-chain price
const LIQ_FIX_PCT = 10; // a shown liquidity this far from the verified one is corrected
const MCAP_FIX_PCT = 3;
const VOL_FLOOR = 0.75; // a shown 24h volume under 3/4 of the main pool's own is corrected
const VERIFIED_POOL = new Map(); // mint -> { pool, t }: the pool the verifier confirmed
const STALE_DEX = new Map(); // mint -> { price, t }: a DexScreener price real trades showed was behind
const CONFIRMED = new Map(); // mint -> { price, t }: a price two sources agreed on
const STATUS = { checkedAt: 0, checked: 0, fixed: 0, verified: 0, exact: 0 };
const LAST_CHECK = new Map(); // mint -> when its figures last came back from the robot (any checker on the page)
const noteChecked = (mints) => {
  const t = Date.now();
  for (const m of mints) LAST_CHECK.set(m, t);
  if (LAST_CHECK.size > 3000) LAST_CHECK.delete(LAST_CHECK.keys().next().value);
};
// The reference prices a checked answer gives (where the price was 24h / 1h ago, or a young coin's first trade):
// -1 = the coin's real history matches no source (no figure), null = nothing checked to pin
export function checkedRefs(v) {
  const b24 = v?.h24Status === "wrong" ? -1 : ["verified", "history", "single"].includes(v?.h24Status) && v.b24 > 0 ? v.b24 : null;
  // a 1h change confirmed by two sources, or (a coin under an hour old) measured from its first trade
  const b1 = v?.h1Status === "wrong" ? -1 : ["verified", "history"].includes(v?.h1Status) && v.b1 > 0 ? v.b1 : null;
  return { b24, b1 };
}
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
  return v && Date.now() - v.t < 600000 ? v.pool : null;
}

// True while DexScreener's price is still where the verifier found it behind the real trades
// (within 1%: its two views of the pool round differently); once it moves, it is used again
// Also true until 12 s after the data behind a verified price was read, when DexScreener's price is more
// than 3% away (its views of one pool can briefly disagree); the verifier checks again within 8 s
export function isStaleDexPrice(mint, price) {
  const s = STALE_DEX.get(mint);
  if (s && Date.now() - s.t < 60000 && Math.abs(Number(price) / s.price - 1) < 0.01 && Math.abs(Number(price) / s.verified - 1) > 0.015) return true;
  const c = CONFIRMED.get(mint);
  return !!c && Date.now() - c.t < 12000 && Math.abs(Number(price) / c.price - 1) > 0.03;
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
  h1: c?.priceChange?.h1 ?? null,
  mcap: Number(c?.marketCap || 0) || null,
  liq: c?.liquidity?.usd != null && Number.isFinite(Number(c.liquidity.usd)) ? Number(c.liquidity.usd) : null,
  vol: c?.volume?.h24 != null && Number.isFinite(Number(c.volume.h24)) ? Number(c.volume.h24) : null,
});

// rows: the rows exactly as the table shows them; onFix(updates) applies corrections. An update with keepPrice
// corrects only other figures: its priceUsd is the row's price when the check came back, and a newer tick may
// have landed since, so the table keeps its newest price (and scales a market cap sent with it to that price)
export function usePriceVerifier(rows, onFix) {
  const rowsRef = useRef(rows);
  const fixRef = useRef(onFix);
  rowsRef.current = rows;
  fixRef.current = onFix;

  useEffect(() => {
    let busy = false;
    let cursor = 0;
    let otherCursor = 0;
    const run = async () => {
      if (busy || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
      const all = (rowsRef.current || []).filter((c) => (!c?.chainId || c.chainId === "solana") && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c?.baseToken?.address || ""));
      // coins of other chains (api/chainCheck.js: main pool against GeckoTerminal's own price): on screen first, then in turn
      const otherAll = (rowsRef.current || []).filter((c) => c?.chainId && c.chainId !== "solana" && c.baseToken?.address);
      const otherOn = otherAll.filter((c) => isOnScreen(c.baseToken.address));
      const otherRest = otherAll.filter((c) => !isOnScreen(c.baseToken.address));
      const otherExtra = [];
      for (let i = 0; i < Math.min(otherRest.length, Math.max(0, 20 - otherOn.length)); i++) otherExtra.push(otherRest[(otherCursor + i) % otherRest.length]);
      otherCursor = otherRest.length ? (otherCursor + otherExtra.length) % otherRest.length : 0;
      const others = [...otherOn, ...otherExtra].slice(0, 20).map((c) => ({ ...shownOf(c), chain: c.chainId, addr: c.baseToken.address }));
      if (!all.length && !others.length) return;
      const onScreen = all.filter((c) => isOnScreen(c.baseToken.address));
      const rest = all.filter((c) => !isOnScreen(c.baseToken.address));
      const extra = [];
      for (let i = 0; i < Math.min(rest.length, Math.max(0, 30 - onScreen.length)); i++) extra.push(rest[(cursor + i) % rest.length]);
      cursor = rest.length ? (cursor + extra.length) % rest.length : 0;
      const batch = [...onScreen, ...extra].slice(0, 30).map(shownOf);
      const sentAt = Date.now();
      const sent = new Map([...batch, ...others].map((b) => [b.mint, b.price]));
      busy = true;
      try {
        const r = await fetch("/api/verify-prices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ coins: batch, chains: others.map(({ chain, addr, price, h24, mcap, liq }) => ({ chain, addr, price, h24, mcap, liq })) }),
        });
        if (!r.ok) return;
        const { results = {}, chainResults = {}, bad } = await r.json();
        if (bad) dropSafety(bad, 3 * 60e3); // failed by the safety robot or the sell guard: hidden now
        noteChecked(Object.keys(results));
        const updates = {};
        let fixed = 0;
        let verified = 0;
        let exact = 0;
        const latest = new Map((rowsRef.current || []).map((c) => [c?.baseToken?.address, shownOf(c)]));
        for (const [mint, v] of Object.entries(results)) {
          if (!(v?.price > 0)) continue;
          const sure = v.status === "verified" || v.status === "exact";
          if (v.status === "exact") noteExactCurve(mint);
          if (v.status === "verified") verified += 1;
          if (v.status === "exact") exact += 1;
          // the coin's main pool (the robot's pick: most trades in the last hour) is remembered 10 min, so the
          // per-second feed never fills a row from a minor pool DexScreener happened to answer with
          if (v.pool) VERIFIED_POOL.set(mint, { pool: v.pool, t: Date.now() });
          // the robot's price holds a row against a DexScreener tick more than 3% away only while that price is
          // itself recent (its sources read under 10 s ago): a stale "verified" price must never pin a fast mover
          if (sure && v.ageMs != null && v.ageMs <= 10000) CONFIRMED.set(mint, { price: Number(v.price), t: Date.now() - v.ageMs });
          else CONFIRMED.delete(mint);
          if (sure && v.dexPrice > 0 && v.dexPrice !== v.price) STALE_DEX.set(mint, { price: Number(v.dexPrice), verified: Number(v.price), t: Date.now() });
          else STALE_DEX.delete(mint);
          const now = latest.get(mint) || {};
          // % changes: the reference prices the robot checked (where the price was 24h / 1h ago); the
          // row's % is recomputed from them at the price it shows now
          const { b24, b1 } = checkedRefs(v);
          setCheckedBaselines(mint, b24, b1);
          const pcAt = computeLiveGrowthRates(mint, now.price > 0 ? now.price : v.price);
          const differs = (a, b) => (a == null) !== (b == null) || (a != null && Math.abs(a - b) > 0.3);
          const pcFix = now.price > 0 && ((b24 != null && differs(pcAt.h24, now.h24)) || (b1 != null && differs(pcAt.h1, now.h1)));
          // the row's price stays as it is: only its % changes are set from the checked references
          const pcOnly = () => {
            if (!pcFix) return;
            updates[mint] = { priceUsd: now.price, keepPrice: true, h24: pcAt.h24, h1: pcAt.h1 };
            fixed += 1;
          };
          // Market cap (at the row's own price), liquidity and 24h volume don't change in a second, so they
          // are checked whatever the price did meanwhile: a row built from a minor pool keeps that pool's
          // figures while its price looks right (the busiest coins tick every second and were never fixed)
          const mcapAt = (pr) => (v.mcap > 0 && pr > 0 ? v.mcap * (pr / v.price) : null);
          const mcapWrong = (want) => sure && want > 0 && (!(now.mcap > 0) || Math.abs((now.mcap / want - 1) * 100) > MCAP_FIX_PCT);
          const liqFix =
            sure &&
            v.liq != null &&
            (v.liq > 0
              ? !(now.liq > 0) || Math.abs((now.liq / v.liq - 1) * 100) > LIQ_FIX_PCT
              : v.status === "exact" && now.liq > 0); // a curve holding no real SOL has no liquidity
          // the robot's volume is the main pool's: a coin trades at least that much, so a row under 3/4 of it
          // carries a minor pool's figure (a higher one can be the total over all its pools, which stays)
          const volFix = sure && v.vol > 0 && (!(now.vol > 0) || now.vol < v.vol * VOL_FLOOR);
          // The row got a newer live price while the check ran, or its bonding curve reported its
          // exact on-chain price since: that is fresher than the check, so the price stays (unless far off)
          const curveLive = curveSeenAt(mint) >= sentAt - 15000;
          // a bonding curve's exact on-chain price (read in the last 15 s) beats a newer tick from anywhere but
          // the curve itself (DexScreener's copy of a curve can be minutes behind)
          const exactWins = v.status === "exact" && !curveLive && (v.ageMs == null || v.ageMs <= 15000);
          const moved = !exactWins && now.price > 0 && sent.get(mint) > 0 && now.price !== sent.get(mint);
          const farOff = now.price > 0 && Math.abs(now.price / v.price - 1) > 0.3;
          if ((moved || curveLive) && !farOff) {
            // a live curve's market cap and liquidity come on-chain every second: only pool rows get them here
            const wantNow = mcapAt(now.price);
            const side = {
              ...(!curveLive && mcapWrong(wantNow) ? { mcap: wantNow } : {}),
              ...(!curveLive && liqFix ? { liq: v.liq, liqExact: true } : {}),
              ...(volFix ? { vol: v.vol } : {}),
            };
            if (!pcFix && !Object.keys(side).length) continue;
            updates[mint] = { priceUsd: now.price, keepPrice: true, ...(pcFix ? { h24: pcAt.h24, h1: pcAt.h1 } : {}), ...side };
            fixed += 1;
            continue;
          }
          // Sources that disagree with each other still correct a shown price outside all of them
          const outside = v.low > 0 && v.high > 0 && now.price > 0 && (now.price > v.high * 1.1 || now.price < v.low * 0.9);
          if (!sure && v.status !== "single" && !(v.status === "conflict" && outside)) {
            pcOnly();
            continue;
          }
          // One source alone only corrects a row that is clearly stuck (over 10% away)
          if (v.status === "single" && now.price > 0 && Math.abs(now.price / v.price - 1) <= 0.1) {
            pcOnly();
            continue;
          }
          // a price that isn't confirmed by a second source and is over 20 s old never replaces the row's own
          // (on a fast mover the row's newer tick is closer to the market)
          if (!sure && now.price > 0 && v.ageMs != null && v.ageMs > 20000) {
            pcOnly();
            continue;
          }
          const priceOff = now.price > 0 ? Math.abs((now.price / v.price - 1) * 100) : Infinity;
          // A bonding curve's price is exact (read on-chain); a pool coin's comes from real trades, which
          // fill a little around the spot price; a curve coin with no on-chain answer gets 4%
          const priceFix = priceOff > (v.status === "exact" ? EXACT_FIX_PCT : v.onCurve ? 4 : PRICE_FIX_PCT);
          // Market cap, liquidity and volume are checked on their own (a row's price can be right while the
          // list it came from carried another pool's figures)
          const wantMcap = mcapAt(now.price > 0 && !priceFix ? now.price : v.price);
          const mcapFix = mcapWrong(wantMcap);
          if (!priceFix && !pcFix && !mcapFix && !liqFix && !volFix) continue;
          if (!priceFix) {
            updates[mint] = {
              priceUsd: now.price,
              keepPrice: true,
              ...(pcFix ? { h24: pcAt.h24, h1: pcAt.h1 } : {}),
              ...(mcapFix ? { mcap: wantMcap } : {}),
              ...(liqFix ? { liq: v.liq, liqExact: true } : {}),
              ...(volFix ? { vol: v.vol } : {}),
              ...(v.onCurve != null ? { onCurve: v.onCurve } : {}),
            };
            fixed += 1;
            continue;
          }
          // The % at the verified price, from the checked references (DexScreener's own 1h refreshed)
          const g = computeLiveGrowthRates(mint, v.price, null, v.h1Status === "single" ? v.h1 : null, true);
          updates[mint] = {
            priceUsd: v.price,
            h24: g.h24,
            h1: g.h1,
            ...(v.mcap > 0 ? { mcap: v.mcap } : {}),
            ...(v.liq != null ? { liq: v.liq, liqExact: sure } : {}),
            ...(v.vol != null ? { vol: v.vol } : {}),
            ...(v.onCurve != null ? { onCurve: v.onCurve } : {}),
          };
          fixed += 1;
        }
        // Other chains: the robot's price is the main pool's own; it corrects a row only when GeckoTerminal agrees (verified)
        // and the pool was read in the last 20 s. Market cap, liquidity and volume are the pool's, at the row's price.
        // A % change is set only when the pool and GeckoTerminal give it alike (a window longer than the pool's life stays the row's)
        for (const [k, v] of Object.entries(chainResults)) {
          const addr = k.slice(k.indexOf(":") + 1);
          if (!(v?.price > 0)) continue;
          const sure = v.status === "verified";
          if (sure) verified += 1;
          const now = latest.get(addr) || {};
          const fresh = v.ageMs != null && v.ageMs <= 20000;
          const moved = now.price > 0 && sent.get(addr) > 0 && now.price !== sent.get(addr);
          const priceOff = now.price > 0 ? Math.abs((now.price / v.price - 1) * 100) : Infinity;
          const priceFix = sure && fresh && !moved && priceOff > PRICE_FIX_PCT;
          const at = priceFix || !(now.price > 0) ? v.price : now.price;
          const wantMcap = v.mcap > 0 ? v.mcap * (at / v.price) : null;
          const mcapFix = sure && wantMcap > 0 && (!(now.mcap > 0) || Math.abs((now.mcap / wantMcap - 1) * 100) > MCAP_FIX_PCT);
          const liqFix = sure && v.liq != null && (v.liq > 0 ? !(now.liq > 0) || Math.abs((now.liq / v.liq - 1) * 100) > LIQ_FIX_PCT : now.liq > 0);
          const volFix = sure && v.vol > 0 && (!(now.vol > 0) || now.vol < v.vol * VOL_FLOOR);
          const h24At = v.h24Status === "verified" && v.h24 != null ? Number((((1 + v.h24 / 100) * at) / v.price - 1) * 100) : null;
          const pcFix = h24At != null && (now.h24 == null || Math.abs(now.h24 - h24At) > 1);
          if (!priceFix && !mcapFix && !liqFix && !volFix && !pcFix) continue;
          updates[addr] = {
            priceUsd: at,
            ...(priceFix ? {} : { keepPrice: true }),
            ...(pcFix ? { h24: Number(h24At.toFixed(2)) } : {}),
            ...(mcapFix ? { mcap: Math.round(wantMcap) } : {}),
            ...(liqFix ? { liq: v.liq, liqExact: true } : {}),
            ...(volFix ? { vol: v.vol } : {}),
          };
          fixed += 1;
        }
        noteChecked(Object.keys(chainResults).map((k) => k.slice(k.indexOf(":") + 1)));
        if (fixed && typeof fixRef.current === "function") fixRef.current(updates);
        if (typeof window !== "undefined") window.__priceVerify = { results, chainResults, updates, at: Date.now() };
        STATUS.checkedAt = Date.now();
        STATUS.checked = Object.keys(results).length + Object.keys(chainResults).length;
        STATUS.fixed = fixed;
        STATUS.verified = verified;
        STATUS.exact = exact;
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

// Coins shown outside the table (the King of the Hill banner, the top ticker) are checked the same way, every
// 15 s, unless the table's own checker sent them a moment ago: they pin the same reference prices and the quote
// store gets the robot's figures, so the banner, the ticker and the table show one price and one % per coin
// (the table's checker only sends its own rows, and a banner coin can be on another tab)
export function useCoinCheck(mints, everyMs = 15000) {
  // the same coins in another order are the same check (the lists re-sort every few seconds)
  const key = Array.from(new Set((mints || []).filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(m || "")))))
    .slice(0, 30)
    .sort()
    .join(",");
  useEffect(() => {
    if (!key) return undefined;
    let stop = false;
    let busy = false;
    const run = async () => {
      if (stop || busy || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
      const due = key.split(",").filter((m) => Date.now() - (LAST_CHECK.get(m) || 0) > everyMs - 1500);
      if (!due.length) return;
      busy = true;
      try {
        const r = await fetch("/api/verify-prices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ coins: due.map((mint) => ({ mint })) }),
        });
        if (!r.ok || stop) return;
        const { results = {}, bad } = await r.json();
        if (bad) dropSafety(bad, 3 * 60e3);
        noteChecked(Object.keys(results));
        const out = {};
        for (const [mint, v] of Object.entries(results)) {
          if (!(v?.price > 0)) continue;
          if (v.status === "exact") noteExactCurve(mint);
          const { b24, b1 } = checkedRefs(v);
          setCheckedBaselines(mint, b24, b1);
          // a live tick the table published in the last 10 s is newer than the check: its price stays
          const q = liveQuote(mint);
          const price = q?.priceUsd > 0 && Date.now() - q.t < 10000 ? q.priceUsd : v.price;
          const g = computeLiveGrowthRates(mint, price, null, v.h1Status === "single" ? v.h1 : null);
          out[mint] = {
            priceUsd: price,
            h24: g.h24,
            h1: g.h1,
            ...(v.mcap > 0 ? { mcap: Math.round(v.mcap * (price / v.price)) } : {}),
            ...(v.liq != null ? { liq: v.liq } : {}),
            ...(v.vol != null ? { vol: v.vol } : {}),
          };
        }
        if (Object.keys(out).length) putQuotes(out);
      } catch {} finally {
        busy = false;
      }
    };
    const first = setTimeout(run, 1500);
    const timer = setInterval(run, Math.max(5000, Math.floor(everyMs / 3)));
    return () => {
      stop = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [key, everyMs]);
}
