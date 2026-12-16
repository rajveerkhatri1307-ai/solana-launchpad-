// Exact launch math for the Simulators tab, from the same curve the treasury's config uses
// (buildCurveParams in curveSettings.js). The curve is one concentrated-liquidity range:
// quote = L * (sqrtB - sqrtA) / 2^128, base = L * (sqrtB - sqrtA) / (sqrtA * sqrtB).
// After graduation the coin trades in a full-range Meteora DAMM v2 pool (constant product).
import {
  buildCurveParams,
  CURVE_SUPPLY,
  TRADE_FEE_PCT,
  CREATOR_FEE_SPLIT_PCT,
  GRADUATION_FEE_PCT,
  TREASURY_SHARE_PCT,
  CREATOR_SHARE_PCT,
  LAUNCH_FEE_SOL,
} from "./curveSettings";

const Q64 = 2 ** 64;
const Q128 = 2 ** 128;
// Solana accounts a launch opens (mint, metadata, curve pool, vaults), measured on mainnet.
export const LAUNCH_RENT_SOL = 0.0154;
// Meteora keeps 20% of every trading fee; the rest is split creator/treasury.
export const FEE_SHARE_EACH = (TRADE_FEE_PCT / 100) * 0.8 * (CREATOR_FEE_SPLIT_PCT / 100);

export function makeCurve(solUsd) {
  if (!(solUsd > 0)) return null;
  const p = buildCurveParams(solUsd);
  const sA = Number(p.sqrtStartPrice.toString());
  const sB = Number(p.curve[0].sqrtPrice.toString());
  const L = Number(p.curve[0].liquidity.toString());
  const raise = (L * (sB - sA)) / Q128 / 1e9; // SOL to graduate
  const forSale = (L * (sB - sA)) / (sA * sB) / 1e6; // tokens sold on the curve
  const mcapAt = (s) => (s / Q64) ** 2 * 1e-3 * CURVE_SUPPLY * solUsd; // lamports per base unit -> USD market cap
  const poolSol = raise * (1 - GRADUATION_FEE_PCT / 100);
  return {
    solUsd,
    raise,
    forSale,
    startMcap: mcapAt(sA),
    gradMcap: mcapAt(sB),
    poolSol,
    // State after `netSol` (after fees) has gone into the curve.
    at(netSol) {
      const q = Math.min(Math.max(netSol, 0), raise);
      const s = sA + (q * 1e9 * Q128) / L;
      const sold = (L * (s - sA)) / (sA * s) / 1e6;
      return { sol: q, sold, mcap: mcapAt(s), progress: q / raise };
    },
    // Buy `solIn` (fee included) when `netBefore` SOL is already in the curve.
    buy(netBefore, solIn) {
      const before = this.at(netBefore);
      const room = raise - before.sol;
      const net = Math.min(solIn * (1 - TRADE_FEE_PCT / 100), room);
      const after = this.at(before.sol + net);
      return { tokens: after.sold - before.sold, before, after, filled: net < solIn * (1 - TRADE_FEE_PCT / 100) - 1e-12 };
    },
    // Graduated pool: SOL the pool must hold to reach a market cap, and what selling tokens returns.
    poolSolFor(mcapUsd) {
      return poolSol * Math.sqrt(Math.max(mcapUsd, 0) / this.gradMcap);
    },
    sellInPool(mcapUsd, tokens) {
      const x = this.poolSolFor(mcapUsd);
      const price = mcapUsd / solUsd / CURVE_SUPPLY; // SOL per token
      const y = x / price; // tokens in the pool
      return ((x * tokens) / (y + tokens)) * (1 - TRADE_FEE_PCT / 100);
    },
  };
}

export const SHARES = { treasury: TREASURY_SHARE_PCT, creator: CREATOR_SHARE_PCT, launchFee: LAUNCH_FEE_SOL };
