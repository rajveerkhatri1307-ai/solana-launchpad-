// One rule everywhere (table prices, charts, live ticks): a coin's price is set where it
// trades right now. Most trades in the last hour, then 24h volume, then liquidity. A
// graduated coin's finished bonding curve has no recent trades, so it loses; side pools
// holding under $500 are skipped (bonding curves report no liquidity figure and still count).
export function usablePool(p) {
  return p?.liquidity?.usd == null || Number(p.liquidity.usd) >= 500;
}

export function poolScore(p) {
  const h1 = Number(p?.txns?.h1?.buys || 0) + Number(p?.txns?.h1?.sells || 0);
  return [h1, Number(p?.volume?.h24 || 0), Number(p?.liquidity?.usd || 0)];
}

export function betterPool(a, b) {
  const x = poolScore(a);
  const y = poolScore(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

const h1Trades = (p) => Number(p?.txns?.h1?.buys || 0) + Number(p?.txns?.h1?.sells || 0);

const graduatedIn = (pairs, mint) => (pairs || []).some((p) => p?.dexId === "pumpswap" && (!mint || p.baseToken?.address === mint));

const m5Trades = (p) => Number(p?.txns?.m5?.buys || 0) + Number(p?.txns?.m5?.sells || 0);

// A launchpad's curve pair (they report no liquidity) that has gone quiet while a real pool of the same coin,
// opened after it, is trading right now: the coin has left that curve, whatever the last hour's trades say.
// Its price stays frozen where it filled up, often far from the market (a coin that fell 95% in its new pool
// was still listed at its curve's price for up to an hour).
function leftCurve(p, pairs) {
  if (p?.liquidity?.usd != null || m5Trades(p) > 0) return false;
  const born = Number(p.pairCreatedAt || 0);
  return (pairs || []).some(
    (q) =>
      q !== p &&
      q?.chainId === p.chainId &&
      q.baseToken?.address === p.baseToken?.address &&
      Number(q.liquidity?.usd) >= 500 &&
      m5Trades(q) > 0 &&
      Number(q.pairCreatedAt || 0) >= born
  );
}

function eligible(p, mint, chainId, graduated, done, pairs) {
  if (!p?.pairAddress || (chainId && p.chainId !== chainId)) return false;
  if (mint && p.baseToken?.address !== mint) return false;
  if (p.dexId === "pumpfun" && (done || (graduated && h1Trades(p) === 0))) return false;
  if (leftCurve(p, pairs)) return false;
  return usablePool(p);
}

// pairs: DexScreener pairs; mint: the coin (must be the pool's base token).
// A pump.fun coin with a PumpSwap pool has graduated: DexScreener keeps listing its finished curve
// (dexId "pumpfun") frozen at the pre-graduation price, with old 24h volume that can outrank the
// real pool when neither traded in the last hour. Such a curve pair (no trades in the last hour) is skipped.
// done: the coin's curve is known finished on-chain (its complete flag; servers pass it): right after
// graduation the finished curve still shows the last hour's trades, so it is skipped even then.
export function pickTradingPool(pairs, mint, chainId = "solana", { done = false } = {}) {
  let best = null;
  const graduated = graduatedIn(pairs, mint);
  for (const p of pairs || []) {
    if (!eligible(p, mint, chainId, graduated, done, pairs)) continue;
    if (!best || betterPool(p, best)) best = p;
  }
  return best;
}

// Whether pickTradingPool would consider this pool at all (the coin's own, $500+ or a curve, not a
// finished curve): a pool kept from an earlier pick (a line, a chart) must still pass this.
export function eligiblePool(p, pairs, mint, chainId = "solana", { done = false } = {}) {
  return eligible(p, mint, chainId, graduatedIn(pairs, mint), done, pairs);
}
