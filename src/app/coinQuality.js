// Shared rules for what the coin table may show. Used by the server routes and the browser.
// Only real figures: anything a source doesn't provide stays null (shown as "—").

// Real figures from a pump.fun bonding curve's reserves (whole SOL / tokens; supply is 1B).
// Liquidity counts both sides at the curve price, like DEX pools are reported.
// No % change here: pump.fun and DexScreener measure it from the first trade, which the
// reserves alone can't tell, so callers use those sources' own figures.
export function curveFigures({ vSol, vTok, realSol, solUsd }) {
  if (!(vSol > 0 && vTok > 0 && solUsd > 0)) return null;
  const priceSol = vSol / vTok;
  return {
    priceUsd: priceSol * solUsd,
    mcap: Math.round(priceSol * 1e9 * solUsd),
    liq: realSol > 0 ? Math.round(realSol * solUsd * 2) : null,
  };
}

const toMs = (t) => {
  if (!t) return null;
  const n = typeof t === "number" ? t : Date.parse(t);
  if (!Number.isFinite(n)) return null;
  return n < 1e12 ? n * 1000 : n;
};

// Why a Solana coin should NOT be listed, or null when it looks genuine.
// The price of a pool is always "real", but a market cap that no liquidity or trading
// backs (e.g. $568M cap on $1.5M liquidity, 22 hours old) is a mirage: most of the supply
// can never be sold at that price. Those coins produce the absurd +2,000,000% "gains".
// A market cap on paper: the creator put half the supply or more into the pool against almost no money (a "DOGE" with
// 99% of its coins beside $795, shown everywhere as $74M of liquidity). p = a DexScreener pair
export function paperCap(p) {
  const usd = Number(p?.liquidity?.usd) || 0;
  const coins = (Number(p?.liquidity?.base) || 0) * (Number(p?.priceUsd) || 0);
  const cap = Number(p?.marketCap || p?.fdv) || 0;
  if (!(usd > 0) || !(coins > 0) || !(cap > 0) || !(Number(p.liquidity.quote) >= 0)) return false;
  return coins / cap >= 0.5 && coins >= 10 * Math.max(0, usd - coins);
}

export function fakeReason(c) {
  const addr = c?.baseToken?.address || "";
  if (addr.length < 32) return null; // global CEX coins (Binance / CoinGecko)
  const price = Number(c?.priceUsd || 0);
  if (!(price > 0) || !Number.isFinite(price)) return "no price";
  // pump.fun bonding curve: price set by the curve, supply fixed. DexScreener reports these
  // with $0 liquidity, so recognise them by their market too, not only an explicit flag.
  if (c?.onCurve || /^pump-?fun$/i.test(String(c?.dexId || ""))) {
    // A curve starts near 28 SOL of market cap; far less means the price was read wrongly
    const cap = Number(c?.marketCap || c?.fdv || 0);
    return cap > 0 && cap < 500 ? "price not read correctly" : null;
  }

  const liq = Number(c?.liquidity?.usd || 0);
  const mcap = Number(c?.marketCap || c?.fdv || 0);
  const vol = c?.volume?.h24 == null ? null : Number(c.volume.h24);
  const created = toMs(c?.createdAt);
  const ageDays = created ? (Date.now() - created) / 86400000 : null;
  const young = ageDays == null || ageDays < 7;

  if (c?.paper) return "market cap on paper: its pool holds most of the coins against very little money";
  if (liq < 1000) return "liquidity under $1K";
  // Liquidity parked in a pool nobody trades: the price is never tested by the market
  if (liq >= 10000 && vol != null && vol < liq * 0.0005) return "almost no trading for its liquidity";
  if (mcap > 0) {
    const ratio = liq / mcap;
    if (young && ratio < 0.015) return "market cap not backed by liquidity";
    if (!young && ratio < 0.001) return "market cap not backed by liquidity";
    if (young && mcap > 1e6 && vol != null && vol / mcap < 0.02) return "almost no trading for its market cap";
  }
  // A real 10x+ in a day is driven by buying, so the day's volume exceeds the cash side of
  // the pool (half its liquidity). A huge "gain" with little trading came from liquidity being
  // added or a pool being re-priced, not from the market.
  const h24 = c?.priceChange?.h24 == null ? null : Number(c.priceChange.h24);
  if (h24 != null && h24 >= 1000 && vol != null && vol < liq * 0.5) return "gain not backed by trading";
  // A big "gain" nobody has traded at for 6 hours is a stale last print, often one trade into a
  // drained pool (e.g. +12,210% with 0.000000001 SOL left in the pool and no trades since)
  const h6 = c?.txns?.h6;
  if (h24 != null && h24 >= 1000 && h6 && Number(h6.buys || 0) + Number(h6.sells || 0) === 0) return "no trades in 6 hours";
  return null;
}

const DOLLAR = /USD|^EURC$|^EURT$|^U$|^DAI$|^GHO$|^FRAX$/i;
/** A coin tied to a dollar or euro: its chart is a flat line, so lists of coins to analyse leave it out. */
export function isDollarCoin(c) {
  const p = Number(c?.priceUsd);
  const d = c?.priceChange?.h24;
  return DOLLAR.test(c?.baseToken?.symbol || "") || (p > 0.985 && p < 1.015 && d != null && Math.abs(d) < 0.5);
}

export const isGenuine = (c) => fakeReason(c) == null;
