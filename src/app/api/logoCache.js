// Coin logos, small: sources often send 200-500 KB originals for a picture shown at 20-48 px. Each is
// redrawn as a 96 px WebP (about 3 KB) and kept in memory (on globalThis, so every route shares it).
// The pictures come from addresses in coins' own metadata, so they are only fetched from public internet
// addresses (publicFetch.js) and always redrawn: the original file is never passed on (an SVG could carry
// a script that would run as this site).
import { publicFetch, bytesOf } from "./publicFetch";
import { launchImageBytes } from "./launchFiles";

const SIZE = 96;
const CACHE_MAX = 3000;
// coin websites' animated video draws the logo big: 512 px copies, few of them (BIG_MAX), kept apart
export const BIG = 512;
const BIG_MAX = 200;
const MAX_BYTES = 8 * 1024 * 1024;
const G = globalThis;
G.__prLogoCache = G.__prLogoCache || new Map(); // key -> { body, type } | { miss: t }
G.__prLogoInflight = G.__prLogoInflight || new Map();
G.__prLogoBig = G.__prLogoBig || new Map();
const CACHE = G.__prLogoCache;
const INFLIGHT = G.__prLogoInflight;
// a first miss is asked again in 45 s (IPFS gateways often answer a brand-new file late), later ones in 10 min
const MISS_TTL = 10 * 60 * 1000;
const MISS_FIRST = 45 * 1000;
// which picture hosts answer and which fail, so the status shows where logos really come from
const HOSTS = (globalThis.__prLogoHosts ||= new Map());
function noteHost(url, ok, why = "") {
  let h = "";
  try {
    h = new URL(url).host;
  } catch {
    return;
  }
  const v = HOSTS.get(h) || { won: 0, failed: 0, why: {} };
  if (ok) v.won++;
  else {
    v.failed++;
    const w = String(why || "error").slice(0, 30);
    v.why[w] = (v.why[w] || 0) + 1;
  }
  HOSTS.set(h, v);
  if (HOSTS.size > 300) HOSTS.delete(HOSTS.keys().next().value);
}
export function logoHostStats() {
  return Object.fromEntries([...HOSTS].sort((a, b) => b[1].won + b[1].failed - (a[1].won + a[1].failed)).slice(0, 15));
}

// ipfs.io answers "429, switching to a service worker gateway only" (Dec 2026): last
export const IPFS_GATEWAYS = [
  // pump.fun's own (dedicated) gateway first: from the host's address the public ones refuse (Pinata 429, dweb/w3s/ipfs.io 403;
  // measured with /api/logo-bot -> sources, Dec 2026)
  "https://pump.mypinata.cloud/ipfs/",
  "https://gateway.pinata.cloud/ipfs/",
  "https://dweb.link/ipfs/",
  "https://w3s.link/ipfs/",
  "https://cf-ipfs.com/ipfs/",
  "https://ipfs.io/ipfs/",
];

let sharpLib;
async function getSharp() {
  if (sharpLib === undefined) {
    try {
      sharpLib = (await import("sharp")).default;
      // one picture at a time and no libvips operation cache: logos are small, and the cache and per-core threads
      // kept tens of MB outside the JS heap on a host that stops the server around 700-850 MB
      sharpLib.cache(false);
      sharpLib.concurrency(1);
      sharpLib.concurrency(1); // logos are tiny: keep the site's CPU for its pages
    } catch {
      sharpLib = null;
    }
  }
  return sharpLib;
}

// What the bytes really are (the server's label can lie)
function rasterType(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.slice(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return "";
}

async function shrink(buf, size = SIZE) {
  const sharp = await getSharp();
  if (sharp) {
    try {
      const body = await sharp(buf, { animated: false, limitInputPixels: 40e6 }).resize(size, size, { fit: "cover" }).webp({ quality: size > SIZE ? 86 : 74, effort: 3 }).toBuffer();
      return { body, type: "image/webp" };
    } catch {
      return null;
    }
  }
  const type = rasterType(buf);
  return type && buf.length < (size > SIZE ? 3000000 : 400000) ? { body: buf, type } : null;
}

// Every place the same image can be fetched from. IPFS images are asked from several
// gateways AT ONCE and the first real image wins (one slow gateway used to cost 6 s+).
export function candidatesFor(rawUrl, mint) {
  const out = [];
  const u = String(rawUrl || "").trim();
  if (u) {
    // Helius CDN wraps the original: .../cdn-cgi/image//https://ipfs.io/ipfs/<cid>
    const inner = u.match(/cdn-cgi\/image\/[^h]*(https?:\/\/.+)$/)?.[1];
    if (u.startsWith("http")) out.push(u);
    const src = inner || u;
    if (src.startsWith("ipfs://")) {
      const cid = src.slice(7).replace(/^ipfs\//, "");
      out.push(...IPFS_GATEWAYS.map((g) => g + cid));
    } else if (src.includes("/ipfs/")) {
      const path = src.split("/ipfs/")[1];
      out.push(src, ...IPFS_GATEWAYS.map((g) => g + path));
    } else if (inner) out.push(inner);
  }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint || "")) {
    out.push(`https://dd.dexscreener.com/ds-data/tokens/solana/${mint}.png`);
  }
  return [...new Set(out)];
}

async function fetchImage(url, signal, size = SIZE) {
  const res = await publicFetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*,*/*;q=0.8" }, signal });
  if (!res.ok) throw new Error("status " + res.status);
  const type = res.headers.get("content-type") || "";
  if (!(type.startsWith("image/") || type.includes("octet-stream"))) throw new Error("not image");
  const buf = await bytesOf(res, MAX_BYTES);
  if (buf.byteLength <= 100) throw new Error("empty");
  const img = await shrink(buf, size);
  if (!img) throw new Error("not a picture");
  return img;
}

// Returns { body, type } or null. De-duplicated: many visitors asking for the same new
// logo share one download.
export async function getLogo(rawUrl, mint, timeoutMs = 12000, size = SIZE) {
  const big = size === BIG;
  const store = big ? G.__prLogoBig : CACHE;
  const max = big ? BIG_MAX : CACHE_MAX;
  const key = `${big ? "b|" : ""}${mint}|${rawUrl}`;
  const hit = store.get(key);
  if (hit && hit.body) return hit;
  if (hit && hit.miss && Date.now() - hit.miss < ((hit.n || 1) > 1 ? MISS_TTL : MISS_FIRST)) return null;
  if (INFLIGHT.has(key)) return INFLIGHT.get(key);
  const job = (async () => {
    // a coin launched here: its picture is on this server already (launchFiles.js)
    const own = launchImageBytes(rawUrl);
    if (own) {
      const img = await shrink(own, big ? BIG : SIZE);
      if (img) {
        if (store.size >= max) store.delete(store.keys().next().value);
        store.set(key, img);
        noteHost("launch://createcrypto", true);
        return img;
      }
    }
    const urls = candidatesFor(rawUrl, mint);
    if (!urls.length) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      let won = "";
      const img = await Promise.any(
        urls.map((u) =>
          fetchImage(u, ctrl.signal, big ? BIG : SIZE).then(
            (x) => {
              won ||= u;
              return x;
            },
            (e) => {
              if (!won) noteHost(u, false, ctrl.signal.aborted ? "timeout" : e?.message);
              throw e;
            }
          )
        )
      );
      if (won) noteHost(won, true);
      ctrl.abort(); // stop the slower gateways
      if (store.size >= max) store.delete(store.keys().next().value);
      store.set(key, img);
      return img;
    } catch {
      store.set(key, { miss: Date.now(), n: (hit?.n || 0) + 1 });
      return null;
    } finally {
      clearTimeout(timer);
      INFLIGHT.delete(key);
    }
  })();
  INFLIGHT.set(key, job);
  return job;
}
