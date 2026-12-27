// Trains src/app/analyst/levelModel.json, the record behind the AI Analyst's short-term Buy / Sell / Wait.
//   node scripts/train-levels.mjs <year1.json> <year2.json> ...   (each: { COIN: { h1: [...], h4: [...] } }, real
//   Binance hourly and 4-hour candles, e.g. a year of each coin). Uses the site's own shortTerm.js and levels.js.
// For every moment (every 6 hours, only candles before it): the plan's buy level and sell level for the next 24 hours.
// Buy: waiting = a limit buy at the level, filled when the low reached it; never filled = bought 24 hours later at the
// close (the price ran away). Compared with buying at once: % better entry (positive = waiting paid). Sell: mirror.
// Standard errors are clustered by 2-day blocks (coins move together and the windows overlap).
import fs from "fs";
import path from "path";
import { shortTerm, touchChance } from "../src/app/analyst/shortTerm.js";
import { PLAN_HOURS, trendCase, planLevels } from "../src/app/analyst/levels.js";

const files = process.argv.slice(2);
if (!files.length) throw new Error("give the candle files");
const KEYS = ["down>5", "down<5", "up<5", "up>5"];
const STEP = 6;
const W = PLAN_HOURS;
const acc = {}; // key -> side -> { all: [[block, v]], fill, n, perYear: [] }
const meta = { trainedAt: new Date().toISOString().slice(0, 10), files: [], coins: new Set(), cases: 0 };
files.forEach((f, yi) => {
  const D = JSON.parse(fs.readFileSync(f, "utf8"));
  let first = Infinity;
  let last = 0;
  for (const [coin, d] of Object.entries(D)) {
    const h1 = d.h1;
    const h4 = d.h4 || [];
    if (h1.length < 3500) continue;
    meta.coins.add(coin);
    for (let t = 3200; t < h1.length - W - 1; t += STEP) {
      const now = h1[t].time;
      const P = h1[t - 1].close;
      const past = h1.slice(t - 3000, t);
      const s = shortTerm({ h1: past, h4: h4.filter((c) => c.time + 14400 <= now).slice(-2500), price: P, now });
      const h = s?.list.find((x) => x.id === "24h");
      const tc = trendCase(past, P);
      const lv = planLevels(past, h, P);
      if (!h || !tc || !lv) continue;
      let mn = Infinity;
      let mx = -Infinity;
      for (let k = 0; k < W; k++) {
        mn = Math.min(mn, h1[t + k].low);
        mx = Math.max(mx, h1[t + k].high);
      }
      const late = h1[t + W - 1].close;
      const block = `${yi}:${Math.floor(now / 172800)}`;
      const put = (side, v, filled, want) => {
        const a = (((acc[tc.key] ||= {})[side] ||= { all: [], fill: 0, n: 0, years: files.map(() => [0, 0]), touch: 0 }));
        a.all.push([block, v]);
        a.n++;
        if (filled) a.fill++;
        a.years[yi][0] += v;
        a.years[yi][1]++;
        a.touch += want ?? 0;
      };
      const fb = mn <= lv.buyAt;
      put("buy", Math.log(P / (fb ? lv.buyAt : late)) * 100, fb, touchChance(h, P, lv.buyAt));
      const fs_ = mx >= lv.sellAt;
      put("sell", Math.log((fs_ ? lv.sellAt : late) / P) * 100, fs_, touchChance(h, P, lv.sellAt));
      meta.cases++;
      first = Math.min(first, now);
      last = Math.max(last, now);
    }
  }
  meta.files.push({ name: path.basename(f), from: new Date(first * 1000).toISOString().slice(0, 10), to: new Date(last * 1000).toISOString().slice(0, 10) });
});
const cases = {};
for (const k of KEYS) {
  cases[k] = {};
  for (const side of ["buy", "sell"]) {
    const a = acc[k]?.[side];
    if (!a) continue;
    const mean = a.all.reduce((s, x) => s + x[1], 0) / a.n;
    const cl = new Map();
    for (const [b, v] of a.all) cl.set(b, (cl.get(b) || 0) + (v - mean));
    let ss = 0;
    for (const v of cl.values()) ss += v * v;
    const se = Math.sqrt(ss) / a.n;
    cases[k][side] = {
      n: a.n,
      mean: +mean.toFixed(3),
      se: +se.toFixed(3),
      fill: +((100 * a.fill) / a.n).toFixed(1),
      touch: +(a.touch / a.n).toFixed(1),
      years: a.years.map(([s, n]) => (n ? +(s / n).toFixed(3) : 0)),
    };
  }
}
const out = { meta: { ...meta, coins: [...meta.coins].length, coinList: [...meta.coins] }, cases };
fs.writeFileSync(new URL("../src/app/analyst/levelModel.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
for (const k of KEYS) for (const side of ["buy", "sell"]) { const c = cases[k][side]; console.log(k.padEnd(7), side.padEnd(4), "n", c.n, "mean", c.mean, "se", c.se, "fill", c.fill + "%", "engine touch", c.touch + "%", "years", c.years.join(" / ")); }
console.log(JSON.stringify(out.meta.files), "coins", out.meta.coins, "cases", out.meta.cases);
