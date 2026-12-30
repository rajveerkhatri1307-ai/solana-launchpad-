"use client";
import { gtJson as gtQueue, GT_PRIORITY } from "./gtBrowser";
import { waitWhileChartOpen } from "./gtPriority";

// Backup source for the coin table: fetches real 24h lines straight from GeckoTerminal
// in the visitor's browser, for coins the server still has not delivered (data sites
// often block or rate-limit shared hosting IPs). Each visitor has their own
// GeckoTerminal allowance (~30 calls/min); this uses one call per coin at ~25/min.
import { combine, finish, last24h, gtTradeRows, sameAddr } from "./sparkMath";
import { openTf } from "./chartOpen";
import { chartKey, rememberChart, recallChart, setMissingCharts } from "./chartMemory";
import { gtNetworkOf } from "./chains";
import { sound, badPool } from "./feedTruth";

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

const rowsOf = (j, pool) => {
  const list = sound(j?.data?.attributes?.ohlcv_list, pool, 300); // none when the feed jumps between two prices
  return Array.isArray(list) ? list.map((r) => ({ t: Number(r[0]), c: Number(r[4]) })) : [];
};

// The coin page opens on the last 24 hours (chartOpen.js), which is exactly what these 288 real 5-minute candles
// cover, for a coin of any age. Kept for the page (chartMemory.js), so tapping a row draws real candles at once while
// the 15-minute (or a young coin's 1-minute) ones load.
function keepForChart(j, addr, pool, row, born) {
  if (!row || !sameAddr(pool, row)) return;
  const list = j?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list) || list.length < 8) return;
  const c = list
    .map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5] || 0) }))
    .filter((x) => x.time > 0 && x.open > 0 && x.close > 0)
    .sort((a, b) => a.time - b.time);
  rememberChart(chartKey(addr, row, openTf(born)), "5m", c, 1);
}

async function lineFor(addr, pair, net = "solana", row = "", born = 0) {
  const GT = `${GT_ROOT}/${net}`;
  const known = pair && pair !== addr ? pair : "";
  if (known) {
    const pts = await linePool(known, addr, net, row, born);
    if (pts.length >= 2) return { pts, pool: known };
  }
  // The pool we had may not be indexed by GeckoTerminal: use the coin's own top pool
  const j = await gt(`${GT}/tokens/${encodeURIComponent(addr)}/pools?page=1`);
  const pool = j?.data?.[0]?.attributes?.address || "";
  return pool && !sameAddr(pool, known) ? { pts: await linePool(pool, addr, net, row, born), pool } : { pts: [], pool: "" };
}

async function linePool(pool, addr, net = "solana", row = "", born = 0) {
  const GT = `${GT_ROOT}/${net}`;
  // GeckoTerminal keys EVM pools in lowercase (DexScreener writes them mixed-case)
  if (String(pool).startsWith("0x")) pool = String(pool).toLowerCase();
  const base = `${GT}/pools/${encodeURIComponent(pool)}/ohlcv/minute`;
  const j5 = await gt(`${base}?aggregate=5&limit=288&token=${encodeURIComponent(addr)}`);
  const m5 = rowsOf(j5, pool);
  if (badPool(pool)) return []; // its trades are priced the same way
  keepForChart(j5, addr, pool, row, born);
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
      const { addr, pair, net, bare, isWanted, row, born } = QUEUE.splice(pick, 1)[0];
      QUEUED.delete(addr);
      if (!isWanted(addr)) continue; // server delivered it meanwhile
      DONE.set(addr, Date.now());
      const { pts, pool } = await lineFor(addr, pair, net || "solana", row, born);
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
  for (const { addr, pair, net, bare, row, created } of coins) {
    if (QUEUED.has(addr)) continue;
    const last = DONE.get(addr);
    if (last && Date.now() - last < 180000) continue;
    QUEUED.add(addr);
    QUEUE.push({ addr, pair, net, bare: Boolean(bare), isWanted, row: row || "", born: created || 0 });
  }
  work();
}

// Charts the server didn't have ready for the rows on screen (chartMemory.js): the same real 24 hours in 5-minute
// candles straight from GeckoTerminal in this browser, one row at a time from its spare allowance (background
// priority, never while a coin page is open), so tapping any row on screen draws real candles at once.
const WARM = [];
const WARMED = new Map(); // addr -> when its candles were fetched here
let warming = false;
async function warmNext() {
  if (warming) return;
  warming = true;
  try {
    while (WARM.length) {
      const i = WARM.findIndex((w) => ON_SCREEN.has(w.addr));
      if (i < 0) {
        WARM.length = 0;
        break;
      }
      const it = WARM.splice(i, 1)[0];
      if (recallChart(chartKey(it.addr, it.pair, openTf(it.born)))) continue; // it arrived meanwhile
      WARMED.set(it.addr, Date.now());
      const net = it.chain ? gtNetworkOf(it.chain) : "solana";
      if (!net) continue;
      const pool = String(it.pair).startsWith("0x") ? String(it.pair).toLowerCase() : it.pair;
      await waitWhileChartOpen();
      const j = await gtQueue(`${GT_ROOT}/${net}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=5&limit=288&token=${encodeURIComponent(it.addr)}`, GT_PRIORITY.BACKGROUND).catch(() => null);
      if (!j || rowsOf(j, pool).length < 8 || badPool(pool)) continue; // rowsOf runs the price-feed check
      keepForChart(j, it.addr, pool, it.pair, it.born);
    }
  } finally {
    warming = false;
  }
}
setMissingCharts((items) => {
  for (const it of items) {
    if (it.cg || !it.pair || !it.addr) continue;
    if (Date.now() - (WARMED.get(it.addr) || 0) < 8 * 60000 || WARM.some((w) => w.addr === it.addr)) continue;
    WARM.push(it);
  }
  while (WARM.length > 40) WARM.shift();
  warmNext();
});
