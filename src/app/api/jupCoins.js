import { gzipSync } from "zlib";
import { noteLogos } from "./logoBot";
import { withCheckedChanges } from "./priceBot";
import { keepList } from "./firstScreen";
import { heardLinks } from "./socialInbox";

// Every Solana coin Jupiter can trade and has real market figures for: its verified list
// (~4,000 tokens, refreshed every 10 min) plus its top traded / trending / organic lists for
// 5m, 1h, 6h and 24h and its newest tokens (read every minute). Each figure is Jupiter's
// own (price, market cap, liquidity, buy/sell volume and trade counts per window); missing
// ones stay null.
// A coin stays listed after it leaves Jupiter's top lists: every coin seen in a list (or handed in
// by the pump.fun finder, `wantJup`) is remembered and its figures are read again through Jupiter's
// search (100 coins a call, the oldest read first, each at most every 4 min) for as long as it keeps
// real trading ($500+ in 24 h and the liquidity rule below). Before, a $1M coin vanished the minute it
// slipped off a top-100 list. Browsers ask `?since=` after the first answer and get only coins read
// again since then.

const JUP = "https://lite-api.jup.ag/tokens/v2";
const WSOL = "So11111111111111111111111111111111111111112";
const WINDOWS = { m5: ["stats5m", 5 * 60e3], h1: ["stats1h", 3600e3], h6: ["stats6h", 6 * 3600e3], h24: ["stats24h", 24 * 3600e3] };
// (its newest coins are read every few seconds by the new-coin robot, api/newCoins.js, which hands them in: noteRecent)
const LISTS = ["toptraded", "toptrending", "toporganicscore"].flatMap((k) => ["5m", "1h", "6h", "24h"].map((w) => `${k}/${w}?limit=100`));

const J = (globalThis.__prJupCoins ||= {
  verified: { coins: [], ts: 0 },
  mem: new Map(), // mint -> { c: coin row, seen: last time a Jupiter list named it, read: when its figures were read }
  want: new Set(), // mints to read (the pump.fun finder's living coins)
  all: { coins: [], ts: 0, gz: null },
  refreshing: null,
  stats: { lists: 0, reread: 0, dropped: 0, calls: 0, failed: 0 },
});
const MAX = 9000; // coins kept (the busiest)
const REREAD = 4 * 60e3; // a coin's figures are read again after this
const KEEP = 24 * 3600e3; // a coin no list named for a day leaves the memory
const MIN_VOL = 500; // $ traded in 24 h to stay listed
const CALLS = 5; // search calls per refresh (one a minute): up to 500 coins read again a minute

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const ms = (t) => {
  const n = Date.parse(t || "");
  return Number.isFinite(n) ? n : null;
};

export function toCoin(t) {
  const mint = String(t?.id || "");
  const price = num(t?.usdPrice);
  if (mint.length < 32 || mint === WSOL || !(price > 0)) return null;
  const mcap = num(t.mcap) ?? num(t.fdv);
  // No Solana token is worth $200B: a figure like that is a broken supply, not a market
  if (mcap != null && mcap > 2e11) return null;
  const s24 = t.stats24h || null;
  const vol24 = s24 ? Number(s24.buyVolume || 0) + Number(s24.sellVolume || 0) : null;
  // Trading 50x the whole market cap in a day is wash trading, not a market
  if (mcap > 0 && vol24 != null && vol24 > mcap * 50) return null;
  const liq = num(t.liquidity);
  if (mcap > 0 && liq != null && liq > mcap * 2 + 1000) return null; // a pool can't hold more than the coin is worth

  // The coin's first pool is older than Jupiter's own record for long-listed coins (SOL, USDC…)
  const created = [ms(t.createdAt), ms(t.firstPool?.createdAt)].filter(Boolean).sort((a, b) => a - b)[0] || null;
  const age = created ? Date.now() - created : null;
  const priceChange = {};
  const txns = {};
  const volume = {};
  for (const [k, [field]] of Object.entries(WINDOWS)) {
    const s = t[field];
    // Jupiter's stats are the coin's own, over all its pools: a window longer than the coin's life is
    // its real change since its first trade (it had no price before), tagged with its age in the table
    priceChange[k] = s && age != null && num(s.priceChange) != null ? Number(Number(s.priceChange).toFixed(2)) : null;
    txns[k] = s ? { buys: Number(s.numBuys || 0), sells: Number(s.numSells || 0) } : null;
    volume[k] = s ? Math.round(Number(s.buyVolume || 0) + Number(s.sellVolume || 0)) : null;
  }
  const onCurve = Boolean(t.launchpad) && !t.graduatedPool;
  // the table never lists a pool coin with under $1K liquidity (coinQuality), so it isn't sent
  if (!onCurve && !(liq >= 1000)) return null;
  return {
    jup: true,
    pairAddress: t.graduatedPool || t.firstPool?.id || mint,
    createdAt: created,
    lifeStart: true,
    onCurve,
    isPumpMarket: /pump/i.test(String(t.launchpad || "")) || undefined,
    baseToken: { address: mint, name: String(t.name || t.symbol || "").slice(0, 28), symbol: String(t.symbol || "").slice(0, 12) },
    info: { imageUrl: t.icon || "" },
    priceUsd: price,
    priceChange,
    volume,
    txns,
    liquidity: { usd: liq != null && liq >= 1 ? Math.round(liq) : null },
    marketCap: mcap != null ? Math.round(mcap) : 0,
    holders: num(t.holderCount),
    verified: Boolean(t.isVerified) || undefined,
  };
}

async function getJson(path) {
  const r = await fetch(`${JUP}/${path}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(String(r.status));
  const d = await r.json();
  // coins made from a post on X or Instagram: the post robot follows them
  for (const t of Array.isArray(d) ? d : []) heardLinks("solana", t?.id, { y: t?.symbol, n: t?.name, i: t?.icon, m: t?.mcap, b: Date.parse(t?.createdAt || t?.firstPool?.createdAt || "") || 0 }, [t?.twitter, t?.website, t?.telegram]);
  return Array.isArray(d) ? d : [];
}

const live = (c) => Boolean(c.verified) || Number(c.volume?.h24 || 0) >= MIN_VOL;

/** Jupiter's newest coins, read by the new-coin robot: remembered like a list's, so the living ones are read again. */
export function noteRecent(records) {
  const now = Date.now();
  for (const t of records || []) {
    const c = toCoin(t);
    if (!c) continue;
    J.want.delete(c.baseToken.address);
    J.mem.set(c.baseToken.address, { c, seen: now, read: now });
  }
}

/** The pump.fun finder's living Solana coins: read through Jupiter's search at the next turn. */
export function wantJup(mint) {
  const m = String(mint || "");
  if (m.length < 32 || J.mem.has(m) || J.want.size > 3000) return;
  J.want.add(m);
}

async function refresh() {
  const now = Date.now();
  if (now - J.verified.ts > 10 * 60e3) {
    try {
      const coins = (await getJson("tag?query=verified")).map(toCoin).filter(Boolean);
      if (coins.length) J.verified = { coins, ts: now };
    } catch {}
  }
  const lists = await Promise.allSettled(LISTS.map(getJson));
  for (const l of lists) {
    if (l.status !== "fulfilled") continue;
    J.stats.lists++;
    for (const t of l.value) {
      const c = toCoin(t);
      if (!c) continue;
      J.want.delete(c.baseToken.address);
      J.mem.set(c.baseToken.address, { c, seen: now, read: now });
    }
  }
  // read again the coins that left the lists: first the ones handed in, then the oldest reads
  const due = [...J.want];
  const old = [];
  for (const [m, e] of J.mem) if (now - e.read > REREAD) old.push([m, e.read]);
  old.sort((a, b) => a[1] - b[1]);
  for (const [m] of old) due.push(m);
  for (let i = 0; i < CALLS && i * 100 < due.length; i++) {
    const batch = due.slice(i * 100, i * 100 + 100);
    J.stats.calls++;
    // spaced out after the list reads: Jupiter's free limit refuses a burst
    await new Promise((r) => setTimeout(r, 1500));
    let got = null;
    for (let tryN = 0; tryN < 2 && !got; tryN++) {
      try {
        got = await getJson("search?query=" + batch.join(","));
      } catch (e) {
        J.stats.lastErr = String(e?.message || e).slice(0, 60);
        if (tryN === 0) await new Promise((r) => setTimeout(r, 4000));
      }
    }
    if (!got) {
      J.stats.failed++;
      break; // refused (Hostinger's address is often limited for a moment): the rest wait for the next turn
    }
    const back = new Map();
    for (const t of got) {
      const c = toCoin(t);
      if (c) back.set(c.baseToken.address, c);
    }
    for (const m of batch) {
      const had = J.mem.get(m);
      J.want.delete(m);
      const c = back.get(m);
      if (c && live(c)) {
        J.mem.set(m, { c, seen: had?.seen || now, read: now });
        J.stats.reread++;
      } else if (had) {
        // Jupiter no longer prices it, its pool is under the rule, or nobody trades it: off the list
        J.mem.delete(m);
        J.stats.dropped++;
      }
    }
  }
  for (const [m, e] of J.mem) if (now - e.seen > KEEP && now - e.read > KEEP) J.mem.delete(m);
  if (J.mem.size > MAX) {
    const by = [...J.mem].sort((a, b) => Number(b[1].c.volume?.h24 || 0) - Number(a[1].c.volume?.h24 || 0));
    for (const [m] of by.slice(MAX)) J.mem.delete(m);
  }
  // the lists and the reads are newer than the verified list: they win for coins in both
  const all = new Map();
  for (const c of J.verified.coins) all.set(c.baseToken.address, { c, read: J.verified.ts });
  for (const [m, e] of J.mem) all.set(m, e);
  if (all.size) {
    const rows = [...all.values()];
    const coins = withCheckedChanges(rows.map((e) => e.c));
    coins.forEach((c, i) => (c.readAt = rows[i].read));
    // busiest first, so a phone's shorter list (`n`) is the top of it
    coins.sort((x, y) => Number(y.volume?.h24 || 0) - Number(x.volume?.h24 || 0));
    // sent compressed (about a quarter of the size), made once per refresh
    J.all = { coins, ts: now, gz: gzipSync(JSON.stringify({ coins, ts: now })), cut: new Map() };
    keepList("jup", coins);
    // logos of the busiest coins ready ahead of time, the rest when a visitor's screen shows them
    noteLogos([...coins].sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0)), 250);
  }
}

/** The list (or, with `since`, only coins read again after it), compressed; refreshed once a minute. */
// `n`: only the n busiest (phones ask for fewer); `since`: only coins read again after that answer
export async function jupAnswer(since = 0, n = 0) {
  const stale = Date.now() - J.all.ts > 60e3;
  if (stale && !J.refreshing) J.refreshing = refresh().catch(() => {}).finally(() => (J.refreshing = null));
  if (J.all.coins.length === 0 && J.refreshing) await J.refreshing;
  if (!J.all.gz) return { gz: null, empty: true };
  const cut = n > 0 && n < J.all.coins.length ? Math.max(200, Math.round(n)) : 0;
  const pool = cut ? J.all.coins.slice(0, cut) : J.all.coins;
  if (!(since > 0) || since > J.all.ts) {
    if (!cut) return { gz: J.all.gz };
    if (!J.all.cut.has(cut)) {
      if (J.all.cut.size > 4) J.all.cut.clear();
      J.all.cut.set(cut, gzipSync(JSON.stringify({ coins: pool, ts: J.all.ts })));
    }
    return { gz: J.all.cut.get(cut) };
  }
  const coins = pool.filter((c) => (c.readAt || 0) > since);
  return { gz: gzipSync(JSON.stringify({ coins, ts: J.all.ts, part: true })) };
}

export function jupStatus() {
  return { coins: J.all.coins.length, remembered: J.mem.size, verified: J.verified.coins.length, waiting: J.want.size, builtAt: J.all.ts, ...J.stats };
}

