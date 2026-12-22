"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { coinChain } from "./chains";

// The site shows a Solana coin only after /api/coin-safety has passed it (no freeze or mint
// authority left on, no Token-2022 trap, not flagged by Jupiter, top holders under 60%, and Jupiter
// can sell it back). A coin that fails is hidden everywhere; one not checked yet waits a moment
// (verdicts are kept in this browser for returning visits). Only when the check itself can't be
// reached are unchecked coins shown, so the site never goes empty because of an outage.
// Coins on other chains (no such checks) are listed only with real depth: $50K+ liquidity and a
// pool at least 3 days old. Big exchange coins (CoinGecko) are always shown.
const KEY = "pr_safe_v1";
const OK_TTL = 30 * 60e3;
const BAD_TTL = 6 * 3600e3;
const RECHECK = 45e3; // ask again for coins whose sell check is still running
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const S = { v: new Map(), pend: new Map(), subs: new Set(), ver: 0, fails: 0, open: false, timer: null, busy: false, loaded: false, saveT: null };

function load() {
  if (S.loaded || typeof window === "undefined") return;
  S.loaded = true;
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "{}");
    const now = Date.now();
    for (const [k, v] of Object.entries(j)) if (v && now - v.at < (v.ok ? OK_TTL : BAD_TTL)) S.v.set(k, v);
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
        o[k] = { ok: v.ok, why: v.why, at: v.at };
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

function due(mint) {
  const v = S.v.get(mint);
  if (!v) return true;
  const age = Date.now() - v.at;
  if (age > (v.ok ? OK_TTL : BAD_TTL)) return true;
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
      body: JSON.stringify({ items: batch.map(([mint, price]) => ({ mint, price })) }),
      signal: AbortSignal.timeout(25000),
    });
    const d = r.ok ? await r.json() : null;
    if (!d?.verdicts) throw new Error("no verdicts");
    const now = Date.now();
    for (const [m, x] of Object.entries(d.verdicts)) S.v.set(m, { ok: !!x.ok, why: x.why, sell: x.sell, at: now, asked: now });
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
    const m = solanaMintOf(c);
    if (!m || S.pend.has(m) || !due(m)) continue;
    const v = S.v.get(m);
    if (v) v.asked = Date.now();
    S.pend.set(m, Number(c.priceUsd) || 0);
    added = true;
  }
  if (added && !S.timer && !S.busy) S.timer = setTimeout(flush, 120);
}

// { state: "ok" | "bad" | "checking", why }
export function safetyOf(c) {
  const m = solanaMintOf(c);
  if (!m) return { state: "ok" };
  load();
  const v = S.v.get(m);
  if (v) return v.ok ? { state: "ok" } : { state: "bad", why: v.why };
  return { state: "checking" };
}

const DAY = 86400e3;
function otherChainOk(c) {
  const liq = Number(c?.liquidity?.usd) || 0;
  const t = c?.pairCreatedAt || c?.createdAt;
  const born = Number(t) || Date.parse(t || "") || 0;
  return liq >= 50000 && born > 0 && Date.now() - born >= 3 * DAY;
}

// Whether a coin may be shown in lists and search
export function isShownSafe(c) {
  const ch = coinChain(c);
  if (!ch) return true; // exchange coin (CoinGecko)
  if (ch !== "solana") return otherChainOk(c);
  const s = safetyOf(c);
  return s.state === "ok" || (s.state === "checking" && S.open);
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
  const m = solanaMintOf(c);
  useEffect(() => {
    if (m) requestSafety([c]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => safetyOf(c), [m, ver]);
}
