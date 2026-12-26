import { cv, cs, curCode } from "./currency";

// Exact price for charts and trade lists: tiny memecoin prices keep 4 significant digits ($0.0002141, $0.00002329), like
// DexScreener. `n` is already in the currency it is written in.
export function exact(n, sym, code) {
  if (!n || !Number.isFinite(n)) return `${sym}0.00`;
  const neg = n < 0 ? "-" : "";
  const a = Math.abs(n);
  const grp = code === "INR" ? "en-IN" : "en-US";
  if (a >= 1000) return neg + sym + a.toLocaleString(grp, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 1) return neg + sym + a.toFixed(4);
  const digits = Math.min(20, Math.ceil(-Math.log10(a)) + 3);
  return neg + sym + a.toFixed(digits);
}

/** A dollar price written in the visitor's currency (currency.js), at today's real rate. */
export function formatExactPrice(val) {
  return exact(cv(Number(val || 0)), cs(), curCode());
}

/** A dollar price kept in dollars: trading screens quoted in USDC (Futures, Options) and the figures sent to the AI. */
export function formatUsdPrice(val) {
  return exact(Number(val || 0), "$", "USD");
}
