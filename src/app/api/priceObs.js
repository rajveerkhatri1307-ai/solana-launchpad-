// Real prices the server's own coin-list routes have just fetched (GeckoTerminal /
// DexScreener). The sparkline recorder drains this buffer, so every coin shown in the
// table gets its price recorded, including pump.fun coins DexScreener doesn't list.
// Kept on globalThis because each API route is bundled separately.
const BUF = (globalThis.__priceObs ||= new Map()); // addr -> [tSec, priceUsd, pool]

export function observePrices(coins) {
  const t = Math.floor(Date.now() / 1000);
  for (const c of coins || []) {
    const addr = c?.baseToken?.address;
    const p = Number(c?.priceUsd);
    // the pool travels with the price: a line only uses prices from its own pool
    if (addr && addr.length >= 32 && p > 0 && Number.isFinite(p)) BUF.set(addr, [t, p, String(c?.pairAddress || "")]);
  }
}

export function drainPrices() {
  const out = [...BUF];
  BUF.clear();
  return out;
}
