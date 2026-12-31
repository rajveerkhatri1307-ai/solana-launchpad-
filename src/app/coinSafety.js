"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { coinChain } from "./chains";

// The site shows a Solana coin only after /api/coin-safety has passed it (no freeze or mint
// authority left on, no Token-2022 trap, not flagged by Jupiter, top holders under 60%, and Jupiter
// can sell it back). A coin that fails is hidden everywhere; one not checked yet waits a moment
// (verdicts are kept in this browser for returning visits). Only when the check itself can't be
// reached are unchecked coins shown, so the site never goes empty because of an outage.
// Coins on other chains are checked too (api/chainSafety.js: GoPlus's contract analysis and buy/sell
// simulation: honeypots, sell taxes, owner tricks, holder concentration); the all-chains list only
// carries coins that passed (`chainSafe`). Chains no contract check covers keep the depth rule: $50K+
// liquidity and a pool at least 3 days old. Big exchange coins (CoinGecko) are always shown.
const KEY = "pr_safe_v2"; // v1 could hold "top holders" verdicts from a coin's first minutes for 6 h
const OK_TTL = 30 * 60e3;
const OK_TTL_YOUNG = 5 * 60e3; // a coin under a day old is asked again sooner: rugs happen in its first hours (the server re-reads it as often)
const BAD_TTL = 6 * 3600e3;
const SOON_TTL = 10 * 60e3; // the server says this verdict can change soon (Jupiter's first-minutes "suspicious" flag)
// (verdicts saved before the server said so are recognised by their words)
const soonOf = (v) => !v.ok && (v.soon || /suspicious by Jupiter/.test(v.why || ""));
const RECHECK = 45e3; // ask again for coins whose sell check is still running
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;

const S = { v: new Map(), pend: new Map(), subs: new Set(), ver: 0, fails: 0, open: false, timer: null, busy: false, loaded: false, saveT: null };

function load() {
  if (S.loaded || typeof window === "undefined") return;
  S.loaded = true;
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "{}");
    const now = Date.now();
    for (const [k, v] of Object.entries(j)) if (v && now - v.at < (v.ok ? OK_TTL : soonOf(v) ? SOON_TTL : BAD_TTL)) S.v.set(k, v);
  } catch {}
}
function save() {
  if (S.saveT) return;
  S.saveT = setTimeout(() => {
    S.saveT = null;
    try {
      const o = {};
      let n = 0;
      for (const [k, v] of S.v) {
        if (v.wait || v.soft) continue; // "being checked" is never kept, nor a verdict that is asked again soon
        o[k] = { ok: v.ok, why: v.why, at: v.at, unchecked: v.unchecked || undefined };
        if (++n > 8000) break;
      }
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch {}
  }, 3000);
}
const bump = () => {
  S.ver++;
  S.subs.forEach((f) => f());
};

export function solanaMintOf(c) {
  const a = c?.baseToken?.address;
  return coinChain(c) === "solana" && MINT.test(a || "") ? a : null;
}

// The verdict's key: a Solana mint, or "chain:address" for a coin on another chain
export function safetyKeyOf(c) {
  const ch = coinChain(c);
  const a = c?.baseToken?.address || "";
  if (!ch || !a) return null;
  if (ch === "solana") return MINT.test(a) ? a : null;
  return `${ch}:${EVM.test(a) ? a.toLowerCase() : a}`;
}

function due(key, young) {
  const v = S.v.get(key);
  if (!v) return true;
  const age = Date.now() - v.at;
  if (v.wait) return Date.now() - (v.asked || 0) > RECHECK;
  if (age > (v.ok || v.unchecked || v.soft ? (young && v.ok ? OK_TTL_YOUNG : OK_TTL) : soonOf(v) ? SOON_TTL : BAD_TTL)) return true;
  return v.ok && v.sell === "pending" && Date.now() - (v.asked || 0) > RECHECK;
}

async function flush() {
  S.timer = null;
  if (S.busy || !S.pend.size) return;
  S.busy = true;
  const batch = [...S.pend.entries()].slice(0, 300);
  batch.forEach(([m]) => S.pend.delete(m));
  try {
    const r = await fetch("/api/coin-safety", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: batch.map(([key, x]) => (x.chain ? { mint: x.addr, chain: x.chain } : { mint: key, price: x.price })),
      }),
      signal: AbortSignal.timeout(25000),
    });
    const d = r.ok ? await r.json() : null;
    if (!d?.verdicts) throw new Error("no verdicts");
    const now = Date.now();
    for (const [m, x] of Object.entries(d.verdicts))
      S.v.set(m, { ok: !!x.ok, why: x.why, sell: x.sell, wait: x.wait || undefined, soft: x.soft, unchecked: x.unchecked || undefined, soon: x.soon || undefined, at: now, asked: now });
    S.fails = 0;
    if (S.open) S.open = false;
    save();
    bump();
  } catch {
    S.fails++;
    if (S.fails >= 2 && !S.open) {
      S.open = true; // the check can't be reached: don't empty the site
      bump();
    }
    batch.forEach(([m, p]) => S.pend.set(m, p));
    await new Promise((res) => setTimeout(res, Math.min(30000, 3000 * S.fails)));
  } finally {
    S.busy = false;
    if (S.pend.size) S.timer = setTimeout(flush, 150);
  }
}

// Ask for the coins that have no fresh verdict (batched, 300 per request)
export function requestSafety(coins) {
  load();
  let added = false;
  for (const c of coins || []) {
    const m = safetyKeyOf(c);
    if (!m || S.pend.has(m)) continue;
    const ch = coinChain(c);
    // the all-chains list only carries coins the server's check passed
    if (ch !== "solana" && c.chainSafe && !S.v.get(m)?.ok) {
      S.v.set(m, { ok: true, at: Date.now() });
      bumpSoon();
      continue;
    }
    const born = Number(c.createdAt) || Date.parse(c.createdAt || c.pairCreatedAt || "") || Number(c.pairCreatedAt) || 0;
    if (!due(m, ch === "solana" && born > 0 && Date.now() - born < 86400000)) continue;
    const v = S.v.get(m);
    if (v) v.asked = Date.now();
    S.pend.set(m, ch === "solana" ? { price: Number(c.priceUsd) || 0 } : { chain: ch, addr: c.baseToken.address });
    added = true;
  }
  if (added && !S.timer && !S.busy) S.timer = setTimeout(flush, 120);
}

/** Verdicts that came with the table's first screen (api/firstScreen.js), checked on the server a moment ago. */
export function seedSafety(verdicts) {
  load();
  const now = Date.now();
  let n = 0;
  for (const [m, x] of Object.entries(verdicts || {})) {
    if (!MINT.test(m) || !x?.ok || S.v.get(m)?.ok === false) continue;
    S.v.set(m, { ok: true, sell: x.sell, at: now, asked: now });
    n++;
  }
  if (n) bump();
}

/** Coins the server failed after they were listed (the new-coin robot hears Jupiter's audit of a coin launched
 *  seconds ago): hidden at once, not when this browser's verdict runs out. */
export function dropSafety(bad, recheckMs = 0) {
  load();
  const now = Date.now();
  // recheckMs: asked again after that long instead of after 6 h (a curve that gets buyers again can pay sellers again)
  const at = recheckMs > 0 ? now - BAD_TTL + recheckMs : now;
  let n = 0;
  for (const [m, why] of Object.entries(bad || {})) {
    if (!MINT.test(m)) continue;
    const old = S.v.get(m);
    if (old && !old.ok && old.why === String(why || "").slice(0, 200)) continue; // already hidden for this
    const w = String(why || "failed the scam check").slice(0, 200);
    S.v.set(m, { ok: false, why: w, soon: /suspicious by Jupiter/.test(w) || undefined, at, asked: now });
    n++;
  }
  if (n) bump();
}

let bumpT = null;
function bumpSoon() {
  if (bumpT) return;
  bumpT = setTimeout(() => {
    bumpT = null;
    bump();
  }, 200);
}

const DAY = 86400e3;
function otherChainOk(c) {
  const liq = Number(c?.liquidity?.usd) || 0;
  const t = c?.pairCreatedAt || c?.createdAt;
  const born = Number(t) || Date.parse(t || "") || 0;
  return liq >= 50000 && born > 0 && Date.now() - born >= 3 * DAY;
}

// { state: "ok" | "bad" | "checking", why }
export function safetyOf(c) {
  const m = safetyKeyOf(c);
  if (!m) return { state: "ok" };
  load();
  const v = S.v.get(m);
  if (v?.unchecked) return otherChainOk(c) ? { state: "ok" } : { state: "bad", why: "no contract check on this chain, and under $50K liquidity or 3 days of trading" };
  if (v && !v.wait) return v.ok ? { state: "ok" } : { state: "bad", why: v.why };
  // the scanner hasn't finished this coin yet: one with real depth ($50K+ liquidity, 3+ days) is shown meanwhile
  // (not Solana: a Solana coin waits for Jupiter's record; copies fake a big pool with an out-of-range price)
  if (v?.wait && coinChain(c) !== "solana" && otherChainOk(c)) return { state: "ok" };
  return { state: "checking" };
}

// Whether a coin may be shown in lists and search
export function isShownSafe(c) {
  const ch = coinChain(c);
  if (!ch) return true; // exchange coin (CoinGecko)
  const s = safetyOf(c);
  if (s.state === "ok") return true;
  // the check itself can't be reached: Solana coins are shown (an outage never empties the site),
  // other chains' only with real depth
  return s.state === "checking" && S.open && (ch === "solana" || otherChainOk(c));
}

const subscribe = (f) => {
  S.subs.add(f);
  return () => S.subs.delete(f);
};
export function useSafetyVersion() {
  return useSyncExternalStore(subscribe, () => S.ver, () => 0);
}

// The list with failing (and not yet checked) coins left out; keeps asking while coins are on screen
export function useSafeCoins(coins) {
  const ver = useSafetyVersion();
  const ref = useRef(coins);
  ref.current = coins;
  useEffect(() => {
    requestSafety(coins);
  }, [coins]);
  useEffect(() => {
    const t = setInterval(() => requestSafety(ref.current), 20000);
    return () => clearInterval(t);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (coins || []).filter(isShownSafe), [coins, ver]);
}

// One coin's verdict (coin page): asks right away
export function useCoinSafety(c) {
  const ver = useSafetyVersion();
  const m = safetyKeyOf(c);
  useEffect(() => {
    if (m) requestSafety([c]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => safetyOf(c), [m, ver]);
}
