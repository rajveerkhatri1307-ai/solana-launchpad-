// Real SOL/USD from live sources. Returns 0 when none answers, so callers never
// price trades with a guessed rate.
let CACHE = { price: 0, ts: 0 };

export async function getSolUsd() {
  if (CACHE.price > 0 && Date.now() - CACHE.ts < 15000) return CACHE.price;

  const sources = [
    async () => {
      const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", { cache: "no-store" });
      return r.ok ? Number((await r.json())?.price) : 0;
    },
    async () => {
      const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", { cache: "no-store" });
      return r.ok ? Number((await r.json())?.solana?.usd) : 0;
    },
    async () => {
      const r = await fetch("https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112", { cache: "no-store" });
      if (!r.ok) return 0;
      const pairs = ((await r.json())?.pairs || []).filter(
        (p) => p.chainId === "solana" && p.baseToken?.symbol === "SOL" && /^(USDC|USDT)$/.test(p.quoteToken?.symbol || "")
      );
      pairs.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
      return Number(pairs[0]?.priceUsd || 0);
    },
  ];

  for (const src of sources) {
    try {
      const p = await src();
      if (p > 0 && Number.isFinite(p)) {
        CACHE = { price: p, ts: Date.now() };
        return p;
      }
    } catch {}
  }
  return CACHE.price || 0;
}
