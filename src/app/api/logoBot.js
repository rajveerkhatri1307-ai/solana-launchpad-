// Logo robot: keeps a small copy of every coin's logo ready, so logos appear with the table instead of
// trickling in from dozens of slow image hosts and IPFS gateways.
//
//   - Every coin list the server serves tells it where each coin's logo is (noteLogos): pump.fun,
//     DexScreener, GeckoTerminal, Jupiter, CoinGecko. The address always comes from those sources, never
//     from a visitor's browser, so nobody can plant another picture on a coin.
//   - It downloads the logos of the top rows ahead of time, and any logo a visitor's screen asks for first,
//     six at a time (IPFS pictures from several gateways at once), and keeps each as a 96 px WebP.
//   - A Solana coin no list has a logo for: its own on-chain metadata (logoLookup.js).
//   - /api/logo-batch hands a whole screen of logos to the browser in one small answer; the browser keeps
//     them for the next visits (logoStore.js).
//   - The copies survive restarts (temp file), so a deploy never blanks them.
// A logo that can't be downloaded is tried again later (10 min, doubling to 6 h) and the coin shows its
// letters meanwhile. Status: /api/logo-bot, card on /admin.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getLogo, logoHostStats } from "./logoCache";
import { chainLogos, gtLogos } from "./logoLookup";
import { gtNetworkOf } from "../chains";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { jupIcons } from "./launchFiles";

const FILE = path.join(os.tmpdir(), "createcrypto-logos-v1.json");
const MAX_URLS = 30000;
const MAX_LOGOS = 7000; // about 4 KB each
const SAVE_LOGOS = 4000;
const PARALLEL = 10; // downloads wait on slow IPFS gateways (4-6 s a picture), not on this server
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const S = (globalThis.__prLogoBot ||= {
  started: false,
  loaded: false,
  urls: new Map(), // key -> image address from a coin list
  img: new Map(), // key -> { d: "data:image/webp;base64,…", u: address it came from, at }
  queue: new Map(), // key -> priority (2 = on a visitor's screen now, 1 = top of a list)
  where: new Map(), // key -> { net, addr }: another chain's coin that came with no picture (looked up on GeckoTerminal)
  unknownX: new Map(), // GeckoTerminal network -> Set of keys to look up
  fails: new Map(), // key -> { n, until, tried: [addresses that didn't work] }
  busy: 0,
  unknown: new Set(), // Solana coins no list has a logo for: read from the chain in batches
  stats: { startedAt: 0, made: 0, failed: 0, fromChain: 0, asked: 0, ready: 0, lastMadeAt: 0, savedAt: 0 },
});

/** One key per coin: a Solana mint as it is, any other address or id in lowercase */
export const logoKey = (addr) => {
  const a = String(addr || "").trim();
  return SOL.test(a) ? a : a.toLowerCase();
};
const validKey = (k) => /^[A-Za-z0-9:._-]{2,120}$/.test(k);

const resting = (key) => Date.now() < (S.fails.get(key)?.until || 0);

function enqueue(key, prio) {
  if (resting(key)) return;
  if ((S.queue.get(key) || 0) >= prio) return;
  S.queue.set(key, prio);
  if (S.queue.size > 5000) S.queue.delete(S.queue.keys().next().value);
  pump();
}

/** Called with every coin list the server serves. `top`: how many of its first rows to get ready now. */
export function noteLogos(coins, top = 80) {
  if (!S.started) return;
  let i = 0;
  for (const c of coins || []) {
    const key = logoKey(c?.baseToken?.address);
    const u = String(c?.info?.imageUrl || "");
    if (!validKey(key)) continue;
    i++;
    if (/^(https?|ipfs):\/\//.test(u) && u.length < 600) {
      const f = S.fails.get(key);
      // Lists give different addresses for one coin (IPFS, DexScreener's copy…): the first is kept while it
      // works; once it has failed, an address not tried yet gets its chance at once
      if (!S.urls.has(key) || (f && !f.tried.includes(u))) {
        S.urls.set(key, u);
        if (f) f.until = 0;
      }
      if (i <= top && !S.img.has(key)) enqueue(key, 1);
    } else if (i <= top && SOL.test(key) && !S.img.has(key) && !S.urls.has(key) && !resting(key)) S.unknown.add(key);
    else if (!SOL.test(key) && !S.urls.has(key)) {
      const net = gtNetworkOf(c?.chainId);
      if (net) {
        S.where.set(key, { net, addr: String(c.baseToken.address) });
        if (S.where.size > 20000) S.where.delete(S.where.keys().next().value);
        if (i <= top && !S.img.has(key) && !resting(key)) wantX(key);
      }
    }
  }
  while (S.urls.size > MAX_URLS) S.urls.delete(S.urls.keys().next().value);
  if (S.unknown.size) lookupSoon();
}

function wantX(key) {
  const w = S.where.get(key);
  if (!w) return false;
  if (!S.unknownX.has(w.net)) S.unknownX.set(w.net, new Set());
  S.unknownX.get(w.net).add(key);
  lookupXSoon();
  return true;
}
// one GeckoTerminal call at a time, at most one every 4 s (the gate gives this background work only what charts leave)
let xTimer = null;
function lookupXSoon(delay = 400) {
  if (xTimer) return;
  xTimer = setTimeout(async () => {
    xTimer = null;
    const [net, keys] = [...S.unknownX.entries()].sort((a, b) => b[1].size - a[1].size)[0] || [];
    if (!net) return;
    const batch = [...keys].slice(0, 30);
    const { status, found } = await gtLogos(net, batch.map((k) => S.where.get(k)?.addr).filter(Boolean));
    if (status === "ok") {
      batch.forEach((k) => keys.delete(k));
      if (!keys.size) S.unknownX.delete(net);
      for (const k of batch) {
        const u = found[k];
        if (u) {
          S.urls.set(k, u);
          S.stats.fromGt = (S.stats.fromGt || 0) + 1;
          enqueue(k, 2);
        } else fail(k);
      }
    }
    if (S.unknownX.size) lookupXSoon(status === "busy" ? 20000 : 4000);
  }, delay);
  if (xTimer.unref) xTimer.unref();
}

let lookupTimer = null;
function lookupSoon() {
  if (lookupTimer) return;
  lookupTimer = setTimeout(async () => {
    lookupTimer = null;
    const batch = [...S.unknown].slice(0, 100);
    batch.forEach((m) => S.unknown.delete(m));
    const found = await chainLogos(batch).catch(() => ({}));
    for (const m of batch) {
      if (found[m]) {
        S.urls.set(m, found[m]);
        S.stats.fromChain++;
        enqueue(m, 2);
      } else fail(m);
    }
    if (S.unknown.size) lookupSoon();
  }, 700);
  if (lookupTimer.unref) lookupTimer.unref();
}

function fail(key, url = "") {
  const f = S.fails.get(key);
  const n = (f?.n || 0) + 1;
  const tried = [...new Set([...(f?.tried || []), url].filter(Boolean))].slice(-6);
  S.fails.delete(key);
  // the first miss is tried again in 45 s: a brand-new coin's picture is often not on the gateways yet
  S.fails.set(key, { n, tried, until: Date.now() + (n === 1 ? 45000 : Math.min(6 * 3600000, 10 * 60000 * 2 ** (n - 2))) });
  if (S.fails.size > 8000) S.fails.delete(S.fails.keys().next().value);
}

// a Solana coin whose picture couldn't be downloaded (its address sits on a gateway that refuses this server):
// Jupiter's own copy of the logo, once per address
async function tryJupiter(key) {
  const f = S.fails.get(key);
  const u = (await jupIcons([key]).catch(() => ({})))[key];
  if (!u || f?.tried?.includes(u) || S.urls.get(key) === u) return;
  S.urls.set(key, u);
  if (f) f.until = 0;
  S.stats.fromJup = (S.stats.fromJup || 0) + 1;
  enqueue(key, 2);
}

function pump() {
  while (S.busy < (easeLevel() ? 2 : PARALLEL) && S.queue.size) {
    let key = null;
    for (const [k, p] of S.queue) {
      if (p === 2) {
        key = k;
        break;
      }
      key ??= k;
    }
    S.queue.delete(key);
    const url = S.urls.get(key) || "";
    if (S.img.get(key) && (!url || S.img.get(key).u === url)) continue;
    if (!url && !SOL.test(key)) continue;
    S.busy++;
    getLogo(url, SOL.test(key) ? key : "", 20000)
      .then((img) => {
        if (!img) {
          S.stats.failed++;
          fail(key, url);
          if (SOL.test(key)) tryJupiter(key);
          return;
        }
        S.fails.delete(key);
        S.img.delete(key);
        S.img.set(key, { d: `data:${img.type};base64,${img.body.toString("base64")}`, u: url, at: Date.now() });
        S.stats.made++;
        S.stats.lastMadeAt = Date.now();
        while (S.img.size > MAX_LOGOS) S.img.delete(S.img.keys().next().value);
      })
      .catch(() => fail(key, url))
      .finally(() => {
        S.busy--;
        beat("logos");
        pump();
      });
  }
}

function refreshLogo(key, hit) {
  hit.at = Date.now();
  if (S.urls.has(key) && S.urls.get(key) !== hit.u) enqueue(key, 1);
}

/** A screen of logos: { logos: { key: dataUrl }, soon: [keys being fetched now] } */
export function logosFor(keys) {
  const logos = {};
  const soon = [];
  for (const raw of keys) {
    const key = logoKey(raw);
    if (!validKey(key)) continue;
    S.stats.asked++;
    const hit = S.img.get(key);
    if (hit) {
      logos[key] = hit.d;
      S.stats.ready++;
      // most recently shown logos are kept longest
      S.img.delete(key);
      S.img.set(key, hit);
      // a changed logo is picked up within a day
      if (Date.now() - hit.at > 864e5) refreshLogo(key, hit);
      continue;
    }
    if (resting(key)) continue;
    if (S.urls.has(key)) enqueue(key, 2);
    else if (SOL.test(key)) {
      S.unknown.add(key);
      lookupSoon();
    } else if (!wantX(key)) continue;
    soon.push(key);
  }
  return { logos, soon };
}

/** True when the robot tried this coin's logo and found none it could use (it rests before trying again). */
export const logoGone = (addr) => resting(logoKey(addr));

/** How many times in a row the robot failed to get this coin's logo. */
export const logoMisses = (addr) => S.fails.get(logoKey(addr))?.n || 0;

/** The small copy of one coin's logo if the robot holds it (and it is fetched when it doesn't). */
export function logoNow(addr) {
  const key = logoKey(addr);
  const hit = S.img.get(key);
  if (hit) return hit.d;
  if (validKey(key) && !resting(key)) {
    if (S.urls.has(key)) enqueue(key, 2);
    else if (SOL.test(key)) {
      S.unknown.add(key);
      lookupSoon();
    } else wantX(key);
  }
  return null;
}

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [k, u, d, at] of Array.isArray(j?.logos) ? j.logos : []) {
      if (!validKey(k) || !/^data:image\/(webp|png|jpeg|gif);base64,/.test(d)) continue;
      S.img.set(k, { d, u, at });
      if (u && !S.urls.has(k)) S.urls.set(k, u);
    }
  } catch {}
}

function save() {
  if (S.stats.lastMadeAt <= S.stats.savedAt) return;
  S.stats.savedAt = Date.now();
  const logos = [...S.img].slice(-SAVE_LOGOS).map(([k, v]) => [k, v.u, v.d, v.at]);
  fs.promises.writeFile(FILE, JSON.stringify({ ts: Date.now(), logos })).catch(() => {});
}

export function startLogoBot() {
  if (S.started) return;
  S.started = true;
  S.stats.startedAt = Date.now();
  load();
  const t = setInterval(() => {
    save();
    pump();
    beat("logos");
  }, 4 * 60000);
  if (t.unref) t.unref();
  registerRobot({ id: "logos", name: "Logo robot", job: "Keeps a small copy of every coin's logo ready", everyMs: 4 * 60000 });
  onMemoryShort("logos", () => {
    while (S.img.size > 1500) S.img.delete(S.img.keys().next().value);
  });
}

export function logoBotStatus() {
  const bytes = [...S.img.values()].slice(-300).reduce((s, v) => s + v.d.length, 0);
  return {
    running: S.started,
    startedAt: S.stats.startedAt ? new Date(S.stats.startedAt).toISOString() : null,
    logosReady: S.img.size,
    knownAddresses: S.urls.size,
    waiting: S.queue.size,
    downloadingNow: S.busy,
    noLogoFound: [...S.fails.values()].filter((f) => Date.now() < f.until).length,
    averageKB: S.img.size ? Math.round((bytes / Math.min(300, S.img.size) / 1024) * 10) / 10 : 0,
    askedByVisitors: S.stats.asked,
    readyAtOnce: S.stats.asked ? Math.round((S.stats.ready / S.stats.asked) * 1000) / 10 : null, // % of logos asked for that were ready
    made: S.stats.made,
    failed: S.stats.failed,
    fromOnChainMetadata: S.stats.fromChain,
    otherChainsFromGeckoTerminal: S.stats.fromGt || 0,
    fromJupiter: S.stats.fromJup || 0,
    otherChainsWaiting: [...S.unknownX.values()].reduce((n, x) => n + x.size, 0),
    sources: logoHostStats(),
  };
}
