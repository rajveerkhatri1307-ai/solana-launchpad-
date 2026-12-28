// pump.fun coin finder (started in instrumentation.js, a turn every 5 s): brings pump.fun's living coins to the site,
// also the quiet ones no trending list carries.
//   Older coins: pump.fun's own coin search, one page every 20 s by the words coins are named after (socialTerms.js):
//   every word's first 150 coins in about nine hours, again and again.
//   New coins: Jupiter's list of the newest coins every 25 s; each one is looked at again after 4, 20 and 90 minutes
//   (nearly all are dead by then, and stay out).
// A coin is handed to the all-chains robot only when Jupiter's figures say it lives: $1,000+ in its pools (or still on its
// curve) and $400+ traded in 24 hours. That robot reads its pools and the browser runs the usual scam check, like for
// every other coin. Also passes on the posts coins were made from (socialInbox.js).
import { registerRobot, beat, easeLevel } from "./robots";
import { heardLinks } from "./socialInbox";
import { foundCoin } from "./chainCoins";
import { wantJup } from "./jupCoins";
import { TERMS } from "./socialTerms";

const JUP = "https://lite-api.jup.ag/tokens/v2";
const PF = "https://frontend-api-v3.pump.fun/coins/search-v2";
const CHAINS = { "eip155:56": "bsc", "eip155:8453": "base", "eip155:1": "ethereum", "eip155:4663": "robinhood" }; // pump.fun lists other chains' coins too
const LOOKS = [4, 20, 90].map((m) => m * 60000);

const S = (globalThis.__prPumpFinder ||= {
  word: null, // which page of which word comes next
  wait: new Map(), // mint -> when to look at it (coins from the search: now)
  fresh: new Map(), // new coin -> { b: born, n: looks done }
  done: new Map(), // mint -> when it was last looked at
  at: {},
  busy: false,
  stats: { pages: 0, seen: 0, looked: 0, alive: 0, failed: 0, fresh: 0 },
});
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const due = (what, every) => {
  if (Date.now() - (S.at[what] || 0) < every) return false;
  S.at[what] = Date.now();
  return true;
};
async function getJson(url, headers = {}) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000), headers: { Accept: "application/json", ...headers } });
  if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status });
  return r.json();
}

/** One page of pump.fun's search: coins, the most each was ever worth, and the post it came from */
async function page() {
  const n = (S.word = ((S.word ?? Math.floor(Math.random() * TERMS.length)) + 1) % (TERMS.length * 3));
  let j;
  try {
    j = await getJson(`${PF}?searchTerm=${encodeURIComponent(TERMS[n % TERMS.length])}&limit=50&offset=${Math.floor(n / TERMS.length) * 50}`, { Origin: "https://pump.fun" });
  } catch (e) {
    if (e.status === 429 || e.status === 403) S.at.page = Date.now() + 10 * 60000; // it asks for a pause
    throw e;
  }
  S.stats.pages++;
  const now = Date.now();
  for (const c of Array.isArray(j) ? j : []) {
    const chain = String(c.chain_id || "").startsWith("solana:") ? "solana" : CHAINS[c.chain_id];
    if (!chain || !c.mint) continue;
    S.stats.seen++;
    heardLinks(chain, c.mint, { y: c.symbol, n: c.name, i: c.image_uri, m: c.usd_market_cap, b: num(c.created_timestamp) || 0, k: num(c.ath_market_cap) || 0 }, [c.twitter, c.website, c.telegram]);
    if (!(num(c.usd_market_cap) >= 8000)) continue;
    if (chain !== "solana") foundCoin(chain, c.mint, "pump");
    else if (now - (S.done.get(c.mint) || 0) > 5 * 3600000) S.wait.set(c.mint, now);
  }
}
async function newest() {
  const j = await getJson(`${JUP}/recent`);
  for (const t of Array.isArray(j) ? j : []) {
    links(t);
    if (S.fresh.has(t.id) || S.done.has(t.id)) continue;
    S.fresh.set(t.id, { b: Date.parse(t.createdAt || t.firstPool?.createdAt || "") || Date.now(), n: 0 });
    S.stats.fresh++;
    if (S.fresh.size > 9000) S.fresh.delete(S.fresh.keys().next().value);
  }
}
const links = (t) => heardLinks("solana", t?.id, { y: t?.symbol, n: t?.name, i: t?.icon, m: t?.mcap, b: Date.parse(t?.createdAt || t?.firstPool?.createdAt || "") || 0 }, [t?.twitter, t?.website, t?.telegram]);

/** Jupiter's figures for up to 100 of the waiting coins: who lives goes on to the all-chains robot */
async function look() {
  const now = Date.now();
  for (const [mint, f] of S.fresh) {
    if (now - f.b < LOOKS[f.n]) continue;
    S.wait.set(mint, now);
    if (++f.n >= LOOKS.length) S.fresh.delete(mint);
  }
  const batch = [...S.wait.keys()].slice(0, 100);
  if (!batch.length || (batch.length < 60 && now - (S.at.looked || 0) < 90000)) return;
  S.at.looked = now;
  for (const m of batch) S.wait.delete(m);
  let j;
  try {
    j = await getJson(`${JUP}/search?query=${batch.join(",")}`);
  } catch (e) {
    for (const m of batch) S.wait.set(m, now);
    S.at.looked = now - 65000; // Jupiter is busy: asked again in 25 s
    throw e;
  }
  for (const m of batch) {
    S.done.delete(m);
    S.done.set(m, now);
  }
  while (S.done.size > 40000) S.done.delete(S.done.keys().next().value);
  S.stats.looked += batch.length;
  for (const t of Array.isArray(j) ? j : []) {
    links(t);
    const vol = (num(t.stats24h?.buyVolume) || 0) + (num(t.stats24h?.sellVolume) || 0);
    const curve = Boolean(t.launchpad) && !t.graduatedPool;
    if (vol < 400 || !(num(t.mcap) >= 5000) || !(curve || num(t.liquidity) >= 1000) || t.audit?.isSus) continue;
    S.stats.alive++;
    foundCoin("solana", t.id, "pump");
    wantJup(t.id); // and Jupiter's list reads its figures, so it is listed even off the top lists
  }
}

async function turn() {
  if (S.busy) return;
  S.busy = true;
  try {
    const ease = easeLevel();
    if (ease < 2) {
      const jobs = [];
      if (due("page", ease ? 60000 : 20000)) jobs.push(page());
      if (due("recent", ease ? 60000 : 25000)) jobs.push(newest());
      if (due("look", 10000)) jobs.push(look());
      const done = await Promise.allSettled(jobs);
      for (const d of done) {
        if (d.status !== "rejected") continue;
        S.stats.failed++;
        S.stats.lastError = String(d.reason?.message || d.reason).slice(0, 80);
      }
      S.stats.waiting = S.wait.size;
    }
    beat("pumpfinder");
  } catch (e) {
    beat("pumpfinder", e);
  } finally {
    S.busy = false;
  }
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  clearInterval(S.timer);
  S.busy = false;
  S.timer = setInterval(turn, 5000);
  S.timer.unref?.();
}
export function startPumpFinder() {
  registerRobot({ id: "pumpfinder", name: "pump.fun coin finder", job: "Finds pump.fun's living coins, new and old, that no trending list carries", everyMs: 10000, restart: () => start(true) });
  start(false);
}
