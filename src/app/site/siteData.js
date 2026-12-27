// Coin websites (/site/<name>): every coin launched on CreateCrypto's own launch settings gets a free one-page site made from
// its launch details (name, ticker, logo, description and links in its metadata file) and its real figures. A site's name is
// its ticker in small letters (dogwif); when two coins share a ticker the first launched keeps it and later ones add the start
// of their address (dogwif-7xkp). /site/<address> always works too. Only coins on the site's launch settings get a site.
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { withRpc } from "../api/solanaRpc";
import { addMeta, metaMore, findConfig, poolView, cached, isAddr } from "../api/curveData";
import { badWords } from "../api/socialWords";
import { checkCoins } from "../api/coinSafety";
import { coinInfo } from "../c/coinInfo";

export const slugBase = (sym) => String(sym || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24) || "coin";
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

// Local tests only (no coin has launched yet): COIN_SITE_ANY=1 lets any Solana coin with a name record show a site
const ANY = process.env.COIN_SITE_ANY === "1";

let LIST = { ts: 0, list: [] };
let listJob = null;
// Every coin launched here, oldest first, with its site name. Read again after 2 min, or after 20 s when a coin is asked
// for that the list doesn't have yet (a coin launched a moment ago).
export async function siteCoins(fresh = false) {
  const age = Date.now() - LIST.ts;
  if (LIST.ts && (age < 120_000 && !(fresh && age > 20_000))) return LIST.list;
  if (listJob) return listJob;
  listJob = (async () => {
    try {
      const found = await findConfig();
      if (!found) return LIST.list;
      const configs = found.all?.length ? found.all : [found.address];
      const views = await withRpc(async (connection) => {
        const client = new DynamicBondingCurveClient(connection, "confirmed");
        const lists = await Promise.all(configs.map((c) => client.state.getPoolsByConfig(new PublicKey(c))));
        return addMeta(connection, lists.flat().map((p) => poolView(p, found.account)));
      }, { skip: ["publicnode"] });
      views.sort((a, b) => (a.launchedAt || 0) - (b.launchedAt || 0) || a.mint.localeCompare(b.mint));
      const used = new Set();
      const list = views.map((v) => {
        let slug = slugBase(v.symbol);
        if (used.has(slug)) slug = `${slug}-${v.mint.slice(0, 4).toLowerCase()}`;
        for (let k = 5; used.has(slug) && k <= 12; k++) slug = `${slugBase(v.symbol)}-${v.mint.slice(0, k).toLowerCase()}`;
        used.add(slug);
        return { mint: v.mint, slug, symbol: v.symbol || "", name: v.name || "" };
      });
      LIST = { ts: Date.now(), list };
      return list;
    } catch {
      return LIST.list;
    } finally {
      listJob = null;
    }
  })();
  return listJob;
}

// The site name of one coin (null while it isn't on the list)
export async function slugOf(mint) {
  let list = await siteCoins();
  let hit = list.find((c) => c.mint === mint);
  if (!hit) {
    list = await siteCoins(true);
    hit = list.find((c) => c.mint === mint);
  }
  return hit?.slug || null;
}

const clean = (s) => {
  const t = String(s || "").replace(/\s+\n/g, "\n").trim();
  return t && !badWords(t) ? t : "";
};

// Everything a coin's site shows. null = not a coin launched here.
export async function siteFor(key) {
  const k = String(key || "").trim();
  if (!k || (!isAddr(k) && !SLUG_RE.test(k.toLowerCase()))) return null;
  let list = await siteCoins();
  let hit = isAddr(k) ? list.find((c) => c.mint === k) : list.find((c) => c.slug === k.toLowerCase());
  if (!hit && isAddr(k)) hit = (await siteCoins(true)).find((c) => c.mint === k);
  const mint = hit?.mint || (isAddr(k) ? k : null);
  if (!mint) return null;

  // the price and the scam check don't wait for the coin's own record: all three are asked at once
  const liveJob = coinInfo(mint).catch(() => null);
  const safeJob = checkCoins([{ mint }]).then((r) => r?.[mint] || null).catch(() => null);
  const found = await findConfig().catch(() => null);
  const view = await cached(`site:v:${mint}`, 15_000, () =>
    withRpc(async (connection) => {
      let v = null;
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
  return {
    mint,
    slug: hit?.slug || (view.test ? slugBase(symbol) : null),
    name,
    symbol,
    image: view.image || "",
    description: clean(more.description) || `${name} ($${symbol}), launched on CreateCrypto.`,
    website: /createcrypto\.in\/site\//i.test(more.website || "") ? "" : more.website || "",
    twitter: more.twitter || "",
    telegram: more.telegram || "",
    creator: view.creator || null,
    graduated: Boolean(view.graduated),
    progress: Number.isFinite(view.progress) ? view.progress : null,
    solRaised: view.solRaised ?? null,
    solToGraduate: view.solToGraduate ?? null,
    priceUsd: live?.priceUsd > 0 ? live.priceUsd : null,
    mcapUsd: live?.mcapUsd > 0 ? live.mcapUsd : null,
    change24: live?.change24 ?? null,
    // the site's scam check: a coin that fails it is hidden on CreateCrypto, and its site says so with no Buy button
    hiddenWhy: safe && safe.ok === false ? safe.why || "it failed CreateCrypto's safety check" : null,
    test: Boolean(view.test),
  };
}
