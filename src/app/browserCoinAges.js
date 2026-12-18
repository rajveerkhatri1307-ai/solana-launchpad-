"use client";

// Launch dates of exchange coins, looked up by the visitor's own browser when the server couldn't get
// them (its shared address is rate-limited by CoinGecko and CoinPaprika). Real dates only:
// CoinPaprika's started_at, else CoinGecko's genesis_date, else CoinPaprika's first trading day.
// Saved in this browser, so they show instantly on the next visit.

const KEY = "pr_coin_ages_v1";
const RETRY_MS = 24 * 3600 * 1000;
let mem = null;

function store() {
  if (mem) return mem;
  try {
    mem = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    mem = {};
  }
  return mem;
}
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(mem));
  } catch {}
}

const okTs = (d) => {
  const t = Date.parse(d || "");
  return Number.isFinite(t) && t > Date.parse("2008-10-01") && t < Date.now() ? t : null;
};
const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// { id: { t, first } } for every coin this browser already knows (t null = nothing published)
export function savedCoinAges() {
  const out = {};
  const s = store();
  for (const [id, v] of Object.entries(s)) if (v && (v.t || Date.now() - (v.at || 0) < RETRY_MS)) out[id] = v;
  return out;
}

async function paprika(symbol, name) {
  const id = `${slug(symbol)}-${slug(name)}`;
  const r = await fetch(`https://api.coinpaprika.com/v1/coins/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const d = await r.json();
  if (String(d?.symbol || "").toUpperCase() !== String(symbol || "").toUpperCase()) return null;
  return { started: okTs(d.started_at), first: okTs(d.first_data_at) };
}
async function gecko(id) {
  const r = await fetch(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
    { signal: AbortSignal.timeout(10000) }
  );
  if (r.status === 429) throw Object.assign(new Error("429"), { status: 429 });
  if (!r.ok) return null;
  const d = await r.json();
  return okTs(d?.genesis_date);
}

const queue = [];
const queued = new Set();
let running = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// coins: [{ id, symbol, name }]; onFound(id, t, firstTradeOnly) for every date found
export function lookupCoinAgesInBrowser(coins, onFound) {
  const s = store();
  for (const c of coins) {
    const v = s[c.id];
    if (queued.has(c.id) || (v && (v.t || Date.now() - (v.at || 0) < RETRY_MS))) continue;
    queued.add(c.id);
    queue.push({ ...c, onFound });
  }
  if (!running) run();
}

async function run() {
  running = true;
  try {
    while (queue.length) {
      const c = queue.shift();
      let t = null;
      let first = false;
      try {
        const p = await paprika(c.symbol, c.name).catch(() => null);
        if (p?.started) t = p.started;
        else {
          const g = await gecko(c.id).catch(async (e) => {
            if (e?.status === 429) {
              await wait(30000);
              return gecko(c.id).catch(() => null);
            }
            return null;
          });
          if (g) t = g;
          else if (p?.first) {
            t = p.first;
            first = true;
          }
          await wait(1500); // CoinGecko's free plan: keep well under its per-minute limit
        }
      } catch {}
      store()[c.id] = { t, first, at: Date.now() };
      persist();
      queued.delete(c.id);
      if (t) c.onFound?.(c.id, t, first);
      await wait(300);
    }
  } finally {
    running = false;
  }
}
