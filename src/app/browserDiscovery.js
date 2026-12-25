"use client";
import { gtRequest, GT_PRIORITY } from "./gtBrowser";

import { isGenuine } from "./coinQuality";
import { waitWhileChartOpen } from "./gtPriority";
import { isOtherCurve } from "./curveDex";
import { oddQuote } from "./feedTruth";

// More real coins, found by each visitor's own browser. GeckoTerminal rate-limits Hostinger's
// shared server address, so the server's lists miss many of the day's runners. A browser has
// its own allowance (~30 requests/minute), so it fetches GeckoTerminal's trending and new pools
// directly, a few seconds apart, and adds every genuine coin to the table. All figures are
// GeckoTerminal's own; nothing is estimated.

const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const FEEDS = [
  "trending_pools?duration=24h&include=base_token&page=1",
  "trending_pools?duration=6h&include=base_token&page=1",
  "trending_pools?duration=1h&include=base_token&page=1",
  "trending_pools?duration=24h&include=base_token&page=2",
  "new_pools?include=base_token&page=1",
  "dexes/pump-fun/pools?sort=h24_tx_count_desc&include=base_token&page=1",
  "dexes/pumpswap/pools?sort=h24_volume_usd_desc&include=base_token&page=1",
  "new_pools?include=base_token&page=2",
];
const GAP_MS = 2200;

// The deep sweep: GeckoTerminal's paged Solana lists (20 pools a page, 10 pages each), taken
// slowly so the visitor's allowance still covers the table's 24h lines and charts.
const pages = (path, from = 1, to = 10) => Array.from({ length: to - from + 1 }, (_, i) => `${path}${path.includes("?") ? "&" : "?"}include=base_token&page=${from + i}`);
const DEX_IDS = ["pump-fun", "pumpswap", "raydium", "raydium-clmm", "raydium-launchlab", "meteora", "meteora-damm-v2", "meteora-dbc", "orca", "letsbonk-fun", "boop-fun", "moonshot", "bags-fm"];
const DEEP = [
  ...pages("pools?sort=h24_volume_usd_desc"),
  ...pages("pools?sort=h24_tx_count_desc"),
  ...pages("trending_pools?duration=24h", 3),
  ...pages("trending_pools?duration=6h", 2),
  ...pages("new_pools", 3),
  ...DEX_IDS.flatMap((d) => pages(`dexes/${d}/pools?sort=h24_volume_usd_desc`, 1, 5)),
  ...DEX_IDS.flatMap((d) => pages(`dexes/${d}/pools?sort=h24_volume_usd_desc`, 6, 10)),
];
const DEEP_GAP_MS = 4000;

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

function toCoins(json) {
  const meta = new Map();
  for (const x of json?.included || []) if (x.type === "token") meta.set(x.id, x.attributes || {});
  const out = [];
  for (const pool of json?.data || []) {
    const a = pool.attributes || {};
    const baseId = pool.relationships?.base_token?.data?.id || "";
    const mint = baseId.replace("solana_", "");
    const dex = pool.relationships?.dex?.data?.id || "";
    const price = num(a.base_token_price_usd);
    // a pool quoted in an odd token: its dollar price needs a check only the server's lists make
    if (!mint || mint.length < 32 || !(price > 0) || oddQuote(pool)) continue;
    const m = meta.get(baseId) || {};
    const sym = (a.name || "").split("/")[0]?.trim() || m.symbol || "TOKEN";
    const pc = a.price_change_percentage || {};
    const img = typeof m.image_url === "string" && /^https?:\/\//.test(m.image_url) && !m.image_url.includes("missing") ? m.image_url : "";
    out.push({
      dexId: dex === "pump-fun" ? "pumpfun" : dex,
      onCurve: dex === "pump-fun" || isOtherCurve(dex),
      pairAddress: a.address || mint,
      createdAt: a.pool_created_at || null,
      isPumpMarket: mint.endsWith("pump"),
      baseToken: { address: mint, name: String(m.name || sym).slice(0, 28), symbol: String(m.symbol || sym).slice(0, 12) },
      info: { imageUrl: img },
      priceUsd: price,
      priceChange: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
      volume: { h24: num(a.volume_usd?.h24), h1: num(a.volume_usd?.h1) },
      liquidity: { usd: isOtherCurve(dex) ? null : num(a.reserve_in_usd) },
      marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      fdv: num(a.fdv_usd),
      txns: a.transactions || undefined,
    });
  }
  return out;
}

async function fetchFeed(path) {
  try {
    const r = await gtRequest(`${GT}/${path}`, GT_PRIORITY.BACKGROUND);
    if (r.status === 429 || r.status === 0) return "busy";
    if (!r.json) return [];
    return toCoins(r.json).filter(isGenuine);
  } catch {
    return "busy"; // GeckoTerminal's 429 has no CORS header, so the browser reports a network error
  }
}

// Calls onBatch(coins) after each feed arrives; onProgress({ done, total }) during the deep
// sweep. Returns a stop function.
export function startBrowserDiscovery(onBatch, everyMs = 180000, onProgress) {
  let stopped = false;
  let timer = null;
  let deepIdx = 0;
  let lastFast = 0;
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

  const fastRound = async () => {
    for (const path of FEEDS) {
      if (stopped) return;
      await waitWhileChartOpen();
      if (document.visibilityState === "visible") {
        const coins = await fetchFeed(path);
        if (coins === "busy") break; // over this browser's allowance: try again next round
        if (coins.length && !stopped) onBatch(coins);
      }
      await sleep(GAP_MS);
    }
    lastFast = Date.now();
  };

  const run = async () => {
    await fastRound();
    // Then the deep sweep, refreshing the fast feeds every few minutes along the way
    while (!stopped) {
      if (Date.now() - lastFast > everyMs) await fastRound();
      if (stopped) return;
      if (deepIdx >= DEEP.length) {
        // Whole sweep done: start again in 20 minutes (prices of listed coins stay live meanwhile)
        await sleep(20 * 60000);
        deepIdx = 0;
        continue;
      }
      await waitWhileChartOpen();
      if (document.visibilityState !== "visible") {
        await sleep(5000);
        continue;
      }
      const coins = await fetchFeed(DEEP[deepIdx]);
      if (coins === "busy") {
        await sleep(30000);
        continue;
      }
      deepIdx++;
      if (coins.length && !stopped) onBatch(coins);
      if (typeof onProgress === "function") onProgress({ done: deepIdx, total: DEEP.length });
      await sleep(DEEP_GAP_MS);
    }
  };
  timer = setTimeout(run, 4000); // let the page's own data load first
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
