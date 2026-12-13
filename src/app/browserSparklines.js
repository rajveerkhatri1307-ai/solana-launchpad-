"use client";

// Fetches real 24h lines straight from GeckoTerminal in the visitor's browser.
// Used when the server cannot get them (data sites often block or rate-limit shared
// hosting IPs); each visitor has their own GeckoTerminal allowance (~30 calls/min).
import { combine, finish, last24h } from "./sparkMath";

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const HEADERS = { Accept: "application/json;version=20230302" };
const GAP_MS = 2200; // ~27 calls/min
const TRIED = new Map(); // addr -> last attempt time
const POOLS = new Map(); // mint -> pool
let pausedUntil = 0;
let lastCall = 0;

async function gt(url) {
  const wait = Math.max(pausedUntil, lastCall + GAP_MS) - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  try {
    const r = await fetch(url, { headers: HEADERS });
    if (r.status === 429) {
      pausedUntil = Date.now() + 60000;
      return null;
    }
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

const rowsOf = (j) => {
  const list = j?.data?.attributes?.ohlcv_list;
  return Array.isArray(list) ? list.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
};

async function sparkForPool(pool) {
  const base = `${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute`;
  // 5m bars: one call covers the whole day
  const m5 = rowsOf(await gt(`${base}?aggregate=5&limit=288`));
  const day = last24h(m5);
  if (day.length === 0) return [];
  // Young or quiet coin: add 1m detail when 5m gives few points
  const spanH = (day[day.length - 1].t - day[0].t) / 3600;
  if (day.length < 120 || spanH < 8) {
    const m1 = rowsOf(await gt(`${base}?aggregate=1&limit=1000`));
    if (m1.length) return finish(combine(m1, m5));
  }
  return finish(day);
}

/**
 * Fetch lines one by one for coins the server could not provide.
 * coins: [{ addr, pair }], onSpark(addr, pts), isCancelled()
 */
export async function fillMissingSparks(coins, onSpark, isCancelled) {
  for (const { addr, pair } of coins) {
    if (isCancelled()) return;
    const last = TRIED.get(addr);
    if (last && Date.now() - last < 120000) continue;
    TRIED.set(addr, Date.now());

    let pool = POOLS.get(addr) || (pair && pair !== addr ? pair : "");
    let pts = pool ? await sparkForPool(pool) : [];
    if (pts.length < 2 && !POOLS.has(addr)) {
      const j = await gt(`${GT}/tokens/${encodeURIComponent(addr)}/pools?page=1`);
      const found = j?.data?.[0]?.attributes?.address;
      if (found && found !== pool) {
        pool = found;
        pts = await sparkForPool(pool);
      }
    }
    if (pts.length >= 2) {
      POOLS.set(addr, pool);
      onSpark(addr, pts); // keep the result even if the table re-ran meanwhile
    }
  }
}

