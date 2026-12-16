// Shared by the server route and the browser fetcher: real 24h closes, thinned for display.
export const DAY_SEC = 86400;
export const MAX_POINTS = 200;

export function last24h(rows) {
  const cutoff = Math.floor(Date.now() / 1000) - DAY_SEC;
  const byT = new Map();
  for (const r of rows) if (r.t >= cutoff && r.c > 0 && Number.isFinite(r.c)) byT.set(r.t, r.c);
  return Array.from(byT, ([t, c]) => ({ t, c })).sort((a, b) => a.t - b.t);
}

// 1m closes for the recent part of the day, 5m closes for the part 1m does not reach
export function combine(fine, coarse) {
  const f = last24h(fine);
  const start = f.length ? f[0].t : Infinity;
  return last24h([...coarse.filter((r) => r.t < start), ...f]);
}

// Keep every bucket's real low and high in the order they happened, so spikes survive.
// Buckets are equal slices of TIME (not of point count): dense recent trades must not leave
// the older hours so thinned out that ordinary stretches look like no-trade gaps.
export function downsample(rows) {
  if (rows.length <= MAX_POINTS) return rows;
  const buckets = MAX_POINTS / 2;
  const t0 = rows[0].t;
  const span = Math.max(1, rows[rows.length - 1].t - t0);
  const lo = new Array(buckets);
  const hi = new Array(buckets);
  for (const r of rows) {
    const b = Math.min(buckets - 1, Math.floor(((r.t - t0) / span) * buckets));
    if (!lo[b] || r.c < lo[b].c) lo[b] = r;
    if (!hi[b] || r.c > hi[b].c) hi[b] = r;
  }
  const out = [];
  for (let b = 0; b < buckets; b++) {
    if (!lo[b]) continue; // no trades in this slice: stays a real gap
    if (lo[b] === hi[b]) out.push(lo[b]);
    else out.push(...(lo[b].t < hi[b].t ? [lo[b], hi[b]] : [hi[b], lo[b]]));
  }
  if (out[0] !== rows[0]) out.unshift(rows[0]);
  const last = rows[rows.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

// [[unixSec, close], ...] oldest -> newest
export function finish(rows) {
  return downsample(rows).map((r) => [r.t, Number(r.c.toPrecision(6))]);
}


// Real executed trades -> price points. GeckoTerminal /pools/{pool}/trades gives the
// last 300 swaps; for young coins that is their whole life.
// The coin's USD price in one GeckoTerminal trade. The coin can be either side of the pool,
// so its price is read by address; without one, "buy" means the pool's base token was bought.
// EVM addresses differ only in letter case between sources (GeckoTerminal lowercases them)
export const sameAddr = (x, mint) => Boolean(x && mint) && (x === mint || (String(mint).startsWith("0x") && String(x).toLowerCase() === String(mint).toLowerCase()));

export function gtTradePrice(a, mint) {
  if (sameAddr(a.to_token_address, mint)) return Number(a.price_to_in_usd) || 0;
  if (sameAddr(a.from_token_address, mint)) return Number(a.price_from_in_usd) || 0;
  if (mint && (a.to_token_address || a.from_token_address)) return 0; // a different token
  return Number(a.kind === "buy" ? a.price_to_in_usd : a.price_from_in_usd) || 0;
}

export function gtTradeRows(json, mint) {
  const list = Array.isArray(json?.data) ? json.data : [];
  return list
    .map((r) => {
      const a = r?.attributes || {};
      if (a.is_anomalous) return { t: 0, c: 0 };
      return {
        t: a.block_timestamp ? Math.floor(Date.parse(a.block_timestamp) / 1000) : 0,
        c: gtTradePrice(a, mint),
      };
    })
    .filter((r) => r.t > 0 && r.c > 0);
}

// Recorded prices have holes when nothing was recording (server restarts, nobody viewing the
// coin). Fill each hole with real candles/trades from the same pool: a fill point is used
// only where no recorded price lies within `tol` seconds of it. Nothing is interpolated.
export function fillHoles(primary, fill, tol = 360) {
  if (!fill?.length) return primary || [];
  if (!primary?.length) return fill;
  const ts = primary.map((p) => p.t);
  const near = (t) => {
    let lo = 0;
    let hi = ts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ts[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return Math.min(Math.abs(ts[lo] - t), lo > 0 ? Math.abs(ts[lo - 1] - t) : Infinity) <= tol;
  };
  return last24h([...primary, ...fill.filter((r) => !near(r.t))]);
}

// Longest stretch (seconds) between consecutive points of a [[t, c]] line
export function longestHole(pts) {
  let max = 0;
  for (let i = 1; i < (pts?.length || 0); i++) max = Math.max(max, pts[i][0] - pts[i - 1][0]);
  return max;
}
