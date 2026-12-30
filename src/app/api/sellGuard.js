// Sell guard robot: watches every Solana coin on visitors' screens, every second, for the signs that it may
// have stopped being sellable, and has its sell route tested again at once when it sees one.
//
// It costs no extra reads: it looks at the price robot's own fresh quotes (api/priceBot.js, every 2 s) and
// remembers each coin's last 5 minutes.
//  - a bonding curve read on-chain that can't pay a $2 sell (bought out, almost no SOL left): failed at once
//  - a pool coin whose liquidity drops under $300, falls 60%+ in 5 minutes, or whose price falls 70%+ in 5 minutes:
//    Jupiter is asked right away whether $2 of it can still be sold (retestSell, ahead of the safety queue)
//  - and every pool coin on screen has its sell route tested again when the last test is over 15 minutes old
//    (the safety robot alone keeps a "yes" for 2 hours)
// A coin that fails is hidden for everyone within about a second: /api/verify-prices and /api/pumpfun-onchain carry
// the failed coins of what they were asked (failedOf), and the browser drops them (dropSafety). The browser itself
// hides a curve the moment its own live stream shows it can't pay sellers (curveStream.js), and a pool whose live
// liquidity falls under $1K (isGenuine on the newest figures).
import { retestSell, failCurve, sellStateOf } from "./coinSafety";
import { registerRobot, beat } from "./robots";

const EVERY = 1000;
const SEEN_MS = 30000; // the price robot's own window for "on a screen"
const PAGE_MS = 60000;
const MAX_WATCH = 300;
const KEEP_MS = 5 * 60e3;
const RETRY_MS = 60e3; // one urgent test per coin a minute
const ROLL_MS = 15 * 60e3; // on-screen pool coins: a sell test at least this often
const ROLL_GAP = 5000; // one rolling test every 5 s at most (the urgent ones come first)

const G = (globalThis.__prSellGuard ||= {
  timer: null,
  busy: false,
  startedAt: 0,
  hist: new Map(), // mint -> [{ t, p, l }] over the last 5 minutes
  lastTry: new Map(), // mint -> time of its last urgent test
  rollAt: 0,
  recent: [], // the last failures: { mint, why, sign, at, ms }
  stats: { turns: 0, watched: 0, signs: 0, urgentTests: 0, rollingTests: 0, failedCurves: 0, failedBySell: 0, budgetFull: 0 },
});

function onScreen() {
  const seen = globalThis.__prPriceBot?.seen;
  if (!seen) return [];
  const now = Date.now();
  const all = [...seen];
  const out = [];
  for (let i = all.length - 1; i >= 0 && out.length < MAX_WATCH; i--) {
    const [m, s] = all[i];
    if (now - (s.at || 0) < SEEN_MS || now - (s.pageAt || 0) < PAGE_MS) out.push(m);
  }
  return out;
}

function remember(m, q, now) {
  const h = G.hist.get(m) || [];
  if (!h.length || now - h[h.length - 1].t >= 2000) h.push({ t: now, p: Number(q.price) || 0, l: q.liq == null ? null : Number(q.liq) });
  while (h.length && now - h[0].t > KEEP_MS) h.shift();
  G.hist.set(m, h);
  return h;
}

function noteFail(mint, why, sign, t0) {
  G.recent.unshift({ mint, why, sign, at: Date.now(), ms: Date.now() - t0 });
  if (G.recent.length > 40) G.recent.length = 40;
}

const pct = (a, b) => Math.round((1 - a / b) * 100);

async function turn() {
  if (G.busy) return;
  G.busy = true;
  try {
    const quotes = globalThis.__prPriceBot?.quotes;
    const list = onScreen();
    G.stats.watched = list.length;
    const now = Date.now();
    const urgent = [];
    let roll = null;
    for (const m of list) {
      const q = quotes?.get(m);
      if (!q || !(q.price > 0) || now - (q.at || 0) > 15000) continue;
      const st = sellStateOf(m);
      if (!st || !st.ok) continue; // unknown yet, or already failed
      const h = remember(m, q, now);
      if (q.unsellable) {
        failCurve(m);
        G.stats.failedCurves++;
        noteFail(m, "bonding curve can't pay sellers", "curve read on-chain", now);
        continue;
      }
      if (st.by === "curve" || q.src === "curve") continue; // a live curve buys coins back itself; its state is read every 2.5 s
      let sign = null;
      const maxP = Math.max(...h.map((x) => x.p));
      const ls = h.map((x) => x.l).filter((x) => x != null);
      const maxL = ls.length ? Math.max(...ls) : 0;
      const liq = q.liq == null ? null : Number(q.liq);
      if (liq != null && liq < 300) sign = `liquidity only $${Math.round(liq)}`;
      else if (liq != null && maxL > 0 && liq < maxL * 0.4) sign = `liquidity fell ${pct(liq, maxL)}% in 5 min`;
      else if (maxP > 0 && q.price < maxP * 0.3) sign = `price fell ${pct(q.price, maxP)}% in 5 min`;
      if (sign && now - (G.lastTry.get(m) || 0) > RETRY_MS) urgent.push([m, sign]);
      else if (!sign && st.sell === "yes" && now - st.sellAt > ROLL_MS && (!roll || st.sellAt < roll[1])) roll = [m, st.sellAt];
    }
    G.stats.signs += urgent.length;
    for (const [m, sign] of urgent.slice(0, 4)) {
      G.lastTry.set(m, Date.now());
      const t0 = Date.now();
      const done = await retestSell(m);
      if (!done) {
        G.stats.budgetFull++;
        G.lastTry.delete(m); // over the urgent budget: tried again next turn
        break;
      }
      G.stats.urgentTests++;
      const after = sellStateOf(m);
      if (after && !after.ok) {
        G.stats.failedBySell++;
        noteFail(m, "no way to sell $2 of it", sign, t0);
      }
    }
    if (roll && !urgent.length && Date.now() - G.rollAt > ROLL_GAP) {
      G.rollAt = Date.now();
      const t0 = Date.now();
      if (await retestSell(roll[0])) {
        G.stats.rollingTests++;
        const after = sellStateOf(roll[0]);
        if (after && !after.ok) {
          G.stats.failedBySell++;
          noteFail(roll[0], "no way to sell $2 of it", "15-minute re-test", t0);
        }
      }
    }
    // forget coins nobody has looked at for a while
    if (G.hist.size > 2000) for (const [m, h] of G.hist) if (!h.length || now - h[h.length - 1].t > KEEP_MS) G.hist.delete(m);
    for (const [m, t] of G.lastTry) if (now - t > 10 * 60e3) G.lastTry.delete(m);
    G.stats.turns++;
    beat("sellguard");
  } catch (e) {
    beat("sellguard", e);
  } finally {
    G.busy = false;
  }
}

export function startSellGuard() {
  if (G.timer) clearInterval(G.timer);
  G.startedAt = Date.now();
  G.busy = false;
  registerRobot({ id: "sellguard", name: "Sell guard", job: "Watches every coin on screen each second and hides one the moment it can't be sold", everyMs: EVERY, restart: startSellGuard });
  G.timer = setInterval(turn, EVERY);
  G.timer.unref?.();
}

export function sellGuardStatus() {
  return {
    runningSince: G.startedAt || null,
    everyMs: EVERY,
    ...G.stats,
    remembered: G.hist.size,
    recentFailures: G.recent.map((r) => ({ ...r, mint: r.mint })),
  };
}
