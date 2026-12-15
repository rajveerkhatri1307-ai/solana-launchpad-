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

// pairs: DexScreener pairs; mint: the coin (must be the pool's base token)
export function pickTradingPool(pairs, mint, chainId = "solana") {
  let best = null;
  for (const p of pairs || []) {
    if (!p?.pairAddress || (chainId && p.chainId !== chainId)) continue;
    if (mint && p.baseToken?.address !== mint) continue;
    if (!usablePool(p)) continue;
    if (!best || betterPool(p, best)) best = p;
  }
  return best;
}
