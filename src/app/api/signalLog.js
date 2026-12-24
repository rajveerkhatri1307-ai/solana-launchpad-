// Shared record of the automatic signal callouts (Community → Signals). Visitors' browsers report which Solana coins
// are showing a signal right now; the SERVER records the first time each coin was called and prices it itself from
// Jupiter's price API (a browser's price is never trusted). Every visitor then sees the same "called 2h ago at $X"
// and the real move since. A coin can be called again once its last call is a day old. Kept 48 hours, in memory and
// a temp file (survives restarts). Nothing is estimated: a coin Jupiter can't price isn't recorded.
import fs from "fs";
import os from "os";
import path from "path";

const FILE = path.join(os.tmpdir(), "createcrypto-signal-log-v1.json");
const KEEP_MS = 48 * 3600_000;
const RECALL_MS = 24 * 3600_000;
const JUDGE_AFTER_MS = 15 * 60_000;
const MAX = 6000;
const KINDS = new Set(["momentum", "buys", "new", "volume", "whale", "reversal", "solid", "uptrend"]);
const isMint = (s) => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

const S = (globalThis.__prSignalLog ||= { log: {}, loaded: false, prices: { at: 0, map: {} }, stats: null, saveT: null });

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const d = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (d && typeof d === "object") S.log = d;
  } catch {}
}
function saveSoon() {
  if (S.saveT) return;
  S.saveT = setTimeout(() => {
    S.saveT = null;
    try {
      fs.writeFileSync(FILE, JSON.stringify(S.log));
    } catch {}
  }, 5000);
}
function prune() {
  const now = Date.now();
  for (const [m, v] of Object.entries(S.log)) if (now - v.at > KEEP_MS) delete S.log[m];
  const all = Object.entries(S.log);
  if (all.length > MAX) all.sort((a, b) => a[1].at - b[1].at).slice(0, all.length - MAX).forEach(([m]) => delete S.log[m]);
}

// Real prices now from Jupiter (50 coins per request), cached 30 s
async function prices(mints) {
  const want = [...new Set(mints)].filter(isMint);
  const fresh = Date.now() - S.prices.at < 30_000;
  const need = fresh ? want.filter((m) => !(m in S.prices.map)) : want;
  if (!fresh) S.prices = { at: Date.now(), map: {} };
  for (let i = 0; i < need.length; i += 50) {
    try {
      const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${need.slice(i, i + 50).join(",")}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
      const j = r.ok ? await r.json() : {};
      for (const m of need.slice(i, i + 50)) S.prices.map[m] = Number(j?.[m]?.usdPrice) > 0 ? Number(j[m].usdPrice) : 0;
    } catch {}
  }
  return S.prices.map;
}

// Record the coins a browser saw with a signal; returns each coin's call (time, server price, kind)
export async function recordSignals(items) {
  load();
  const now = Date.now();
  const list = (Array.isArray(items) ? items : [])
    .filter((x) => x && isMint(x.mint))
    .slice(0, 400)
    .map((x) => ({ mint: x.mint, kind: KINDS.has(x.kind) ? x.kind : "momentum" }));
  const fresh = list.filter((x) => !S.log[x.mint] || now - S.log[x.mint].at > RECALL_MS).slice(0, 150);
  if (fresh.length) {
    const p = await prices(fresh.map((x) => x.mint));
    for (const x of fresh) if (p[x.mint] > 0) S.log[x.mint] = { at: now, price: p[x.mint], kind: x.kind };
    prune();
    saveSoon();
    S.stats = null;
  }
  const out = {};
  for (const x of list) if (S.log[x.mint]) out[x.mint] = S.log[x.mint];
  return out;
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
};

// Track record of the last 24 hours of signals: each call judged 15 minutes after it was made, on Jupiter's real price
export async function signalStats() {
  load();
  if (S.stats && Date.now() - S.stats.at < 60_000) return S.stats.v;
  const now = Date.now();
  const day = Object.entries(S.log).filter(([, v]) => now - v.at < RECALL_MS);
  const judged = day.filter(([, v]) => now - v.at >= JUDGE_AFTER_MS).sort((a, b) => b[1].at - a[1].at).slice(0, 1000);
  const p = await prices(judged.map(([m]) => m));
  const rows = judged.filter(([m, v]) => p[m] > 0 && v.price > 0).map(([m, v]) => ({ mint: m, kind: v.kind, move: ((p[m] - v.price) / v.price) * 100 }));
  const byKind = {};
  for (const r of rows) (byKind[r.kind] ||= []).push(r.move);
  const best = rows.reduce((a, b) => (!a || b.move > a.move ? b : a), null);
  const v = {
    calls24h: day.length,
    judged: rows.length,
    upShare: rows.length ? Math.round((rows.filter((r) => r.move > 0).length / rows.length) * 100) : null,
    median: median(rows.map((r) => r.move)),
    best: best ? { mint: best.mint, move: best.move, kind: best.kind } : null,
    byKind: Object.fromEntries(Object.entries(byKind).map(([k, ms]) => [k, { n: ms.length, upShare: Math.round((ms.filter((m) => m > 0).length / ms.length) * 100), median: median(ms) }])),
  };
  S.stats = { at: Date.now(), v };
  return v;
}

// Coin names, logos and market caps from Jupiter (tokens/v2/search, 100 coins a call), cached 60 s
const META_TTL = 60_000;
S.meta ||= new Map();
async function metaOf(mints) {
  const now = Date.now();
  const need = [...new Set(mints)].filter((m) => isMint(m) && !(S.meta.get(m)?.at > now - META_TTL));
  for (let i = 0; i < need.length; i += 100) {
    const part = need.slice(i, i + 100);
    try {
      const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`, { signal: AbortSignal.timeout(7000), cache: "no-store" });
      const arr = r.ok ? await r.json() : null;
      if (!Array.isArray(arr)) continue;
      const got = new Map(arr.map((t) => [t.id, t]));
      for (const m of part) {
        const t = got.get(m);
        S.meta.set(m, { at: now, name: t?.name || "", symbol: t?.symbol || "", icon: t?.icon || "", mcap: Number(t?.mcap) > 0 ? Number(t.mcap) : null, price: Number(t?.usdPrice) > 0 ? Number(t.usdPrice) : null });
      }
    } catch {}
  }
  if (S.meta.size > 8000) for (const k of [...S.meta.keys()].slice(0, 2000)) S.meta.delete(k);
  return S.meta;
}

// The newest signal calls as a feed (Community → Live calls): when each coin was called, at what server price,
// its real price and market cap now and the move since. Coins Jupiter can no longer price are left out.
export async function signalFeed(limit = 120) {
  load();
  if (S.feed && Date.now() - S.feed.at < 20_000) return S.feed.v;
  const rows = Object.entries(S.log)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, Math.min(200, limit));
  const meta = await metaOf(rows.map(([m]) => m));
  const v = rows
    .map(([mint, x]) => {
      const m = meta.get(mint) || {};
      const now = m.price;
      if (!(now > 0) || !(x.price > 0)) return null;
      return { mint, kind: x.kind, at: x.at, priceAt: x.price, priceNow: now, move: ((now - x.price) / x.price) * 100, name: m.name, symbol: m.symbol, icon: m.icon, mcapNow: m.mcap, mcapAt: m.mcap ? (m.mcap * x.price) / now : null };
    })
    .filter(Boolean);
  S.feed = { at: Date.now(), v };
  return v;
}

