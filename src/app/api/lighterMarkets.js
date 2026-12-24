// Lighter's futures markets as the server sees them (for the coin pages' "trade with leverage" card and the funding
// panels): read at most every 2 minutes, one call for everybody. Visitors trading futures use Lighter's own stream.
import { ltMarkets } from "../lighter";

const S = (globalThis.__prLtMarkets ||= { at: 0, list: [], job: null, tried: 0 });

export async function lighterMarkets() {
  if (Date.now() - S.at > 120000 && Date.now() - S.tried > 15000) {
    S.tried = Date.now();
    S.job ||= ltMarkets()
      .then((list) => {
        if (list.length) Object.assign(S, { list, at: Date.now() });
      })
      .catch(() => {})
      .finally(() => (S.job = null));
  }
  if (!S.list.length && S.job) await Promise.race([S.job, new Promise((r) => setTimeout(r, 2500))]);
  return S.list;
}

/** The coin's futures market there: same ticker AND the same price (tickers are shared), or null. */
export async function lighterMarket(sym, price) {
  if (!(price > 0)) return null;
  const list = await lighterMarkets();
  for (const [s, mult] of [[sym, 1], [`1000${sym}`, 1000]]) {
    const m = list.find((x) => x.sym === s && x.group === "crypto");
    const p = m && (m.mark || m.last) / mult;
    if (p > 0 && Math.abs(p / price - 1) < 0.03) return { sym: m.sym, maxLev: m.maxLev, mark: m.mark || m.last, vol: m.vol, oi: m.oi, taker: m.takerFee };
  }
  return null;
}
