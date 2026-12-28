// Average-cost ledger from the visitor's own market trades on this site that saved the SOL/USD price at the time
// (buys add coins and cost; sells take coins out at the average cost and book the difference as realized P&L), and
// from limit orders once Jupiter filled them (tradeWatch.js). Trades without a SOL price are left out, so a coin
// bought only that way has no P&L. Pure: used by My portfolio, the trade box (take-profit presets) and the success
// screen's profit card.
export function ledger(trades) {
  const by = {};
  const list = (trades || [])
    .filter((t) => (t.kind === "market" || t.filled) && t.solUsd > 0 && t.got > 0 && t.spent > 0)
    .sort((a, b) => (a.t || 0) - (b.t || 0));
  for (const t of list) {
    const b = (by[t.mint] ||= { qty: 0, cost: 0, costSol: 0, realized: 0, buys: 0, sells: 0 });
    if (t.side === "buy") {
      b.qty += Number(t.got);
      b.cost += Number(t.spent) * Number(t.solUsd);
      b.costSol += Number(t.spent);
      b.buys++;
    } else if (b.qty > 0) {
      const q = Math.min(Number(t.spent), b.qty);
      const avg = b.cost / b.qty;
      const avgSol = b.costSol / b.qty;
      b.realized += (Number(t.got) * Number(t.solUsd) * q) / Number(t.spent) - avg * q;
      b.cost -= avg * q;
      b.costSol -= avgSol * q;
      b.qty -= q;
      b.sells++;
    }
  }
  return by;
}

/** What one sale made, against the average cost of the coins held before it: { pct, profitUsd, buyUsd, sellUsd } or null. */
export function saleResult(tradesBefore, mint, coinsSold, solGot, solUsd) {
  const b = ledger(tradesBefore)[mint];
  if (!b || !(b.qty > 0) || !(coinsSold > 0) || !(solGot > 0) || !(solUsd > 0)) return null;
  const q = Math.min(coinsSold, b.qty);
  const buyUsd = b.cost / b.qty;
  const sellUsd = (solGot * solUsd) / coinsSold;
  const costUsd = buyUsd * q;
  const profitUsd = sellUsd * q - costUsd;
  return costUsd > 0 ? { pct: (profitUsd / costUsd) * 100, profitUsd, buyUsd, sellUsd } : null;
}
