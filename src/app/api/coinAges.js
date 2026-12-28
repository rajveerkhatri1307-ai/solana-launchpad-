// Launch dates of exchange-listed coins (CoinGecko ids), for the coin table's Age column.
// 1. CoinPaprika's started_at, matched by ticker and name (fast: a few coins a second)
// 2. else CoinGecko's genesis_date (slow: CoinGecko's free plan allows only a few calls a minute)
// 3. else the first day CoinPaprika has trading data for the coin ("First traded")
// 0. coinAgesSeed.json: dates collected ahead of time for the top coins (refresh with a script when the list changes)
// Dates never change, so every answer is kept (memory + a file in the temp folder). Unknown stays unknown.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import SEED from "./coinAgesSeed.json";
import { bodyJson } from "./reqBody";


const FILE = path.join(os.tmpdir(), "pumproyal-coin-ages-v4.json");
const RETRY_UNKNOWN_MS = 6 * 3600 * 1000;
const CG_STEP_MS = 2500; // CoinGecko: one coin every 2.5 s (pauses a minute when it says slow down)
const PAPRIKA_STEP_MS = 250; // CoinPaprika: up to 4 coins a second
const UA = { "User-Agent": "Mozilla/5.0 (compatible; createcrypto/1.0)", Accept: "application/json" };

const S = (globalThis.__coinAges ||= { ages: {}, loaded: false, queue: [], running: false, cgQueue: [], cgRunning: false, meta: {}, paprika: null, paprikaTs: 0, cgPauseUntil: 0 });

const okId = (s) => /^[a-z0-9-_.]{1,80}$/.test(s);

function load() {
  if (S.loaded) return;
  S.loaded = true;
  // 1. dates collected from CoinGecko ahead of time (genesis_date, else first trading day for coins under a year old)
  for (const [id, v] of Object.entries(SEED)) {
    const t = Date.parse(v[0] + "T00:00:00Z");
    if (Number.isFinite(t)) S.ages[id] = { t, src: v[1] === "f" ? "first-trade" : "genesis", at: Date.now() };
  }
  // 2. dates this server found earlier (older files too; only real dates are taken from those)
  for (const f of ["pumproyal-coin-ages-v2.json", "pumproyal-coin-ages-v3.json", path.basename(FILE)]) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), f), "utf8"));
      for (const [id, a] of Object.entries(j?.ages || {})) {
        if (a && a.t) S.ages[id] = a;
        else if (a && f === path.basename(FILE) && !S.ages[id]) S.ages[id] = a;
      }
    } catch {}
  }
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
  // CoinGecko's few calls a minute go to what visitors look at first (cgGate.js): this waits its turn
  const headers = url.includes("api.coingecko.com") ? { ...UA, "x-pr-prio": "back" } : UA;
  const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(ms) });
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
  // the full list is a paid endpoint for some addresses (402): then match by the id pattern only
  if (Date.now() < (S.paprikaListOffUntil || 0)) return [];
  const list = await getJson("https://api.coinpaprika.com/v1/coins", 30000).catch((e) => {
    if (e?.message === "402") {
      S.paprikaListOffUntil = Date.now() + 6 * 3600000;
      return [];
    }
    throw e;
  });
  if (Array.isArray(list) && list.length) {
    S.paprika = list.filter((c) => c?.id && c.is_active !== false);
    S.paprikaTs = Date.now();
  }
  return S.paprika || [];
}

// returns { t, src } with src "coinpaprika" (launch date) or "first-trade", or null when no match
const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
function paprikaResult(d) {
  const started = ts(d?.started_at);
  if (started) return { t: started, src: "coinpaprika" };
  // no published launch date: the first day CoinPaprika has trading data for it
  const first = ts(d?.first_data_at);
  return first ? { t: first, src: "first-trade" } : null;
}
async function paprikaDate(symbol, name) {
  if (Date.now() < (S.paprikaOffUntil || 0)) return null;
  try {
    return await paprikaLookup(symbol, name);
  } catch (e) {
    if (e?.message === "402" || e?.status === 429) S.paprikaOffUntil = Date.now() + 10 * 60000; // refused: rest 10 minutes
    throw e;
  }
}
async function paprikaLookup(symbol, name) {
  const sym = String(symbol || "").toUpperCase();
  const nm = norm(name);
  // CoinPaprika ids are "<ticker>-<name>", e.g. btc-bitcoin, usdc-usd-coin: try that first (one small call)
  const guess = `${slug(sym)}-${slug(name)}`;
  if (guess.length > 2) {
    const d = await getJson(`https://api.coinpaprika.com/v1/coins/${encodeURIComponent(guess)}`).catch((e) => {
      if (e?.message === "404") return null;
      throw e;
    });
    if (d && String(d.symbol || "").toUpperCase() === sym) return paprikaResult(d);
  }
  const list = await paprikaList();
  const same = list.filter((c) => String(c.symbol || "").toUpperCase() === sym);
  // the same ticker AND the same name; else the best-ranked coin with that ticker whose name matches loosely
  const ranked = same.filter((c) => c.rank > 0).sort((a, b) => a.rank - b.rank);
  const pick =
    same.find((c) => norm(c.name) === nm) ||
    ranked.find((c) => norm(c.name).includes(nm) || nm.includes(norm(c.name))) ||
    // a top-300 coin with this ticker (e.g. CoinGecko "USDC" = CoinPaprika "USD Coin"): our list holds only big coins
    ranked.find((c) => c.rank <= 300);
  if (!pick) return null;
  return paprikaResult(await getJson(`https://api.coinpaprika.com/v1/coins/${encodeURIComponent(pick.id)}`));
}

async function cgGenesis(id) {
  const cg = await getJson(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`
  );
  return { t: ts(cg?.genesis_date), symbol: cg?.symbol, name: cg?.name };
}

async function cgFirstPriceWithinYear(id) {
  await new Promise((r) => setTimeout(r, CG_STEP_MS));
  const d = await getJson(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=365&interval=daily`);
  const first = Array.isArray(d?.prices) && d.prices[0] ? Number(d.prices[0][0]) : 0;
  return first > Date.now() - 355 * 86400000 ? first : null;
}

const setAge = (id, t, src) => {
  S.ages[id] = { t: t || null, src: t ? src : null, at: Date.now() };
  save();
};

// Fast pass: CoinPaprika for every coin we know the ticker and name of
async function work() {
  if (S.running) return;
  S.running = true;
  try {
    while (S.queue.length) {
      const id = S.queue.shift();
      const m = S.meta[id] || {};
      let p = null;
      try {
        if (m.symbol) p = await paprikaDate(m.symbol, m.name);
        S.paprikaOk = (S.paprikaOk || 0) + 1;
      } catch (e) {
        S.paprikaErr = String(e?.message || e).slice(0, 80);
      }
      if (p?.src === "coinpaprika") setAge(id, p.t, p.src);
      else {
        // no published launch date on CoinPaprika: ask CoinGecko (slow queue); keep its first trade day meanwhile
        if (p?.t) S.firstTradeFallback = { ...(S.firstTradeFallback || {}), [id]: p.t };
        if (!S.cgQueue.includes(id)) S.cgQueue.push(id);
        cgWork();
      }
      await new Promise((r) => setTimeout(r, PAPRIKA_STEP_MS));
    }
  } finally {
    S.running = false;
  }
}

// Slow pass: CoinGecko's genesis date, one coin every few seconds
async function cgWork() {
  if (S.cgRunning) return;
  S.cgRunning = true;
  try {
    while (S.cgQueue.length) {
      if (Date.now() < S.cgPauseUntil) await new Promise((r) => setTimeout(r, S.cgPauseUntil - Date.now()));
      const id = S.cgQueue.shift();
      try {
        const g = await cgGenesis(id);
        const fallback = S.firstTradeFallback?.[id];
        if (g.t) setAge(id, g.t, "coingecko");
        else if (fallback) setAge(id, fallback, "first-trade");
        else {
          // we didn't know its ticker before: try CoinPaprika with CoinGecko's ticker and name
          const p = g.symbol ? await paprikaDate(g.symbol, g.name).catch(() => null) : null;
          // last resort for young coins: the first day CoinGecko has a price for it, when that is within its
          // free year of history (an older start would just be the edge of that window, so it isn't used)
          const t = p?.t || (await cgFirstPriceWithinYear(id).catch(() => null));
          setAge(id, t, p?.src || "first-trade");
        }
      } catch (e) {
        if (e?.status === 429) {
          S.cgPauseUntil = Date.now() + 60000; // CoinGecko says slow down: wait a minute, then retry this coin
          S.cgQueue.unshift(id);
        } else setAge(id, S.firstTradeFallback?.[id], "first-trade");
      }
      await new Promise((r) => setTimeout(r, CG_STEP_MS));
    }
  } finally {
    S.cgRunning = false;
  }
}

/** A date already known, or null: { t, first } (`first`: counted from its first trade, no published launch date). */
export function ageOf(id) {
  load();
  const a = S.ages[id];
  return a?.t ? { t: a.t, first: a.src === "first-trade" } : null;
}

// Called by the exchange coins robot for the coins it lists, so dates are looked up before anyone asks
export function warmCoinAges(list) {
  load();
  for (const { id, symbol, name } of list) {
    if (!okId(id)) continue;
    if (symbol) S.meta[id] = { symbol, name };
    if (!S.ages[id] && !S.queue.includes(id) && !S.cgQueue.includes(id)) S.queue.push(id);
  }
  if (S.queue.length) work();
}

function answer(list) {
  load();
  const ages = {};
  const firstTrade = [];
  let pending = 0;
  for (const { id, symbol, name } of list) {
    if (symbol) S.meta[id] = { symbol, name };
    const a = S.ages[id];
    const stale = a && a.t == null && Date.now() - (a.at || 0) > RETRY_UNKNOWN_MS;
    if (a && !stale) {
      ages[id] = a.t;
      if (a.src === "first-trade") firstTrade.push(id);
      continue;
    }
    pending++;
    // coins someone is looking at go to the front of their queue
    const qi = S.queue.indexOf(id);
    const ci = S.cgQueue.indexOf(id);
    if (qi > 0) S.queue.unshift(...S.queue.splice(qi, 1));
    else if (ci > 0) S.cgQueue.unshift(...S.cgQueue.splice(ci, 1));
    else if (qi < 0 && ci < 0) S.queue.unshift(id);
  }
  if (S.queue.length) work();
  const diag = { paprikaOff: Date.now() < (S.paprikaOffUntil || 0), paprikaListOff: Date.now() < (S.paprikaListOffUntil || 0), paprikaCoins: S.paprika?.length || 0, paprikaOk: S.paprikaOk || 0, paprikaErr: S.paprikaErr || null, fast: S.queue.length, slow: S.cgQueue.length };
  return Response.json({ ages, firstTrade, pending, diag }, { headers: { "Cache-Control": "no-store" } });
}


export async function coinAgesGET(req) {
  const ids = [...new Set(String(new URL(req.url).searchParams.get("ids") || "").split(","))].map((s) => s.trim()).filter(okId).slice(0, 150);
  return answer(ids.map((id) => ({ id })));
}

// POST { coins: [{ id, symbol, name }] }: the ticker and name let CoinPaprika answer without asking CoinGecko first
export async function coinAgesPOST(req) {
  const body = await bodyJson(req, 64 * 1024).catch(() => ({}));
  const seen = new Set();
  const list = (Array.isArray(body?.coins) ? body.coins : [])
    .map((c) => ({ id: String(c?.id || "").trim(), symbol: String(c?.symbol || "").trim().slice(0, 20), name: String(c?.name || "").trim().slice(0, 60) }))
    .filter((c) => okId(c.id) && !seen.has(c.id) && seen.add(c.id))
    .slice(0, 150);
  return answer(list);
}
