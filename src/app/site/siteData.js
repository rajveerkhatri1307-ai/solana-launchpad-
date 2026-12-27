// Coin websites (createcrypto.in/<name>, also /site/<name>): every coin launched on CreateCrypto's own launch settings gets a
// free one-page site made from its launch details (name, ticker, logo, description and links in its metadata file) and its real
// figures. A site's name is its ticker in small letters (dogwif); when two coins share a ticker the first launched keeps it and
// later ones add the start of their address (dogwif-7xkp), and so does a ticker that is one of the site's own addresses
// (RESERVED). /site/<address> always works too. Only coins on the site's launch settings get a site, plus "example": a real
// coin's logo, description and live figures shown as an example of what every launched coin gets.
import { PublicKey } from "@solana/web3.js";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { withRpc } from "../api/solanaRpc";
import { addMeta, metaMore, findConfig, poolView, cached, isAddr } from "../api/curveData";
import { badWords } from "../api/socialWords";
import { checkCoins } from "../api/coinSafety";
import { coinInfo } from "../c/coinInfo";

export const slugBase = (sym) => String(sym || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24) || "coin";
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

// Names a coin's site never takes: the site's own pages and folders (a new top-level page needs its name here), and words people
// might type for the main site. A coin with such a ticker gets the start of its address added (admin-7xkp).
export const RESERVED = new Set(
  ("admin launchpad mint-ages site c api example home hub lab logo social tools analyst xkit trade futures options spot " +
    "community portfolio market markets create launch coin coins token tokens wallet my pro search news help about faq terms " +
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
      const taken = (x) => used.has(x) || RESERVED.has(x);
      const list = views.map((v) => {
        let slug = slugBase(v.symbol);
        if (taken(slug)) slug = `${slug}-${v.mint.slice(0, 4).toLowerCase()}`;
        for (let k = 5; taken(slug) && k <= 12; k++) slug = `${slugBase(v.symbol)}-${v.mint.slice(0, k).toLowerCase()}`;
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
  const example = k.toLowerCase() === "example";
  let hit = null;
  if (!example) {
    const list = await siteCoins();
    hit = isAddr(k) ? list.find((c) => c.mint === k) : list.find((c) => c.slug === k.toLowerCase());
    if (!hit && isAddr(k)) hit = (await siteCoins(true)).find((c) => c.mint === k);
  }
  const mint = example ? EXAMPLE_MINT : hit?.mint || (isAddr(k) ? k : null);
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
  return {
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
    priceUsd: live?.priceUsd > 0 ? live.priceUsd : null,
    mcapUsd: live?.mcapUsd > 0 ? live.mcapUsd : null,
    change24: live?.change24 ?? null,
    // the site's scam check: a coin that fails it is hidden on CreateCrypto, and its site says so with no Buy button
    hiddenWhy: safe && safe.ok === false ? safe.why || "it failed CreateCrypto's safety check" : null,
    test: Boolean(view.test),
    example,
  };
}
