// Launch dates of exchange-listed coins (CoinGecko ids), for the coin table's Age column.
// 1. CoinGecko's genesis_date (e.g. Bitcoin 2009-01-03)
// 2. else CoinPaprika's started_at (matched by symbol and name)
// Dates never change, so every answer is kept (memory + a file in the temp folder) and each coin is
// looked up once, one at a time, to stay inside both free APIs' limits. Unknown stays unknown: no guesses.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const dynamic = "force-dynamic";

const FILE = path.join(os.tmpdir(), "pumproyal-coin-ages-v2.json");
const RETRY_UNKNOWN_MS = 24 * 3600 * 1000;
const STEP_MS = 4500; // one coin every 4.5 s (CoinGecko's free plan allows ~10-30 calls a minute)
const UA = { "User-Agent": "Mozilla/5.0 (compatible; pumproyal/1.0)", Accept: "application/json" };

const S = (globalThis.__coinAges ||= { ages: {}, loaded: false, queue: [], running: false, paprika: null, paprikaTs: 0, cgPauseUntil: 0 });

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (j && typeof j.ages === "object") S.ages = j.ages;
  } catch {}
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.promises.writeFile(FILE, JSON.stringify({ ages: S.ages })).catch(() => {}), 2000);
}

const ts = (d) => {
  const t = Date.parse(d);
  return Number.isFinite(t) && t > Date.parse("2008-10-01") && t < Date.now() ? t : null;
};
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

async function getJson(url, ms = 15000) {
  const r = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(ms) });
  if (r.status === 429) {
    const e = new Error("429");
    e.status = 429;
    throw e;
  }
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// CoinPaprika's coin list (id, name, symbol, rank), refreshed daily
async function paprikaList() {
  if (S.paprika && Date.now() - S.paprikaTs < 24 * 3600 * 1000) return S.paprika;
  const list = await getJson("https://api.coinpaprika.com/v1/coins", 30000);
  if (Array.isArray(list) && list.length) {
    S.paprika = list.filter((c) => c?.id && c.is_active !== false);
    S.paprikaTs = Date.now();
  }
  return S.paprika || [];
}

async function paprikaDate(symbol, name) {
  const list = await paprikaList();
  const sym = String(symbol || "").toUpperCase();
  const nm = norm(name);
  const same = list.filter((c) => String(c.symbol || "").toUpperCase() === sym);
  // the same ticker AND the same name; else the best-ranked coin with that ticker whose name matches loosely
  const ranked = same.filter((c) => c.rank > 0).sort((a, b) => a.rank - b.rank);
  const pick =
    same.find((c) => norm(c.name) === nm) ||
    ranked.find((c) => norm(c.name).includes(nm) || nm.includes(norm(c.name))) ||
    // a top-300 coin with this ticker (e.g. CoinGecko "USDC" = CoinPaprika "USD Coin"): our list holds only big coins
    ranked.find((c) => c.rank <= 300);
  if (!pick) return null;
  const d = await getJson(`https://api.coinpaprika.com/v1/coins/${encodeURIComponent(pick.id)}`);
  const started = ts(d?.started_at);
  if (started) return { t: started, src: "coinpaprika" };
  // no published launch date: the first day CoinPaprika has trading data for it
  const first = ts(d?.first_data_at);
  return first ? { t: first, src: "first-trade" } : null;
}

async function lookup(id) {
  const cg = await getJson(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`
  );
  const g = ts(cg?.genesis_date);
  if (g) return { t: g, src: "coingecko" };
  const p = await paprikaDate(cg?.symbol, cg?.name).catch(() => null);
  if (p) return p;
  return { t: null };
}

async function work() {
  if (S.running) return;
  S.running = true;
  try {
    while (S.queue.length) {
      if (Date.now() < S.cgPauseUntil) await new Promise((r) => setTimeout(r, S.cgPauseUntil - Date.now()));
      const id = S.queue.shift();
      try {
        const r = await lookup(id);
        S.ages[id] = { t: r.t, src: r.src || null, at: Date.now() };
        save();
      } catch (e) {
        if (e?.status === 429) {
          S.cgPauseUntil = Date.now() + 60000; // CoinGecko says slow down: wait a minute, then retry this coin
          S.queue.unshift(id);
        } else S.ages[id] = { t: null, at: Date.now() };
      }
      await new Promise((r) => setTimeout(r, STEP_MS));
    }
  } finally {
    S.running = false;
  }
}

export async function GET(req) {
  load();
  const ids = [...new Set(String(new URL(req.url).searchParams.get("ids") || "").split(","))]
    .map((s) => s.trim())
    .filter((s) => /^[a-z0-9-_.]{1,80}$/.test(s))
    .slice(0, 120);
  const ages = {};
  const firstTrade = [];
  let pending = 0;
  for (const id of ids) {
    const a = S.ages[id];
    const stale = a && a.t == null && Date.now() - (a.at || 0) > RETRY_UNKNOWN_MS;
    if (a && !stale) {
      ages[id] = a.t;
      if (a.src === "first-trade") firstTrade.push(id);
    }
    else {
      pending++;
      if (!S.queue.includes(id)) S.queue.push(id);
    }
  }
  if (S.queue.length) work();
  return Response.json({ ages, firstTrade, pending }, { headers: { "Cache-Control": "no-store" } });
}
