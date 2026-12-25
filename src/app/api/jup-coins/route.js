import { gzipSync } from "zlib";
import { noteLogos } from "../logoBot";
import { withCheckedChanges } from "../priceBot";
import { keepList } from "../firstScreen";
import { heardLinks } from "../socialInbox";

// Every Solana coin Jupiter can trade and has real market figures for: its verified list
// (~4,000 tokens, refreshed every 10 min) plus its top traded / trending / organic lists for
// 5m, 1h, 6h and 24h and its newest tokens (refreshed every minute). Each figure is Jupiter's
// own (price, market cap, liquidity, buy/sell volume and trade counts per window); missing
// ones stay null. Answered from memory at once and refreshed in the background.
export const dynamic = "force-dynamic";

const JUP = "https://lite-api.jup.ag/tokens/v2";
const WSOL = "So11111111111111111111111111111111111111112";
const WINDOWS = { m5: ["stats5m", 5 * 60e3], h1: ["stats1h", 3600e3], h6: ["stats6h", 6 * 3600e3], h24: ["stats24h", 24 * 3600e3] };
const LISTS = [
  ...["toptraded", "toptrending", "toporganicscore"].flatMap((k) => ["5m", "1h", "6h", "24h"].map((w) => `${k}/${w}?limit=100`)),
  "recent",
];

let VERIFIED = { coins: [], ts: 0 };
let TOP = { coins: [], ts: 0 };
let ALL = { coins: [], ts: 0, gz: null };
let refreshing = null;

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const ms = (t) => {
  const n = Date.parse(t || "");
  return Number.isFinite(n) ? n : null;
};

function toCoin(t) {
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

async function refresh() {
  const now = Date.now();
  if (now - VERIFIED.ts > 10 * 60e3) {
    try {
      const coins = (await getJson("tag?query=verified")).map(toCoin).filter(Boolean);
      if (coins.length) VERIFIED = { coins, ts: now };
    } catch {}
  }
  const lists = await Promise.allSettled(LISTS.map(getJson));
  const top = new Map();
  for (const l of lists) {
    if (l.status !== "fulfilled") continue;
    for (const t of l.value) {
      const c = toCoin(t);
      if (c && !top.has(c.baseToken.address)) top.set(c.baseToken.address, c);
    }
  }
  if (top.size) TOP = { coins: Array.from(top.values()), ts: now };
  // the top lists are newer than the verified list: they win for coins in both
  const all = new Map();
  for (const c of VERIFIED.coins) all.set(c.baseToken.address, c);
  for (const c of TOP.coins) all.set(c.baseToken.address, c);
  if (all.size) {
    const coins = withCheckedChanges(Array.from(all.values()));
    // sent compressed (about a quarter of the size), made once per refresh
    ALL = { coins, ts: now, gz: gzipSync(JSON.stringify({ coins, ts: now })) };
    keepList("jup", coins);
    // logos of the busiest coins ready ahead of time, the rest when a visitor's screen shows them
    noteLogos([...coins].sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0)), 250);
  }
}

export async function GET() {
  const stale = Date.now() - ALL.ts > 60e3;
  if (stale && !refreshing) refreshing = refresh().catch(() => {}).finally(() => (refreshing = null));
  if (ALL.coins.length === 0 && refreshing) await refreshing;
  if (!ALL.gz) return Response.json({ coins: [], ts: 0 }, { headers: { "Cache-Control": "no-store" } });
  return new Response(ALL.gz, {
    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" },
  });
}
