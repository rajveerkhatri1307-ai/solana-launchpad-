// Real prices the server's own coin-list routes have just fetched (GeckoTerminal /
// DexScreener). The sparkline recorder drains this buffer, so every coin shown in the
// table gets its price recorded, including pump.fun coins DexScreener doesn't list.
// Kept on globalThis because each API route is bundled separately.
import { noteLogos } from "./logoBot";
import { noteFeedCoin } from "./feedCoins";

const BUF = (globalThis.__priceObs ||= new Map()); // addr -> [tSec, priceUsd, pool]
// The same prices, kept (not drained) for the chart robot's checks: addr -> { price, at, pool }
const LATEST = (globalThis.__priceLatest ||= new Map());

export function observePrices(coins) {
  noteLogos(coins); // the logo robot gets these rows' logos ready
  const t = Math.floor(Date.now() / 1000);
  for (const c of coins || []) {
    const addr = c?.baseToken?.address;
    const p = Number(c?.priceUsd);
    // the pool travels with the price: a line only uses prices from its own pool
    if (addr && addr.length >= 32 && p > 0 && Number.isFinite(p)) {
      noteFeedCoin(addr, c.dexId);
      BUF.set(addr, [t, p, String(c?.pairAddress || "")]);
      LATEST.delete(addr);
      LATEST.set(addr, { price: p, at: t * 1000, pool: String(c?.pairAddress || "") });
    }
  }
  while (LATEST.size > 6000) LATEST.delete(LATEST.keys().next().value);
}

// The newest price a coin list served for this coin in the last 5 minutes (or null)
export function latestObserved(addr) {
  const o = LATEST.get(addr);
  return o && Date.now() - o.at < 5 * 60000 ? o : null;
}

export function drainPrices() {
  const out = [...BUF];
  BUF.clear();
  return out;
}
