// Short-term Buy / Sell / Wait: "if you are buying (or selling) in the next day, do it now or wait for a level?"
// Pure (no React, no network): the training script runs this same file on years of real hourly candles.
//
//   levels  buy level = a real swing low (a price the coin turned at in the last 14 days) near the coin's typical
//           daily dip, else that typical dip; sell level = the same above. Both come from the short-term engine's
//           24-hour cases (shortTerm.js), so they move with how nervous the coin is right now.
//   action  which side of its 20-day average the price is on decides it, from the trained table (levelModel.json):
//           what really happened, over three years of 30 big coins, when someone waited for these levels versus
//           trading at once (a wait that never filled buys or sells a day later at whatever price). Where the past
//           shows no reliable edge the answer is "either", never a guess.
// Edges are small (a fraction of a percent of the price) and are past averages, never a promise.

export const PLAN_HOURS = 24; // the plan covers the next 24 hours
export const TREND_HOURS = 480; // 20 days of hourly closes
const SWING_LOOK = 336; // 14 days
const SWING_K = 6; // a swing low/high needs 6 lower/higher candles on each side (confirmed, never the last 6 hours)

/** Which side of its 20-day average the price is on, and how far: the four cases of the trained table. */
export function trendCase(h1, price) {
  if (!Array.isArray(h1) || h1.length < TREND_HOURS || !(price > 0)) return null;
  let s = 0;
  for (let i = h1.length - TREND_HOURS; i < h1.length; i++) s += h1[i].close;
  const t = price / (s / TREND_HOURS) - 1;
  if (!Number.isFinite(t)) return null;
  return { trend: t, key: t < -0.05 ? "down>5" : t < 0 ? "down<5" : t < 0.05 ? "up<5" : "up>5" };
}

/** Confirmed swing lows and highs of the last 14 days (hourly candles, oldest first). */
export function swingPoints(h1) {
  const lo = [];
  const hi = [];
  const n = h1?.length || 0;
  for (let i = Math.max(SWING_K, n - SWING_LOOK); i < n - SWING_K; i++) {
    let isL = true;
    let isH = true;
    for (let j = 1; j <= SWING_K && (isL || isH); j++) {
      if (h1[i - j].low < h1[i].low || h1[i + j].low < h1[i].low) isL = false;
      if (h1[i - j].high > h1[i].high || h1[i + j].high > h1[i].high) isH = false;
    }
    if (isL) lo.push({ p: h1[i].low, t: h1[i].time });
    if (isH) hi.push({ p: h1[i].high, t: h1[i].time });
  }
  return { lo, hi };
}

const nearest = (list, from, to, want) => {
  const c = list.filter((x) => x.p >= from && x.p <= to);
  if (!c.length) return null;
  c.sort((a, b) => Math.abs(a.p - want) - Math.abs(b.p - want));
  return c[0];
};

/**
 * The two levels for the next 24 hours: { buyAt, sellAt, buySwing, sellSwing } (swing = { p, t } when the level is a
 * real turning point, else null = the typical daily dip/rise). `h` is the 24-hour entry of shortTerm(), `h1` the
 * finished hourly candles it used.
 */
export function planLevels(h1, h, price) {
  if (!h || !(price > 0) || !(h.typLo > 0) || !(h.typHi > 0)) return null;
  const sw = swingPoints(h1);
  const bs = nearest(sw.lo, h.reachLo, price * 0.999, h.typLo);
  const ss = nearest(sw.hi, price * 1.001, h.reachHi, h.typHi);
  return { buyAt: bs ? bs.p : h.typLo, sellAt: ss ? ss.p : h.typHi, buySwing: bs, sellSwing: ss };
}

/**
 * What a side's record says: { act: "wait" (waiting got a better price) | "now" (trading at once did) | "either",
 * sure }. Every year must agree on the side; sure = at least 2 standard errors (clustered by 2-day blocks), otherwise
 * at least 1 standard error is a lean ("could still be luck"); less, or years that disagree, is "either".
 */
export function verdict(rec) {
  const no = { act: "either", sure: false };
  if (!rec || !(rec.n > 0) || !(rec.se > 0)) return no;
  const same = rec.years?.length ? rec.years.every((y) => Math.sign(y) === Math.sign(rec.mean) && y !== 0) : false;
  const z = Math.abs(rec.mean) / rec.se;
  if (!same || z < 1) return no;
  return { act: rec.mean > 0 ? "wait" : "now", sure: z >= 2 };
}

/**
 * The plan: { key, trend, buy: { act, at, fill, rec }, sell: { act, at, fill, rec } }. `model` = levelModel.json,
 * `touch(target)` = the engine's chance (0-100) that the price touches target within 24 hours.
 */
export function shortPlan({ h1, h, price, model, touch }) {
  const tc = trendCase(h1, price);
  const lv = planLevels(h1, h, price);
  if (!tc || !lv || !model?.cases?.[tc.key]) return null;
  const m = model.cases[tc.key];
  const side = (rec, at) => ({ ...verdict(rec), at, fill: typeof touch === "function" ? touch(at) : null, rec });
  return { key: tc.key, trend: tc.trend, buy: { ...side(m.buy, lv.buyAt), swing: lv.buySwing }, sell: { ...side(m.sell, lv.sellAt), swing: lv.sellSwing }, model: model.meta };
}
