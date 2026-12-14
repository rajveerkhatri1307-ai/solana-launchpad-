import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Logos are shown at 20-48px, but sources often send 200-500 KB originals. When sharp is
// available they are shrunk to a 96px WebP (a few KB) and kept in memory for repeat visitors.
const SIZE = 96;
const CACHE = new Map(); // key -> { body, type }
const CACHE_MAX = 3000;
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
  if (!sharp) return { body: buf, type };
  try {
    const out = await sharp(Buffer.from(buf), { animated: false, limitInputPixels: 40e6 })
      .resize(SIZE, SIZE, { fit: "cover" })
      .webp({ quality: 72 })
      .toBuffer();
    return out.length < buf.byteLength ? { body: out, type: "image/webp" } : { body: buf, type };
  } catch {
    return { body: buf, type };
  }
}
const remember = (key, v) => {
  if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, v);
};
const send = ({ body, type }) =>
  new NextResponse(body, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800, s-maxage=604800, immutable" } });

const IPFS_GATEWAYS = ["https://ipfs.io/ipfs/", "https://dweb.link/ipfs/", "https://gateway.pinata.cloud/ipfs/", "https://w3s.link/ipfs/"];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawUrl = String(searchParams.get("url") || "").trim();
  const mint = String(searchParams.get("mint") || "").trim();

  const key = `${mint}|${rawUrl}`;
  if (CACHE.has(key)) return send(CACHE.get(key));
  const candidates = [];

  if (rawUrl) {
    if (rawUrl.startsWith("ipfs://")) {
      const cid = rawUrl.slice(7).replace(/^ipfs\//, "");
      candidates.push(...IPFS_GATEWAYS.map((g) => g + cid));
    } else if (rawUrl.includes("/ipfs/")) {
      const cidPath = rawUrl.split("/ipfs/")[1];
      candidates.push(rawUrl, ...IPFS_GATEWAYS.map((g) => g + cidPath).filter((u) => u !== rawUrl));
    } else if (rawUrl.startsWith("http")) {
      candidates.push(rawUrl);
    }
  }

  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    const dexCdn = "https://" + ["dd", "dexscreener", "com"].join(".");
    const pumpImg = "https://" + ["image", "pump", "fun"].join(".");
    candidates.push(
      `${dexCdn}/ds-data/tokens/solana/${mint}.png`,
      `${dexCdn}/ds-data/tokens/solana/${mint}.webp`,
      `${pumpImg}/token/${mint}`
    );
  }

  const t0 = Date.now();
  for (const url of [...new Set(candidates)]) {
    if (Date.now() - t0 > 8000) break; // give up quickly so the page tries the next source
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*,*/*;q=0.8" },
        cache: "force-cache",
        signal: AbortSignal.timeout(6000), // one slow gateway must not stall the logo
      });
      if (res.ok) {
        const contentType = res.headers.get("content-type") || "image/png";
        if (contentType.startsWith("image/") || contentType.includes("octet-stream")) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength > 100) {
            const img = await shrink(buf, contentType.startsWith("image/") ? contentType : "image/png");
            remember(key, img);
            return send(img);
          }
        }
      }
    } catch {}
  }

  return new NextResponse(null, { status: 404 });
}
