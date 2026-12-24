"use client";

import { gtRequest, GT_PRIORITY } from "./gtBrowser";
import { waitWhileChartOpen } from "./gtPriority";
import { chainFromGt, SWEEP_NETS } from "./chains";

// Visitors' browsers help the all-chains robot (api/chainCoins.js) find coins. GeckoTerminal gives the
// site's shared server address few calls a minute, but every visitor has their own allowance: each
// desktop browser reads one of GeckoTerminal's lists of other chains every 25 s (global trending and
// newest pools, and each network's trending, newest and most-traded pools; lowest priority, never while
// a chart is open or the tab is hidden) and reports the coins' addresses once a minute. The server
// takes only the addresses and reads and checks each coin itself (its real pools, the honeypot and sell
// check) before anyone sees it. Phones don't scout (their data and battery).
const GT = "https://api.geckoterminal.com/api/v2";
const EVERY_MS = 25000;
const BUSY_MS = 60000;
const REPORT_MS = 60000;
const MIN_LIQ = 1000;
const MIN_VOL = 5000;

// stablecoins and wrapped majors are exchange coins, not DEX listings (the server skips them too)
const SKIP_SYM = /USD|^(DAI|EURC|EURT|GHO|FRAX|WETH|WBNB|WBTC|CBBTC|BTCB|WSOL|SOL|ETH|BNB|WAVAX|WMATIC|WPOL|WS|WHYPE|WBERA|WTRX|WTON|STETH|WSTETH|WEETH|RETH|CBETH|TBTC|LBTC)$/i;

const GLOBAL = [
  ...[1, 2, 3].flatMap((p) => ["5m", "1h", "6h", "24h"].map((d) => `networks/trending_pools?include=base_token&page=${p}&duration=${d}`)),
  ...[1, 2, 3, 4, 5].map((p) => `networks/new_pools?include=base_token&page=${p}`),
];
const perNet = (n) => [
  `networks/${n}/trending_pools?include=base_token&page=1&duration=1h`,
  `networks/${n}/new_pools?include=base_token&page=1`,
  `networks/${n}/trending_pools?include=base_token&page=1&duration=24h`,
  `networks/${n}/pools?include=base_token&page=1&sort=h24_tx_count_desc`,
  `networks/${n}/trending_pools?include=base_token&page=2&duration=6h`,
  `networks/${n}/pools?include=base_token&page=1&sort=h24_volume_usd_desc`,
];

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// { chain, addr, sym } for each pool's coin worth the robot's look
function coinsOf(json) {
  const syms = new Map();
  for (const x of json?.included || []) if (x?.type === "token") syms.set(x.id, String(x.attributes?.symbol || ""));
  const out = [];
  for (const pool of json?.data || []) {
    const net = pool?.relationships?.network?.data?.id || "";
    const id = String(pool?.relationships?.base_token?.data?.id || "");
    if (!net || net === "solana" || !id.startsWith(`${net}_`)) continue;
    const a = pool.attributes || {};
    if (!(num(a.base_token_price_usd) > 0)) continue;
    // dust pools (no money in them and no trading) aren't worth a look
    if (!(num(a.reserve_in_usd) >= MIN_LIQ) && !(num(a.volume_usd?.h24) >= MIN_VOL)) continue;
    const sym = (syms.get(id) || String(a.name || "").split("/")[0] || "").trim().slice(0, 20);
    if (sym && SKIP_SYM.test(sym)) continue;
    const raw = id.slice(net.length + 1);
    const addr = /^0x[0-9a-fA-F]{40}$/.test(raw) ? raw.toLowerCase() : raw;
    out.push({ chain: chainFromGt(net), addr, sym });
  }
  return out;
}

export function startChainScout() {
  if (typeof window === "undefined") return () => {};
  if (window.matchMedia && window.matchMedia("(max-width: 767px)").matches) return () => {};
  let stopped = false;
  let timer = null;
  const nets = SWEEP_NETS.filter((n) => n !== "solana");
  const lists = nets.flatMap(perNet);
  // every visitor starts at a different place, so together they cover every list sooner
  let li = Math.floor(Math.random() * lists.length);
  let gi = Math.floor(Math.random() * GLOBAL.length);
  let turn = 0;
  const reported = new Set();
  const pending = new Map();
  let lastReport = Date.now();

  const report = async () => {
    lastReport = Date.now();
    const batch = [...pending.values()].slice(0, 150);
    if (!batch.length) return;
    try {
      const r = await fetch("/api/all-chains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coins: batch }),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) return;
      for (const c of batch) {
        const k = `${c.chain}:${c.addr}`;
        pending.delete(k);
        reported.add(k);
      }
      if (reported.size > 20000) reported.clear(); // a coin seen again later is simply reported again
    } catch {}
  };

  const step = async () => {
    if (stopped) return;
    let wait = EVERY_MS;
    try {
      await waitWhileChartOpen();
      if (!stopped && document.visibilityState === "visible") {
        // a third of the turns read the global lists (they change fastest), the rest one network's list
        const url = turn++ % 3 === 0 ? GLOBAL[gi++ % GLOBAL.length] : lists[li++ % lists.length];
        const r = await gtRequest(`${GT}/${url}`, GT_PRIORITY.BACKGROUND);
        if (r.status === 429 || r.status === 0) wait = BUSY_MS;
        else if (r.json) {
          for (const c of coinsOf(r.json)) {
            const k = `${c.chain}:${c.addr}`;
            if (!reported.has(k) && pending.size < 600) pending.set(k, c);
          }
        }
      }
      if (pending.size && (pending.size >= 150 || Date.now() - lastReport > REPORT_MS)) await report();
    } catch {
      wait = BUSY_MS; // GeckoTerminal's 429 has no CORS header, so the browser reports a network error
    }
    if (!stopped) timer = setTimeout(step, wait);
  };
  timer = setTimeout(step, 30000); // after the page's own data has loaded
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
