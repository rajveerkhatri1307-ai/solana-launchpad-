"use client";

// Real figures from Jupiter (tokens/v2/search, up to 100 coins a call) for Spot rows that the coin
// list sent without one: Jupiter's own 5m/1h/6h/24h price change, 24h volume, market cap and the
// coin's first-pool date (its age). Nothing here is estimated: a figure Jupiter doesn't have stays
// missing, and the Spot list leaves that row out instead of showing a blank.
import { useEffect, useSyncExternalStore } from "react";

const S = (globalThis.__ccSpotStats ||= { map: new Map(), inflight: new Set(), v: 0, ls: new Set() });
const TTL = 60_000;
const emit = () => {
  S.v++;
  S.ls.forEach((l) => l());
};
const sub = (l) => {
  S.ls.add(l);
  return () => S.ls.delete(l);
};

// undefined = not asked yet, null = Jupiter has no record of it
export function jupStats(mint) {
  const e = S.map.get(mint);
  return e ? e.t : undefined;
}

async function fetchBatch(mints) {
  mints.forEach((m) => S.inflight.add(m));
  try {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${mints.join(",")}`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const arr = await r.json();
    const got = new Map((Array.isArray(arr) ? arr : []).map((t) => [t.id, t]));
    const at = Date.now();
    mints.forEach((m) => S.map.set(m, { t: got.get(m) || null, at }));
    emit();
  } catch {
    // busy or blocked: ask again on the next round
  } finally {
    mints.forEach((m) => S.inflight.delete(m));
  }
}

export function requestStats(mints) {
  const now = Date.now();
  const need = [...new Set(mints)].filter((m) => {
    if (!m || S.inflight.has(m)) return false;
    const e = S.map.get(m);
    return !e || now - e.at > TTL;
  });
  for (let i = 0; i < need.length; i += 100) fetchBatch(need.slice(i, i + 100));
}

export function useSpotStats(mints) {
  const key = mints.join(",");
  useEffect(() => {
    if (!key) return undefined;
    const list = key.split(",");
    requestStats(list);
    const id = setInterval(() => requestStats(list), TTL);
    return () => clearInterval(id);
  }, [key]);
  return useSyncExternalStore(sub, () => S.v, () => 0);
}

// Jupiter's change over a window (5m | 1h | 6h | 24h), or null
export function jupChange(t, win) {
  const v = t?.[`stats${win}`]?.priceChange;
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null;
}
export function jupVolume24(t) {
  const s = t?.stats24h;
  if (!s) return 0;
  return (Number(s.buyVolume) || 0) + (Number(s.sellVolume) || 0);
}
export function jupBorn(t) {
  return Date.parse(t?.firstPool?.createdAt || t?.createdAt || "") || 0;
}
