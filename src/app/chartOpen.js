// The view a coin's chart opens on (the owner's rule): the last 24 hours in 15-minute candles, and for a coin
// under 15 hours old the last hour in 1-minute candles. Shared by the coin page, everything that fetches charts
// ahead of the click (row hover, the page's first script, the chart pack) and the chart robot, so the
// candles kept ready are the ones the page opens on. Pure: runs in the browser and on the server.
export const YOUNG_MS = 15 * 3600000;

/** A coin's birth time in ms from a number (seconds or ms) or a date string; 0 when unknown. */
export function bornMs(v) {
  const n = typeof v === "number" ? v : Number(v) || Date.parse(v || "") || 0;
  return n > 0 && n < 1e12 ? n * 1000 : n > 0 ? n : 0;
}

const young = (born) => {
  const b = bornMs(born);
  return b > 0 && Date.now() - b < YOUNG_MS;
};
/** The candle size the chart opens on. */
export const openTf = (born) => (young(born) ? "1m" : "15m");
/** The period button picked when the chart opens ("1hr" or "1d", keys of CEX_RANGES). */
export const openRange = (born) => (young(born) ? "1hr" : "1d");
/** A table row's birth time (the same fields the coin page reads). */
export const rowBorn = (c) => bornMs(c?.createdAt) || bornMs(c?.pairCreatedAt) || 0;
