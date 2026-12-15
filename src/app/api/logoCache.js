// Shared logo cache for /api/logo-proxy and /api/logos. Logos are shown at 20-48px but
// sources often send 200-500 KB originals: when sharp is available they are shrunk to a
// 96px WebP (a few KB). Kept in memory (on globalThis, so every route shares it).
const SIZE = 96;
const CACHE_MAX = 5000;
const G = globalThis;
G.__prLogoCache = G.__prLogoCache || new Map(); // key -> { body, type } | { miss: t }
G.__prLogoInflight = G.__prLogoInflight || new Map();
const CACHE = G.__prLogoCache;
const INFLIGHT = G.__prLogoInflight;
const MISS_TTL = 10 * 60 * 1000;

export const IPFS_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://gateway.pinata.cloud/ipfs/",
  "https://dweb.link/ipfs/",
  "https://w3s.link/ipfs/",
  "https://cf-ipfs.com/ipfs/",
];

let sharpLib;
async function getSharp() {
  if (sharpLib === undefined) {
    try {
      sharpLib = (await import("sharp")).default;
    } catch {
      sharpLib = null;
    }
  }
  return sharpLib;
}
async function shrink(buf, type) {
  const sharp = await getSharp();
  if (!sharp) return { body: Buffer.from(buf), type };
  try {
    const out = await sharp(Buffer.from(buf), { animated: false, limitInputPixels: 40e6 })
      .resize(SIZE, SIZE, { fit: "cover" })
      .webp({ quality: 72 })
      .toBuffer();
    return out.length < buf.byteLength ? { body: out, type: "image/webp" } : { body: Buffer.from(buf), type };
  } catch {
    return { body: Buffer.from(buf), type };
  }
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

async function fetchImage(url, signal) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*,*/*;q=0.8" },
    signal,
  });
  if (!res.ok) throw new Error("status " + res.status);
  const type = res.headers.get("content-type") || "";
  if (!(type.startsWith("image/") || type.includes("octet-stream"))) throw new Error("not image");
  const buf = await res.arrayBuffer();
  if (buf.byteLength <= 100) throw new Error("empty");
  return { buf, type: type.startsWith("image/") ? type : "image/png" };
}

// Returns { body, type } or null. De-duplicated: many visitors asking for the same new
// logo share one download.
export async function getLogo(rawUrl, mint, timeoutMs = 12000) {
  const key = `${mint}|${rawUrl}`;
  const hit = CACHE.get(key);
  if (hit && hit.body) return hit;
  if (hit && hit.miss && Date.now() - hit.miss < MISS_TTL) return null;
  if (INFLIGHT.has(key)) return INFLIGHT.get(key);
  const job = (async () => {
    const urls = candidatesFor(rawUrl, mint);
    if (!urls.length) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const got = await Promise.any(urls.map((u) => fetchImage(u, ctrl.signal)));
      ctrl.abort(); // stop the slower gateways
      const img = await shrink(got.buf, got.type);
      if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
      CACHE.set(key, img);
      return img;
    } catch {
      CACHE.set(key, { miss: Date.now() });
      return null;
    } finally {
      clearTimeout(timer);
      INFLIGHT.delete(key);
    }
  })();
  INFLIGHT.set(key, job);
  return job;
}
