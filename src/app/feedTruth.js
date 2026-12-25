// Two checks on GeckoTerminal's dollar figures, shared by the server and the browser.
// A pool quoted in an odd token (a tokenised share, another memecoin…) is priced there with whatever rate it holds
// for that token, and it can hold two: LEAR / OPENAI was written at $0.00006 (true: pump.fun's trades, Jupiter and the
// coin's SOL pools) and $0.0003 in turn, from candle to candle. Its price in a list is then a coin toss and its
// candles aren't a chart of the coin.
const USUAL = new Set([
  "So11111111111111111111111111111111111111112", // SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", // USD1
]);
/** A GeckoTerminal pool on Solana quoted in something else than SOL or a dollar coin. */
export function oddQuote(pool) {
  const id = String(pool?.relationships?.quote_token?.data?.id || "").replace(/^solana_/, "");
  return Boolean(id) && !USUAL.has(id);
}

const cells = (r) => (Array.isArray(r) ? [r[1], r[2], r[3], r[4]] : [r.open, r.high, r.low, r.close]).map(Number);
/** How often a series turns round by `k` times or more. Candles as objects or [t, o, h, l, c], either way round. */
export function turns(rows, k = 2.5) {
  const at = (r) => Number(Array.isArray(r) ? r?.[0] : r?.time);
  if (rows?.length > 1 && at(rows[0]) > at(rows[rows.length - 1])) rows = [...rows].reverse();
  let n = 0;
  let last = 0;
  let hi = 0;
  let lo = 0;
  for (const r of rows || []) {
    const [o, h, l, c] = cells(r);
    if (!(o > 0 && h > 0 && l > 0 && c > 0)) continue;
    for (const p of c < o ? [o, h, l, c] : [o, l, h, c]) {
      if (!hi) hi = lo = p;
      else if (last >= 0 && Math.max(hi, p) / p >= k) {
        n++;
        last = -1;
        lo = p;
      } else if (last <= 0 && p / Math.min(lo, p) >= k) {
        n++;
        last = 1;
        hi = p;
      } else {
        hi = Math.max(hi, p);
        lo = Math.min(lo, p);
      }
    }
  }
  return n;
}

// pools found with such a feed; shared by every part of the server (and by the page in a browser)
const BAD = (globalThis.__prBadPools ||= new Map());
const GOOD = (globalThis.__prGoodPools ||= new Map()); // looked at and fine, for half an hour
const KEEP_MS = 6 * 3600000;
const key = (pool) => (String(pool || "").startsWith("0x") ? String(pool).toLowerCase() : String(pool || ""));
export const badPool = (pool) => Date.now() - (BAD.get(key(pool)) || 0) < KEEP_MS;
export const noteBadPool = (pool) => {
  if (!pool) return;
  BAD.set(key(pool), Date.now());
  while (BAD.size > 500) BAD.delete(BAD.keys().next().value);
};
/** GeckoTerminal candles as they are, or none when they keep jumping between two prices (candles up to 15 minutes
 *  long; the pool is then remembered, so its longer candles aren't used either). A wild launch turns a few times,
 *  never ten times in under 70 candles. */
export function sound(rows, pool, sec) {
  if (badPool(pool)) return [];
  if (sec > 900 || (rows?.length || 0) < 12) return rows || [];
  const n = turns(rows);
  if (n < 10 || n < rows.length * 0.15) {
    GOOD.set(key(pool), Date.now());
    while (GOOD.size > 2000) GOOD.delete(GOOD.keys().next().value);
    return rows;
  }
  noteBadPool(pool);
  return [];
}
/** Longer candles that turn this often deserve a look at the pool's 15-minute ones before they are drawn. */
export const doubtful = (rows, pool, sec) => sec > 900 && !badPool(pool) && Date.now() - (GOOD.get(key(pool)) || 0) > 1800000 && turns(rows) >= 3;
