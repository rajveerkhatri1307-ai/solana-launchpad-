"use client";

import { isGenuine } from "./coinQuality";
import { waitWhileChartOpen } from "./gtPriority";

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
    if (!mint || mint.length < 32 || !(price > 0)) continue;
    const m = meta.get(baseId) || {};
    const sym = (a.name || "").split("/")[0]?.trim() || m.symbol || "TOKEN";
    const pc = a.price_change_percentage || {};
    const img = typeof m.image_url === "string" && /^https?:\/\//.test(m.image_url) && !m.image_url.includes("missing") ? m.image_url : "";
    out.push({
      dexId: dex === "pump-fun" ? "pumpfun" : dex,
      onCurve: dex === "pump-fun",
      pairAddress: a.address || mint,
      createdAt: a.pool_created_at || null,
      isPumpMarket: mint.endsWith("pump"),
      baseToken: { address: mint, name: String(m.name || sym).slice(0, 28), symbol: String(m.symbol || sym).slice(0, 12) },
      info: { imageUrl: img },
      priceUsd: price,
      priceChange: { m5: num(pc.m5), h1: num(pc.h1), h6: num(pc.h6), h24: num(pc.h24) },
      volume: { h24: num(a.volume_usd?.h24) },
      liquidity: { usd: num(a.reserve_in_usd) },
      marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      fdv: num(a.fdv_usd),
      txns: a.transactions || undefined,
    });
  }
  return out;
}

// Calls onBatch(coins) after each feed arrives. Returns a stop function.
export function startBrowserDiscovery(onBatch, everyMs = 180000) {
  let stopped = false;
  let timer = null;
  const run = async () => {
    for (const path of FEEDS) {
      if (stopped) return;
      await waitWhileChartOpen();
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(`${GT}/${path}`, { headers: { Accept: "application/json;version=20230302" }, signal: AbortSignal.timeout(10000) });
          if (r.status === 429) break; // over this browser's allowance: try again next round
          if (r.ok) {
            const coins = toCoins(await r.json()).filter(isGenuine);
            if (coins.length && !stopped) onBatch(coins);
          }
        } catch {}
      }
      await new Promise((res) => setTimeout(res, GAP_MS));
    }
    if (!stopped) timer = setTimeout(run, everyMs);
  };
  timer = setTimeout(run, 4000); // let the page's own data load first
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
