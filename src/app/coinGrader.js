export function gradeCoin(coin) {
  const liq = Number(coin?.liquidity?.usd || 0);
  const vol = Number(coin?.volume?.h24 || 0);
  const mcap = Number(coin?.marketCap || coin?.fdv || 0);
  const liqRatio = mcap > 0 ? liq / mcap : 0;

  let score = 0;
  if (liq >= 100000) score += 40;
  else if (liq >= 25000) score += 28;
  else if (liq >= 8000) score += 16;

  if (vol >= 250000) score += 35;
  else if (vol >= 50000) score += 24;
  else if (vol >= 10000) score += 12;

  if (liqRatio >= 0.15) score += 25;
  else if (liqRatio >= 0.06) score += 15;
  else if (liq > 0) score += 6;

  if (score >= 82) {
    return { grade: "A+", label: "Deep Liquidity", cls: "bg-emerald-500/20 text-emerald-400 border-emerald-500/40" };
  }
  if (score >= 60) {
    return { grade: "A", label: "Strong Depth", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };
  }
  if (score >= 35) {
    return { grade: "B", label: "Active Pool", cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30" };
  }
  return { grade: "C", label: "Thin Liquidity", cls: "bg-red-500/15 text-red-400 border-red-500/30" };
}
