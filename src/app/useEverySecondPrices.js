"use client";

import { browserEase } from "./speedWatch";
import { useEffect, useRef } from "react";
import { isOnScreen } from "./browserSparklines";
import { verifiedPoolFor, isStaleDexPrice } from "./priceVerifier";
import { markCurveSeen } from "./useSolanaLiveTape";
import { isOtherCurve } from "./curveDex";
import { dropSafety } from "./coinSafety";
import { followCurves, onCurveTicks, setStreamSolUsd, streamSlot, noteSlot, streamState, streaming } from "./curveStream";

const BASELINE_24H_CACHE = new Map();
const BASELINE_1H_CACHE = new Map();
// Coins still on a pump.fun bonding curve: the server's price robot reads the curve on-chain (every
// 2.5 s while on screen). For them that exact price, market cap and liquidity (real SOL x 2) is shown,
// never DexScreener's copy of the curve, which can be seconds to minutes behind.
const CURVES = new Map(); // mint -> last on-chain answer (ms)
const NOT_CURVE = new Map(); // mint -> until when it isn't asked again (it trades in a pool)
const isCurve = (m) => Date.now() - (CURVES.get(m) || 0) < 120000;
// the price checker found the coin still on its bonding curve (the robot's exact on-chain price): from now
// on it is asked for its curve every second and DexScreener's (often minutes old) copy of the curve isn't used
export function noteExactCurve(m) {
  if (!m) return;
  CURVES.set(m, Date.now());
  NOT_CURVE.delete(m);
}
// What DexScreener served for each pool lately. Its servers hand out copies of a pool a few seconds apart
// (tokens/v1 and latest/dex, and even one URL asked twice), so answers can alternate between the pool's
// newer and older price. A price never served before is news and moves the row; one served before and then
// left behind is an older copy, and the row goes back to it only when DexScreener keeps serving it (the
// pool really returned there): rows and their live charts never zigzag between two copies.
const DEX_TRACK = new Map(); // pool -> { cur, seen: Map(price -> first served), run, runN }
function dexNews(pool, prices) {
  const now = Date.now();
  let t = DEX_TRACK.get(pool);
  if (!t) {
    t = { cur: null, seen: new Map(), run: null, runN: 0 };
    DEX_TRACK.set(pool, t);
    if (DEX_TRACK.size > 3000) DEX_TRACK.delete(DEX_TRACK.keys().next().value);
  }
  for (const [v, at] of t.seen) if (now - at > 90000 && v !== t.cur) t.seen.delete(v);
  let out = null;
  for (const v of prices) {
    if (v === t.run) t.runN += 1;
    else {
      t.run = v;
      t.runN = 1;
    }
    if (v === t.cur) continue;
    const first = !t.seen.has(v);
    if (first) t.seen.set(v, now);
    if (first || t.runN >= 3) {
      t.cur = v;
      out = v;
    }
  }
  return out;
}
// Each coin's main pool as seen in DexScreener's full list of its pools (latest/dex), kept 10 min, and when
// each coin was last asked that way
const MAIN_POOL = new Map();
const FULL_SEEN = new Map();
const mainPoolFor = (m) => {
  const v = MAIN_POOL.get(m);
  return v && Date.now() - v.t < 600000 ? v.pool : null;
};
const notCurve = (m) => (NOT_CURVE.get(m) || 0) > Date.now();
// The pool a row's live price is taken from: the checker's verified pool, else the coin's main pool
// The pool a row's price came from (its last DexScreener tick), else the coin's main pool
const ROW_POOL = new Map();
export const rowPoolFor = (m) => ROW_POOL.get(m) || verifiedPoolFor(m) || mainPoolFor(m);

// Keeps % changes live between data refreshes without inventing anything: a real figure
// (DexScreener's own % change, passed with fresh=true) sets the reference price
// (the source's own price / (1 + change)); on-chain price ticks in between move the % with the price.
// refPrice: the price the source measured its change from (DexScreener's, when the price shown is the
// on-chain one), so the % always belongs to the price shown next to it.
// With no real figure yet, the change stays unknown (null).
const okPct = (v) => v != null && Number.isFinite(Number(v)) && Number(v) > -100;

// Reference prices the server's price robot checked (api/verify-prices, every 8-15 s for the rows on
// screen): where the price was 24h / 1h ago, or a young coin's first real trade, picked from the sources
// that match the coin's real price history. They win over a source's own reference for a minute.
// -1 = no source matches the coin's real history: no figure is shown.
const CHECKED_24H = new Map(); // mint -> { b, t }
const CHECKED_1H = new Map();
// pinned 3 min: rows off screen are checked in turn (about every minute), and a figure must never fall back to
// a source's own reference between two checks (a young coin's sources can differ 2x); every check renews or
// replaces it
const CHECKED_MS = 180000;
export function setCheckedBaselines(mint, b24, b1) {
  if (!mint) return;
  const t = Date.now();
  if (b24 != null && (b24 > 0 || b24 === -1)) CHECKED_24H.set(mint, { b: b24, t });
  if (b1 != null && (b1 > 0 || b1 === -1)) CHECKED_1H.set(mint, { b: b1, t });
  if (CHECKED_24H.size > 3000) for (const [m, v] of CHECKED_24H) if (t - v.t > CHECKED_MS) CHECKED_24H.delete(m);
  if (CHECKED_1H.size > 3000) for (const [m, v] of CHECKED_1H) if (t - v.t > CHECKED_MS) CHECKED_1H.delete(m);
}
const checkedOf = (map, mint) => {
  const v = map.get(mint);
  return v && Date.now() - v.t < CHECKED_MS ? v.b : 0;
};
/** A coin-list row with its % changes measured from the reference prices the price robot checked in the last
 *  3 minutes, at the row's own price: a list that carries another pool's % never replaces a checked figure. */
export function withCheckedRefs(c) {
  const a = c?.baseToken?.address;
  const p = Number(c?.priceUsd);
  const k24 = checkedOf(CHECKED_24H, a);
  const k1 = checkedOf(CHECKED_1H, a);
  if (!(p > 0) || (!k24 && !k1)) return c;
  const pc = { ...(c.priceChange || {}) };
  if (k24) pc.h24 = k24 > 0 ? Number(((p / k24 - 1) * 100).toFixed(2)) : null;
  if (k1) pc.h1 = k1 > 0 ? Number(((p / k1 - 1) * 100).toFixed(2)) : null;
  return { ...c, priceChange: pc };
}

export function computeLiveGrowthRates(mint, livePrice, h24 = null, h1 = null, fresh = false, refPrice = 0) {
  const p = Number(livePrice || 0);
  if (!mint || !(p > 0)) return { h24: okPct(h24) ? Number(h24) : null, h1: okPct(h1) ? Number(h1) : null };
  const ref = Number(refPrice) > 0 ? Number(refPrice) : p;
  const k24 = checkedOf(CHECKED_24H, mint);
  const k1 = checkedOf(CHECKED_1H, mint);
  if (!k24 && (fresh || !BASELINE_24H_CACHE.has(mint)) && okPct(h24)) BASELINE_24H_CACHE.set(mint, ref / (1 + Number(h24) / 100));
  if (!k1 && (fresh || !BASELINE_1H_CACHE.has(mint)) && okPct(h1)) BASELINE_1H_CACHE.set(mint, ref / (1 + Number(h1) / 100));
  const b24 = k24 || BASELINE_24H_CACHE.get(mint);
  const b1 = k1 || BASELINE_1H_CACHE.get(mint);
  // A coin that lost (almost) everything: the source rounds it to -100%, which has no
  // reference price to work from, so pass the source's own figure through
  const wiped = (v) => (v != null && Number.isFinite(Number(v)) && Number(v) <= -100 ? -100 : null);
  return {
    h24: b24 === -1 ? null : b24 > 0 ? Number(((p / b24 - 1) * 100).toFixed(2)) : wiped(h24),
    h1: b1 === -1 ? null : b1 > 0 ? Number(((p / b1 - 1) * 100).toFixed(2)) : wiped(h1),
  };
}

export function useEverySecondPrices(visibleCoins = [], onPriceUpdates) {
  const coinsRef = useRef(visibleCoins);
  const callbackRef = useRef(onPriceUpdates);
  const inFlightRef = useRef(false);
  const cycleRef = useRef(0);
  const cursorRef = useRef(0);
  const screenRef = useRef(0);

  coinsRef.current = visibleCoins;
  callbackRef.current = onPriceUpdates;

  useEffect(() => {
    const dexOrigin = "https://" + ["api", "dexscreener", "com"].join(".") + "/latest/dex/tokens";
    const owner = {}; // this table's share of the live curve stream
    const pdas = new Map(); // mint -> curve account (from the server's answers)

    // Live curve states from the chain (curveStream.js): each trade on an on-screen curve coin reaches
    // the row (price, market cap, liquidity, the % moved from the checked references) within a second
    const offTicks = onCurveTicks((batch) => {
      const mine = new Set((coinsRef.current || []).map((c) => c?.baseToken?.address));
      const updates = {};
      for (const [mint, t] of Object.entries(batch)) {
        if (!mine.has(mint)) continue;
        if (t.done) {
          // graduated: priced from its pool from now on
          CURVES.delete(mint);
          NOT_CURVE.set(mint, Date.now() + 300000);
          continue;
        }
        if (!(t.priceUsd > 0)) continue;
        CURVES.set(mint, Date.now());
        NOT_CURVE.delete(mint);
        markCurveSeen(mint);
        const growth = computeLiveGrowthRates(mint, t.priceUsd);
        updates[mint] = { priceUsd: t.priceUsd, mcap: t.mcap, liq: t.liq, liqExact: true, onCurve: true, h24: growth.h24, h1: growth.h1 };
      }
      if (Object.keys(updates).length && typeof callbackRef.current === "function") callbackRef.current(updates);
    });

    let turn = 0;
    const pollEverySecond = async () => {
      if (inFlightRef.current) return;
      // a device that can't keep up gets its prices every 2-3 seconds instead of every second (speedWatch.js)
      if (browserEase() && turn++ % (browserEase() + 1)) return;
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
      // every row on screen, 30 per DexScreener call: more than 30 rows on screen take turns, so each of them
      // still gets a fresh price every second or two
      const allOnScreen = allMints.filter((a) => isOnScreen(a));
      const screenChunks = [];
      for (let i = 0; i < allOnScreen.length; i += 30) screenChunks.push(allOnScreen.slice(i, i + 30));
      const onScreen = screenChunks.length ? screenChunks[screenRef.current % screenChunks.length] : [];
      let batch;
      if (onScreen.length && cycleRef.current % 3 !== 2) {
        batch = onScreen;
        screenRef.current += 1;
      }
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
        const dexFor = new Map(); // curve coins: DexScreener's own price and % changes (re-based to the chain's price)
        const curveCandidates = new Set(); // coins whose most-traded pair is their bonding curve

        // 1. Every second: exact live DEX prices for the next 30 coins on the page
        // Two DexScreener views of the same 30 coins: tokens/v1 always covers every coin (one
        // pool each, sometimes its old bonding curve), latest/dex lists more pools but stops
        // at 30 pools in all. Each coin then uses the pool where it is trading right now.
        // latest/dex stops at 30 pools in all, so it is asked for the ten coins of the batch it saw longest
        // ago: every coin's whole pool list comes at least every 3 s and tokens/v1 still prices all 30
        const full = [...batch].sort((a, b) => (FULL_SEEN.get(a) || 0) - (FULL_SEEN.get(b) || 0)).slice(0, 10);
        full.forEach((m) => FULL_SEEN.set(m, Date.now()));
        if (FULL_SEEN.size > 3000) FULL_SEEN.delete(FULL_SEEN.keys().next().value);
        const [v1, all] = await Promise.all([
          fetch(`https://api.dexscreener.com/tokens/v1/solana/${batch.join(",")}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`${dexOrigin}/${full.join(",")}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        const pairs = [...(Array.isArray(v1) ? v1 : []), ...(all?.pairs || [])];
        const fromAll = new Set(all?.pairs || []);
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
          const listRow = new Map((coinsRef.current || []).map((c) => [c?.baseToken?.address, c]));
          // A coin on its bonding curve: its price comes from the curve on-chain (step 2); DexScreener's
          // curve pair gives only its % changes (measured from DexScreener's own price) and 24h volume
          for (const x of pairs) {
            const m = x?.baseToken?.address;
            if (x?.chainId !== "solana" || x.dexId !== "pumpfun" || !(Number(x.priceUsd) > 0) || !solanaMints.includes(m) || dexFor.has(m)) continue;
            if (!notCurve(m)) curveCandidates.add(m);
            dexFor.set(m, {
              price: Number(x.priceUsd),
              h24: x.priceChange?.h24 ?? null,
              h1: x.priceChange?.h1 ?? null,
              vol: x.volume?.h24 ?? null,
              createdAt: x.pairCreatedAt || null,
              imageUrl: x.info?.imageUrl || "",
            });
          }
          // A whole pool list (the answer didn't reach the 30-pool cap): its best pool is the coin's main pool
          if (Array.isArray(all?.pairs) && all.pairs.length < 30) {
            for (const m of full) {
              const b = best.get(m);
              if (b && all.pairs.some((x) => x?.pairAddress === b.pairAddress)) MAIN_POOL.set(m, { pool: b.pairAddress, t: Date.now() });
            }
            if (MAIN_POOL.size > 3000) MAIN_POOL.delete(MAIN_POOL.keys().next().value);
          }
          best.forEach((pair0, mint) => {
            if (isCurve(mint)) return;
            // Stick to the coin's main pool (the robot's pick, else the one its whole pool list showed):
            // tokens/v1 answers with one pool per coin, often a minor one, whose liquidity and volume
            // aren't the coin's
            let pair = pair0;
            const vp = verifiedPoolFor(mint) || mainPoolFor(mint);
            if (vp && pair.pairAddress !== vp) {
              const exact = pairs.find((x) => x.pairAddress === vp && x.baseToken?.address === mint && Number(x.priceUsd) > 0);
              if (!exact) return held.add(mint);
              pair = exact;
            }
            // Only news about this pool moves the row (an older copy DexScreener still serves doesn't; the
            // latest/dex answer, which usually leads, is looked at last); nothing new: the row stays as it is
            const copies = pairs.filter((x) => x.pairAddress === pair.pairAddress && x.baseToken?.address === mint && Number(x.priceUsd) > 0);
            copies.sort((a, b) => Number(fromAll.has(a)) - Number(fromAll.has(b)));
            const news = dexNews(pair.pairAddress, copies.map((x) => Number(x.priceUsd)));
            // no new price: a copy at the row's current price still refreshes volume, liquidity, market cap and
            // the % changes (the row's price itself stays as it is: keepPrice)
            const same = news == null ? copies.filter((x) => Number(x.priceUsd) === DEX_TRACK.get(pair.pairAddress)?.cur).at(-1) : null;
            if (news == null && !same) return held.add(mint);
            pair = news == null ? same : copies.find((x) => Number(x.priceUsd) === news) || pair;
            // DexScreener still shows the pool price real trades already moved past: keep the verified one
            if (isStaleDexPrice(mint, pair.priceUsd)) return held.add(mint);
            const p = Number(pair.priceUsd);
            ROW_POOL.set(mint, pair.pairAddress);
            if (ROW_POOL.size > 4000) ROW_POOL.delete(ROW_POOL.keys().next().value);
            // A pool that opened less than 24h ago, well after the coin (e.g. its post-graduation
            // pool), measures "24h" from its own opening price: that is not the coin's 24h change,
            // so the coin's own figure (from its list) keeps moving with the price instead
            const opened = Number(pair.pairCreatedAt || 0);
            const born = coinBorn.get(mint) || 0;
            const notCoin24h = pair.dexId !== "pumpfun" && opened > 0 && Date.now() - opened < 86400000 && born > 0 && opened - born > 600000;
            // ... from the coin's own figure in its list; with none there, it has no 24h figure (never the pool's,
            // which an earlier tick may have used before the coin's real age was known)
            let own24 = null;
            if (notCoin24h) {
              const L = listRow.get(mint);
              const lp = Number(L?.priceUsd);
              if (okPct(L?.priceChange?.h24) && Number(L.priceChange.h24) > -100 && lp > 0) {
                BASELINE_24H_CACHE.set(mint, lp / (1 + Number(L.priceChange.h24) / 100));
                own24 = true;
              } else BASELINE_24H_CACHE.delete(mint);
            }
            const growth = computeLiveGrowthRates(mint, p, notCoin24h ? null : pair.priceChange?.h24 ?? null, pair.priceChange?.h1 ?? null, true);
            updates[mint] = {
              ...(notCoin24h && !own24 && growth.h24 == null ? { no24h: true } : {}),
              priceUsd: p,
              ...(news == null ? { keepPrice: true } : {}),
              h1: growth.h1,
              h24: growth.h24,
              liq: isOtherCurve(pair.dexId) ? 0 : Number(pair.liquidity?.usd ?? 0),
              mcap: Number(pair.marketCap || pair.fdv || 0),
              vol: pair.volume?.h24 ?? null,
              onCurve: pair.dexId === "pumpfun" || isOtherCurve(pair.dexId),
              liqExact: false,
              createdAt: pair.pairCreatedAt || null,
              imageUrl: pair.info?.imageUrl || "",
            };
          });
        }

        // 2. Coins on a bonding curve (every second while on screen) and coins DexScreener didn't
        //    answer for: the server's price robot answers from the curve read on-chain
        // Every curve coin on screen is read on-chain every second, whatever batch it is in, unless the
        // live chain stream follows it (that one delivers each trade as it lands)
        const inBatch = new Set(solanaMints);
        const curveCheckMints = [
          ...solanaMints.filter((m) => isCurve(m) || curveCandidates.has(m) || (!updates[m] && !held.has(m) && !notCurve(m))),
          ...allOnScreen.filter((m) => !inBatch.has(m) && isCurve(m) && !streaming(m)),
        ].slice(0, 30);

        if (curveCheckMints.length > 0) {
          const onchainRes = await fetch("/api/pumpfun-onchain", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mints: curveCheckMints.slice(0, 30) }),
          }).catch(() => null);

          if (onchainRes && onchainRes.ok) {
            const oJson = await onchainRes.json();
            if (oJson?.bad) dropSafety(oJson.bad, 3 * 60e3); // failed by the safety robot or the sell guard: hidden within the second
            const map = oJson?.prices || {};
            setStreamSolUsd(oJson?.solUsd);
            curveCheckMints.slice(0, 30).forEach((m) => {
              const src = map[m]?.source;
              if (src === "pump_curve") return;
              // priced by the server's robot (no pool on DexScreener yet): asked again in a few seconds
              if (src === "robot") {
                NOT_CURVE.set(m, Date.now() + 4000);
                return;
              }
              // a coin trading in a pool isn't asked every second (5 min). A coin still on its curve whose
              // on-chain price wasn't ready this time (DexScreener answered for it) stays a curve if it was read
              // on-chain in the last 2 min (its row keeps that exact price), else it is asked again in 20 s
              const pool = src === "dex" && (map[m]?.curveDone || !curveCandidates.has(m));
              if (pool || !isCurve(m)) {
                CURVES.delete(m);
                NOT_CURVE.set(m, Date.now() + (pool ? 300000 : 20000));
              }
            });
            Object.entries(map).forEach(([mint, info]) => {
              if (!(info && info.priceUsd > 0)) return;
              if (info.source === "pump_curve") {
                CURVES.set(mint, Date.now());
                NOT_CURVE.delete(mint);
                markCurveSeen(mint);
                if (info.pda) pdas.set(mint, info.pda);
                // The chain already showed this row a newer state live (curveStream): this answer was read
                // a moment earlier, so the row keeps the newer figures (its % refs and volume still refresh)
                const live = info.slot > 0 && info.slot < streamSlot(mint) ? streamState(mint) : null;
                noteSlot(mint, info.slot);
                const fig = live || info;
                const d = dexFor.get(mint);
                const growth = d
                  ? computeLiveGrowthRates(mint, fig.priceUsd, d.h24, d.h1, true, d.price)
                  : computeLiveGrowthRates(mint, fig.priceUsd);
                const u = {
                  priceUsd: fig.priceUsd,
                  mcap: fig.mcap,
                  liq: Number(fig.liq) || 0,
                  liqExact: true,
                  onCurve: true,
                  h24: growth.h24,
                  h1: growth.h1,
                };
                if (d?.vol != null) u.vol = d.vol;
                if (d?.createdAt) u.createdAt = d.createdAt;
                if (d?.imageUrl) u.imageUrl = d.imageUrl;
                updates[mint] = u;
                return;
              }
              // a coin read on-chain lately keeps its exact curve price, not DexScreener's copy of the curve
              if (!updates[mint] && !isCurve(mint)) {
                const growth = computeLiveGrowthRates(mint, info.priceUsd, info.h24, info.h1, info.source === "dex");
                updates[mint] = {
                  ...info,
                  liqExact: false,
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
        // Follow every on-screen coin still on its SOL curve live from the chain
        followCurves(
          owner,
          allOnScreen.filter((m) => isCurve(m)).map((m) => [m, pdas.get(m) || null])
        );
      } catch {} finally {
        inFlightRef.current = false;
      }
    };

    // Coins on other chains (BNB Chain, Base, Ethereum, Sui…) on screen: their main pool (the row's own,
    // from the all-chains robot) is read from DexScreener every 3 s, up to 30 pools of one chain per call,
    // chains in turn. Only news about the pool moves the row (dexNews, as above); a window longer than a
    // late pool's life (a pool that opened well after the coin) leaves the row's own figure as it is.
    let chainTurn = 0;
    let chainBusy = false;
    const pollOtherChains = async () => {
      if (chainBusy || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
      const rows = (coinsRef.current || []).filter(
        (c) => c?.chainId && c.chainId !== "solana" && c.pairAddress && c.baseToken?.address && isOnScreen(c.baseToken.address)
      );
      if (!rows.length) return;
      const byChain = new Map();
      for (const c of rows) {
        if (!byChain.has(c.chainId)) byChain.set(c.chainId, []);
        byChain.get(c.chainId).push(c);
      }
      const chains = [...byChain.keys()];
      const chain = chains[chainTurn++ % chains.length];
      const list = byChain.get(chain).slice(0, 30);
      chainBusy = true;
      try {
        const pools = [...new Set(list.map((c) => c.pairAddress))];
        const r = await fetch(`https://api.dexscreener.com/latest/dex/pairs/${encodeURIComponent(chain)}/${pools.map(encodeURIComponent).join(",")}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        const lc = (v) => String(v || "").toLowerCase();
        const updates = {};
        for (const c of list) {
          const copies = (d?.pairs || []).filter(
            (x) => lc(x?.pairAddress) === lc(c.pairAddress) && lc(x?.baseToken?.address) === lc(c.baseToken.address) && Number(x?.priceUsd) > 0
          );
          if (!copies.length) continue;
          const news = dexNews(`${chain}:${lc(c.pairAddress)}`, copies.map((x) => Number(x.priceUsd)));
          const cur = DEX_TRACK.get(`${chain}:${lc(c.pairAddress)}`)?.cur;
          const pair = news == null ? copies.filter((x) => Number(x.priceUsd) === cur).at(-1) : copies.find((x) => Number(x.priceUsd) === news);
          if (!pair) continue;
          const p = Number(pair.priceUsd);
          const opened = Number(pair.pairCreatedAt || 0);
          const ms = (v) => (typeof v === "number" ? v : Date.parse(v || "") || 0);
          const born = ms(c.createdAt);
          const late = opened > 0 && born > 0 && opened - born > 600000;
          const age = opened > 0 ? Date.now() - opened : Infinity;
          const win = (k, span) => (late && age < span ? undefined : pair.priceChange?.[k] ?? null);
          const h24 = win("h24", 864e5);
          const h1 = win("h1", 36e5);
          const growth = computeLiveGrowthRates(c.baseToken.address, p, h24 ?? null, h1 ?? null, true);
          const curve = isOtherCurve(pair.dexId);
          updates[c.baseToken.address] = {
            priceUsd: p,
            ...(news == null ? { keepPrice: true } : {}),
            ...(h24 !== undefined ? { h24: growth.h24 } : {}),
            ...(h1 !== undefined ? { h1: growth.h1 } : {}),
            // a pool's own liquidity counts even at 0: a drained pool (a rug) must show as drained, not keep the list's old figure
            liq: curve || pair.liquidity?.usd == null ? null : Number(pair.liquidity.usd) || 0,
            ...(!curve && pair.liquidity?.usd != null ? { liqExact: true } : {}),
            mcap: Number(pair.marketCap || pair.fdv || 0) || null,
            vol: pair.volume?.h24 ?? null,
            onCurve: curve || undefined,
          };
        }
        if (Object.keys(updates).length && typeof callbackRef.current === "function") callbackRef.current(updates);
      } catch {} finally {
        chainBusy = false;
      }
    };

    pollEverySecond();
    // Phones poll every 2 s: each answer repaints the visible rows, and small screens lagged at 1 s
    const phone = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 767px)").matches;
    const timer = setInterval(pollEverySecond, phone ? 2000 : 1000);
    const chainTimer = setInterval(pollOtherChains, phone ? 5000 : 3000);
    return () => {
      clearInterval(timer);
      clearInterval(chainTimer);
      offTicks();
      followCurves(owner, []);
    };
  }, []);
}
