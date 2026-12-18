import { isGenuine } from "./coinQuality";

// Shared helpers for Pro Hub panels: real figures only, a missing one stays null
export const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const fmtPct = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}%`);
export const fmtUsd = (n) =>
  n == null ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`;

// Stablecoins, wrapped majors and staked SOL are not memecoin moves: hub panels leave them out
const NOT_MEME = /^(W?SOL|WSOL|SOL|W?ETH|W?BTC|CBBTC|TBTC|ZBTC|ZEC|XRP|W?BNB|JITOSOL|MSOL|BSOL|JUPSOL|INF|HSOL|BNSOL|DSOL|VSOL|LST|EURC|DAI|USDE|SUSDE|FDUSD|PYUSD|USDS|USDG|USDY|USD1|USDC|USDT|USDH|UXD|PAXG|XAUT)$/i;
export const isMemeLike = (c) => {
  const sym = String(c?.baseToken?.symbol || "").replace(/^\$/, "");
  return !NOT_MEME.test(sym) && !/USD/i.test(sym);
};

// Genuine Solana DEX coins (one row per coin), skipping wiped-out pools and broken figures
export function solanaDexCoins(coins = []) {
  const seen = new Set();
  return coins.filter((c) => {
    const a = c.baseToken?.address;
    if (!a || seen.has(a) || !c.dexId || !isMemeLike(c) || (c.chainId && c.chainId !== "solana") || !(Number(c.priceUsd) > 0) || !isGenuine(c)) return false;
    const pc = c.priceChange || {};
    if (["m5", "h1", "h6", "h24"].some((k) => {
      const v = num(pc[k]);
      return v != null && (v <= -95 || v > 10000);
    })) return false;
    seen.add(a);
    return true;
  });
}

// Cell colour: stronger with the size of the move (log scale, capped)
export function moveColor(v) {
  if (v == null) return "rgba(148,163,184,0.15)";
  const k = Math.min(1, Math.log10(1 + Math.abs(v)) / 3);
  const a = 0.18 + k * 0.62;
  return v >= 0 ? `rgba(16,185,129,${a})` : `rgba(239,68,68,${a})`;
}
