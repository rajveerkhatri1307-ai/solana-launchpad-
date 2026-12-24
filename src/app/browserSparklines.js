"use client";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";
import { waitWhileChartOpen } from "./gtPriority";

// Backup source for the coin table: fetches real 24h lines straight from GeckoTerminal
// in the visitor's browser, for coins the server still has not delivered (data sites
// often block or rate-limit shared hosting IPs). Each visitor has their own
// GeckoTerminal allowance (~30 calls/min); this uses one call per coin at ~25/min.
import { combine, finish, last24h, gtTradeRows, sameAddr } from "./sparkMath";

const GT_ROOT = "https://api.geckoterminal.com/api/v2/networks";

const QUEUE = []; // [{ addr, pair }] in table order
const ON_SCREEN = new Set(); // rows currently visible

// Watches each row's chart cell so the coins the visitor is looking at load first
let observer = null;
export function watchRow(el) {
  if (!el || typeof IntersectionObserver === "undefined") return;
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const addr = e.target.dataset.addr;
          if (!addr) continue;
          if (e.isIntersecting) ON_SCREEN.add(addr);
          else ON_SCREEN.delete(addr);
        }
      },
      { rootMargin: "300px 0px" }
    );
  }
  observer.observe(el);
}
export const isOnScreen = (addr) => ON_SCREEN.has(addr);
const QUEUED = new Set();
const DONE = new Map(); // addr -> last attempt
let running = false;
let listener = () => {};

async function gt(url) {
  await waitWhileChartOpen();
  return gtQueue(url, GT_PRIORITY.NORMAL);
}

const rowsOf = (j) => {
  const list = j?.data?.attributes?.ohlcv_list;
  return Array.isArray(list) ? list.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
};

async function lineFor(addr, pair, net = "solana") {
  const GT = `${GT_ROOT}/${net}`;
  const known = pair && pair !== addr ? pair : "";
  if (known) {
    const pts = await linePool(known, addr, net);
    if (pts.length >= 2) return { pts, pool: known };
  }
  // The pool we had may not be indexed by GeckoTerminal: use the coin's own top pool
  const j = await gt(`${GT}/tokens/${encodeURIComponent(addr)}/pools?page=1`);
  const pool = j?.data?.[0]?.attributes?.address || "";
  return pool && !sameAddr(pool, known) ? { pts: await linePool(pool, addr, net), pool } : { pts: [], pool: "" };
}

async function linePool(pool, addr, net = "solana") {
  const GT = `${GT_ROOT}/${net}`;
  // GeckoTerminal keys EVM pools in lowercase (DexScreener writes them mixed-case)
  if (String(pool).startsWith("0x")) pool = String(pool).toLowerCase();
  const base = `${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute`;
  const m5 = rowsOf(await gt(`${base}?aggregate=5&limit=288&token=${encodeURIComponent(addr)}`));
  const day = last24h(m5);
  if (day.length >= 12) return finish(day); // enough real candles; the server's recorded prices fill the rest
  // Young coin: its last 300 real trades usually cover its whole life
  const trades = gtTradeRows(await gt(`${GT}/pools/${encodeURIComponent(pool)}/trades`), addr);
  const merged = combine(trades, m5);
  return finish(merged.length >= day.length ? merged : day);
}

async function work() {
  if (running) return;
  running = true;
  try {
    while (QUEUE.length > 0) {
      // Rows on screen with no line at all first (a coin on another chain has only this one, or the server's
      // recent few minutes), then the rest on screen, then the rest in table order
      let pick = QUEUE.findIndex((q) => q.bare && ON_SCREEN.has(q.addr));
      if (pick < 0) pick = QUEUE.findIndex((q) => ON_SCREEN.has(q.addr));
      if (pick < 0) pick = 0;
      const { addr, pair, net, bare, isWanted } = QUEUE.splice(pick, 1)[0];
      QUEUED.delete(addr);
      if (!isWanted(addr)) continue; // server delivered it meanwhile
      DONE.set(addr, Date.now());
      const { pts, pool } = await lineFor(addr, pair, net || "solana");
      if (pts.length >= 2) listener(addr, pts, pool);
      // nothing came back (GeckoTerminal busy, or it lists the pool a little later): a row with no line is
      // asked again in a minute instead of three
      else if (bare) DONE.set(addr, Date.now() - 120000);
    }
  } finally {
    running = false;
  }
}

/**
 * coins: [{ addr, pair }] still missing, in table order.
 * isWanted(addr): false once the line arrived from elsewhere.
 * onSpark(addr, pts): called with each line found.
 */
export function queueBrowserSparks(coins, isWanted, onSpark) {
  listener = onSpark;
  for (const { addr, pair, net, bare } of coins) {
    if (QUEUED.has(addr)) continue;
    const last = DONE.get(addr);
    if (last && Date.now() - last < 180000) continue;
    QUEUED.add(addr);
    QUEUE.push({ addr, pair, net, bare: Boolean(bare), isWanted });
  }
  work();
}
