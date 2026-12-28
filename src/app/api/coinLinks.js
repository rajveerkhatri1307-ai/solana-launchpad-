// Coin links store: each coin's own website, X and Telegram, shown as small icons under its name in the coin tables (pump.fun style).
// Heard from the lists the server already reads (heardLinks in socialInbox.js: pump.fun's coin search, Jupiter's token records,
// DexScreener's pairs) and, for a Solana coin on a visitor's screen that no list gave links for, read from the coin's own metadata
// file (the same twitter / telegram / website fields pump.fun shows). Only addresses of the right kind are kept: X links on x.com /
// twitter.com, Telegram on t.me, a website on a public https address that isn't a launchpad, explorer or social page.
// /api/coin-links answers a screen of coins at once. Nothing is guessed; a coin with none shows no icons.
import fs from "fs";
import os from "os";
import path from "path";
import { metaUris, metaJson } from "./logoLookup";

const S = (globalThis.__prLinks ||= { m: new Map(), want: new Set(), busy: false, loaded: false, dirty: false, stats: { heard: 0, meta: 0, metaHit: 0 } });
const FILE = path.join(os.tmpdir(), "createcrypto-coin-links-v1.json");
const MAX = 40000;
const MISS_TTL = 6 * 3600e3;
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const linkKey = (a) => {
  const s = String(a || "").trim();
  return SOL.test(s) ? s : s.toLowerCase();
};

const NOT_SITE = /(^|\.)(pump\.fun|dexscreener\.com|geckoterminal\.com|birdeye\.so|solscan\.io|etherscan\.io|bscscan\.com|basescan\.org|jup\.ag|raydium\.io|meteora\.ag|letsbonk\.fun|bonk\.fun|four\.meme|moonshot\.money|gmgn\.ai|photon-sol\.tinyastro\.io|axiom\.trade|x\.com|twitter\.com|t\.me|telegram\.me|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|discord\.gg|discord\.com|reddit\.com|linktr\.ee|ipfs\.io|localhost)$/i;

function url(s) {
  try {
    const u = new URL(String(s).trim());
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
    if (!/\.[a-z]{2,}$/i.test(u.hostname) || /^[\d.]+$/.test(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}
// one link → ["x" | "t" | "w", clean https address] or null
export function classify(raw) {
  let s = String(raw || "").trim();
  if (!s || s.length > 300) return null;
  if (!/^https?:\/\//i.test(s) && /^(www\.)?(x\.com|twitter\.com|t\.me|telegram\.me)\//i.test(s)) s = "https://" + s;
  const u = url(s);
  if (!u) return null;
  const h = u.hostname.replace(/^(www|mobile)\./i, "").toLowerCase();
  const p = u.pathname.replace(/\/+$/, "");
  if (h === "x.com" || h === "twitter.com") return p.length > 1 ? ["x", `https://x.com${p}`] : null;
  if (h === "t.me" || h === "telegram.me") return p.length > 1 ? ["t", `https://t.me${p}`] : null;
  if (NOT_SITE.test(h)) return null;
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
  return ["w", `https://${u.hostname}${p}${u.search}`.slice(0, 200)];
}
function handleTo(kind, v) {
  const s = String(v || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{2,32}$/.test(s)) return null;
  return kind === "x" ? `https://x.com/${s}` : `https://t.me/${s}`;
}

function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [k, v] of j) if (!S.m.has(k)) S.m.set(k, v);
  } catch {}
}
let saveTimer = null;
function save() {
  S.dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!S.dirty) return;
    S.dirty = false;
    try {
      const keep = [...S.m].filter(([, v]) => v.w || v.x || v.t).slice(-25000);
      fs.writeFileSync(FILE, JSON.stringify(keep));
    } catch {}
  }, 180000);
}

function put(key, found, from) {
  load();
  const k = linkKey(key);
  if (!k || k.length > 120) return;
  const old = S.m.get(k);
  const next = { w: found.w || old?.w || "", x: found.x || old?.x || "", t: found.t || old?.t || "", at: Date.now(), f: from };
  if (old && old.w === next.w && old.x === next.x && old.t === next.t && old.f !== "miss") return void (old.at = next.at);
  S.m.delete(k);
  S.m.set(k, next);
  if (S.m.size > MAX) S.m.delete(S.m.keys().next().value);
  save();
}
/** links of a coin as any list gives them: an array of addresses (any order) */
export function noteLinks(chain, addr, links) {
  if (!addr) return;
  const found = {};
  for (const l of links || []) {
    const c = classify(l);
    if (c && !found[c[0]]) found[c[0]] = c[1];
  }
  if (!found.w && !found.x && !found.t) return;
  S.stats.heard++;
  put(addr, found, "list");
}

function fromJson(j) {
  const ext = j?.extensions || {};
  const pick = (...v) => v.find((x) => typeof x === "string" && x.trim());
  const found = {};
  const xs = pick(j?.twitter, ext.twitter, j?.x);
  const ts = pick(j?.telegram, ext.telegram);
  const ws = pick(j?.website, ext.website, j?.external_url);
  for (const [kind, v] of [["x", xs], ["t", ts], ["w", ws]]) {
    if (!v) continue;
    const c = classify(v) || (kind !== "w" ? [kind, handleTo(kind, v)] : null);
    if (c && c[1] && c[0] === kind) found[kind] = c[1];
  }
  return found;
}
async function work() {
  if (S.busy || !S.want.size) return;
  S.busy = true;
  try {
    const batch = [...S.want].slice(0, 20);
    batch.forEach((m) => S.want.delete(m));
    const uris = await metaUris(batch).catch(() => ({}));
    await Promise.all(
      batch.map(async (m) => {
        S.stats.meta++;
        const j = uris[m] ? await metaJson(uris[m]).catch(() => null) : null;
        const f = j ? fromJson(j) : {};
        if (f.w || f.x || f.t) {
          S.stats.metaHit++;
          put(m, f, "meta");
        } else put(m, {}, "miss");
      })
    );
  } finally {
    S.busy = false;
  }
}
if (!globalThis.__prLinksTimer) globalThis.__prLinksTimer = setInterval(() => work().catch(() => {}), 1500);

/** key -> [website, x, telegram] for the coins asked ("" = none); Solana coins never read are queued for their metadata */
export function linksOf(keys) {
  load();
  const out = {};
  for (const raw of keys) {
    const k = linkKey(raw);
    const v = S.m.get(k);
    if (v && (v.w || v.x || v.t)) out[k] = [v.w, v.x, v.t];
    else if (v && Date.now() - v.at < MISS_TTL) out[k] = ["", "", ""];
    else if (SOL.test(k) && S.want.size < 400) S.want.add(k);
  }
  return out;
}
export const linkStats = () => ({ coins: S.m.size, withLinks: [...S.m.values()].filter((v) => v.w || v.x || v.t).length, waiting: S.want.size, ...S.stats });
