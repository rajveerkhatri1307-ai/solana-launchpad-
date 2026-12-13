import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const IPFS_GATEWAYS = ["https://ipfs.io/ipfs/", "https://dweb.link/ipfs/", "https://gateway.pinata.cloud/ipfs/", "https://w3s.link/ipfs/"];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawUrl = String(searchParams.get("url") || "").trim();
  const mint = String(searchParams.get("mint") || "").trim();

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

  for (const url of [...new Set(candidates)]) {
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
            return new NextResponse(buf, {
              headers: {
                "Content-Type": contentType.startsWith("image/") ? contentType : "image/png",
                "Cache-Control": "public, max-age=86400, s-maxage=86400",
              },
            });
          }
        }
      }
    } catch {}
  }

  return new NextResponse(null, { status: 404 });
}
