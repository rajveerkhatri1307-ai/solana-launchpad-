export function gradeCoin(coin) {
  if (!coin) return { grade: "C", label: "Speculative", cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40" };
  const liq = Number(coin.liquidity?.usd || 0);
  const vol = Number(coin.volume?.h24 || 0);
  const mc = Number(coin.marketCap || coin.fdv || 0);

  if (liq >= 250000 && vol >= 500000 && mc >= 1000000) {
    return { grade: "A+", label: "Institutional", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-400/50" };
  }
  if (liq >= 50000 && vol >= 100000) {
    return { grade: "A", label: "Strong Depth", cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/40" };
  }
  if (liq >= 10000 && vol >= 15000) {
    return { grade: "B", label: "Active Pool", cls: "bg-teal-500/15 text-teal-300 border-teal-500/40" };
  }
  return { grade: "C", label: "Early / Volatile", cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40" };
}
