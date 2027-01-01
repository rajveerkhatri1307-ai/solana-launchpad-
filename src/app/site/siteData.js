// Coin websites (createcrypto.in/<name>, also /site/<name>): every coin launched on CreateCrypto's own launch settings gets a
// free one-page site made from its launch details (name, ticker, logo, description and links in its metadata file) and its real
// figures. A site's name is its ticker in small letters (dogwif); when two coins share a ticker the first launched keeps it and
// later ones add the start of their address (dogwif-7xkp), and so does a ticker that is one of the site's own addresses
// (RESERVED). /site/<address> always works too. Only coins on the site's launch settings get a site, plus "example": a real
// coin's logo, description and live figures shown as an example of what every launched coin gets.
import fs from "fs";
import os from "os";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { withRpc } from "../api/solanaRpc";
import { addMeta, metaMore, findConfig, poolView, cached, isAddr } from "../api/curveData";
import { badWords } from "../api/socialWords";
import { checkCoins } from "../api/coinSafety";
import { coinInfo } from "../c/coinInfo";
import { checkSite } from "./siteCheck";

export const slugBase = (sym) => String(sym || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24) || "coin";
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

// Names a coin's site never takes: the site's own pages and folders (a new top-level page needs its name here), and words people
// might type for the main site. A coin with such a ticker gets the start of its address added (admin-7xkp).
export const RESERVED = new Set(
  ("admin launchpad mint-ages site c api example home hub lab logo social tools analyst xkit trade futures options spot " +
    "community portfolio market markets create launch coin coins token tokens wallet my pro search news help about faq terms risk " +
    "privacy contact login signup app www mail blog docs status robots sitemap manifest favicon icon static public assets images " +
    "index null undefined createcrypto").split(" ")
);

// The coin the example site shows (createcrypto.in/example): COIN_SITE_EXAMPLE, else Peanut the Squirrel, a well-known Solana
// coin with a logo, a description and live trading. Shown as an example, never as that coin's official site.
const EXAMPLE_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(process.env.COIN_SITE_EXAMPLE || "")
  ? process.env.COIN_SITE_EXAMPLE
  : "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump";

// Local tests only (no coin has launched yet): COIN_SITE_ANY=1 lets any Solana coin with a name record show a site
const ANY = process.env.COIN_SITE_ANY === "1";

// The coin-site registry: every launched coin's site name, given once and kept for ever (a name never changes), saved in a
// temp file so restarts and deploys keep it. Built to stay light with lakhs of coins: a coin is looked up on its own (its pool
// on-chain, its ticker from its name record), never by re-reading every coin. New coins join when their creator's launch form
// asks for the site name (seconds after launch), when their address is opened, or in the sweep: every 10 min (slower as the
// list grows) the addresses of all pools on the launch settings are read, 32 bytes each, and only the new ones are looked at.
const FILE = path.join(os.tmpdir(), "createcrypto-coin-sites-v1.json");
const DBC = new PublicKey("dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN");
const POOL_CONFIG_AT = 72; // pool account: 8-byte tag + 64-byte volatility tracker, then the launch settings' address
const POOL_MINT_AT = 136; // ... then the creator, then the coin's address
const META_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const R = (globalThis.__prSites ||= { bySlug: new Map(), byMint: new Map(), loaded: false, dirty: false, sweepAt: 0, sweeping: null, miss: new Map(), saveTimer: null });

function load() {
  if (R.loaded) return;
  R.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [mint, slug] of j.list || []) {
      if (!isAddr(mint) || !SLUG_RE.test(slug) || R.byMint.has(mint) || R.bySlug.has(slug)) continue;
      R.byMint.set(mint, slug);
      R.bySlug.set(slug, mint);
    }
    R.sweepAt = Number(j.sweepAt) || 0;
  } catch {}
}
function save() {
  R.dirty = true;
  if (R.saveTimer) return;
  R.saveTimer = setTimeout(() => {
    R.saveTimer = null;
    if (!R.dirty) return;
    R.dirty = false;
    try {
      const tmp = `${FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, sweepAt: R.sweepAt, list: [...R.byMint] }));
      fs.renameSync(tmp, FILE);
    } catch {}
  }, 15_000);
  R.saveTimer.unref?.();
}

// Give a coin its site name: its ticker, else the ticker with the start of its address when that is taken or reserved
function register(mint, symbol) {
  load();
  const had = R.byMint.get(mint);
  if (had) return had;
  const base = slugBase(symbol);
  let slug = base;
  const taken = (x) => R.bySlug.has(x) || RESERVED.has(x);
  for (let k = 4; taken(slug) && k <= 44; k++) slug = `${base}-${mint.slice(0, k).toLowerCase()}`;
  if (taken(slug)) return null;
  R.byMint.set(mint, slug);
  R.bySlug.set(slug, mint);
  save();
  return slug;
}

// Tickers from the coins' name records, 100 per call (only the on-chain record: no metadata file is fetched here)
async function tickersOf(connection, mints) {
  const out = new Map();
  for (let i = 0; i < mints.length; i += 100) {
    const part = mints.slice(i, i + 100);
    const pdas = part.map((m) => PublicKey.findProgramAddressSync([Buffer.from("metadata"), META_PROGRAM.toBuffer(), new PublicKey(m).toBuffer()], META_PROGRAM)[0]);
    const accs = await connection.getMultipleAccountsInfo(pdas).catch(() => []);
    part.forEach((m, k) => {
      const d = accs?.[k]?.data;
      if (!d || d.length < 75) return;
      try {
        const nameLen = d.readUInt32LE(65);
        const at = 69 + nameLen;
        const symLen = d.readUInt32LE(at);
        const symbol = d.subarray(at + 4, at + 4 + Math.min(symLen, 16)).toString("utf8").replace(/\0/g, "").trim();
        out.set(m, symbol);
      } catch {}
    });
  }
  return out;
}

// One coin, looked up on its own: is it a pool on the launch settings? Unknown addresses are remembered for 2 min.
async function lookUp(mint) {
  const miss = R.miss.get(mint);
  if (miss && Date.now() - miss < 120_000) return null;
  const found = await findConfig().catch(() => null);
  if (!found) return null;
  const configs = new Set([found.address, ...(found.all || [])].map(String));
  const slug = await withRpc(async (connection) => {
    const client = new DynamicBondingCurveClient(connection, "confirmed");
    const pool = await client.state.getPoolByBaseMint(new PublicKey(mint)).catch(() => null);
    const cfg = pool && String((pool.account?.poolState || pool.account || pool).config || "");
    if (!pool || !configs.has(cfg)) return null;
    const t = await tickersOf(connection, [mint]);
    return register(mint, t.get(mint) || "");
  }, { skip: ["publicnode"] }).catch(() => null);
  if (!slug) {
    R.miss.set(mint, Date.now());
    if (R.miss.size > 5000) R.miss.clear();
  }
  return slug;
}

// The safety net: coins launched without the launch form (other apps on the same settings) join here
export async function sweepSites() {
  load();
  const every = Math.max(10, Math.ceil(R.byMint.size / 2000)) * 60_000; // 10 min, 50 min at 100,000 coins
  if (R.sweeping || Date.now() - R.sweepAt < every) return R.sweeping;
  R.sweeping = (async () => {
    try {
      const found = await findConfig().catch(() => null);
      if (!found) return;
      const configs = found.all?.length ? found.all : [found.address];
      await withRpc(async (connection) => {
        const fresh = [];
        for (const c of configs) {
          const accs = await connection.getProgramAccounts(DBC, {
            commitment: "confirmed",
            filters: [{ memcmp: { offset: POOL_CONFIG_AT, bytes: String(c) } }],
            dataSlice: { offset: POOL_MINT_AT, length: 32 },
          });
          for (const a of accs) {
            const mint = new PublicKey(a.account.data).toBase58();
            if (!R.byMint.has(mint)) fresh.push(mint);
          }
        }
        // 2,000 new coins per sweep at most (20 calls); the rest wait for the next one
        const batch = [...new Set(fresh)].sort().slice(0, 2000);
        const tickers = await tickersOf(connection, batch);
        for (const m of batch) register(m, tickers.get(m) || "");
      }, { skip: ["publicnode"] });
      R.sweepAt = Date.now();
      save();
    } catch {
    } finally {
      R.sweeping = null;
    }
  })();
  return R.sweeping;
}

// The site name of one coin (null when it isn't a coin launched here)
export async function slugOf(mint) {
  load();
  return R.byMint.get(mint) || (isAddr(mint) ? lookUp(mint) : null);
}

// The coin behind a site name. A name nobody has yet costs nothing (no chain read); the sweep runs in the background.
function mintOfSlug(slug) {
  load();
  const m = R.bySlug.get(slug);
  if (!m) sweepSites().catch(() => {});
  return m || null;
}

export function siteStats() {
  load();
  return { coins: R.byMint.size, lastSweep: R.sweepAt || null };
}

const clean = (s) => {
  const t = String(s || "").replace(/\s+\n/g, "\n").trim();
  return t && !badWords(t) ? t : "";
};

// Everything a coin's site shows. null = not a coin launched here.
export async function siteFor(key) {
  const k = String(key || "").trim();
  if (!k || (!isAddr(k) && !SLUG_RE.test(k.toLowerCase()))) return null;
  const example = k.toLowerCase() === "example";
  let hit = null;
  if (!example) {
    if (isAddr(k)) {
      const slug = await slugOf(k);
      if (slug) hit = { mint: k, slug };
    } else {
      const m = mintOfSlug(k.toLowerCase());
      if (m) hit = { mint: m, slug: k.toLowerCase() };
    }
  }
  const mint = example ? EXAMPLE_MINT : hit?.mint || (isAddr(k) && ANY ? k : null);
  if (!mint) return null;

  // the price and the scam check don't wait for the coin's own record: all three are asked at once
  const liveJob = coinInfo(mint).catch(() => null);
  const safeJob = checkCoins([{ mint }]).then((r) => r?.[mint] || null).catch(() => null);
  const found = await findConfig().catch(() => null);
  const view = await cached(`site:v:${example ? "ex:" : ""}${mint}`, 15_000, () =>
    withRpc(async (connection) => {
      let v = null;
      if (example) return (await addMeta(connection, [{ mint, test: true }]))[0];
      if (found) {
        const client = new DynamicBondingCurveClient(connection, "confirmed");
        const pool = await client.state.getPoolByBaseMint(new PublicKey(mint)).catch(() => null);
        if (pool) {
          const pv = poolView(pool, found.account);
          if (pv.config === found.address || (found.all || []).includes(pv.config)) v = pv;
        }
      }
      if (!v && ANY) v = { mint, test: true };
      if (!v) return null;
      const [m] = await addMeta(connection, [v]);
      return m;
    }, { skip: ["publicnode"] })
  ).catch(() => null);
  if (!view?.symbol) return null;

  const more = metaMore(mint) || {};
  const [live, safe] = await Promise.all([liveJob, safeJob]);
  const name = String(view.name || view.symbol).slice(0, 40);
  const symbol = String(view.symbol).slice(0, 12);
  // the content check (siteCheck.js): sexual, hateful or violent coins launch but get no website
  const check = example ? { v: "ok" } : await checkSite({ mint, name, symbol, description: String(more.description || ""), image: view.image || "" }).catch(() => ({ v: "wait" }));
  return {
    check: { v: check.v, why: check.why || "" },
    mint,
    slug: example ? "example" : hit?.slug || (view.test ? slugBase(symbol) : null),
    name,
    symbol,
    image: view.image || "",
    description: clean(more.description) || (view.test ? `${name} ($${symbol}) on Solana.` : `${name} ($${symbol}), launched on CreateCrypto.`),
    website: /createcrypto\.in\/site\//i.test(more.website || "") ? "" : more.website || "",
    twitter: more.twitter || "",
    telegram: more.telegram || "",
    creator: view.creator || null,
    graduated: Boolean(view.graduated),
    progress: Number.isFinite(view.progress) ? view.progress : null,
    solRaised: view.solRaised ?? null,
    solToGraduate: view.solToGraduate ?? null,
    pool: view.pool || null,
    baseVault: view.baseVault || null,
    dammPool: view.dammPool || null,
    split: view.split || null,
    supply: view.supply || 1e9,
    launchedAt: view.launchedAt || null,
    priceUsd: live?.priceUsd > 0 ? live.priceUsd : null,
    mcapUsd: live?.mcapUsd > 0 ? live.mcapUsd : null,
    change24: live?.change24 ?? null,
    // the site's scam check: a coin that fails it is hidden on CreateCrypto, and its site says so with no Buy button
    hiddenWhy: safe && safe.ok === false ? safe.why || "it failed CreateCrypto's safety check" : null,
    test: Boolean(view.test),
    example,
  };
}
