import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Uploads a new coin's logo and its Metaplex metadata JSON to IPFS via Pinata, and returns
// the metadata URI the create transaction writes on-chain.
// Needs PINATA_JWT in Hostinger's environment variables.
const PIN_FILE = "https://api.pinata.cloud/pinning/pinFileToIPFS";
const PIN_JSON = "https://api.pinata.cloud/pinning/pinJSONToIPFS";
// Written into the coin's on-chain metadata, so wallets load the name and logo from here.
// Pinata's public gateway serves every pinned file; a dedicated Pinata gateway
// (PINATA_GATEWAY, e.g. https://yourname.mypinata.cloud) is faster and not rate-limited.
const GATEWAY = (() => {
  const g = (process.env.PINATA_GATEWAY || "").trim().replace(/\/+$/, "");
  if (/^https:\/\/[a-z0-9.-]+$/i.test(g)) return `${g}/ipfs/`;
  if (/^https:\/\/[a-z0-9.-]+\/ipfs$/i.test(g)) return `${g}/`;
  return "https://gateway.pinata.cloud/ipfs/";
})();
const MIME_BY_EXT = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const jwt = () => process.env.PINATA_JWT || process.env.NEXT_PUBLIC_PINATA_JWT || "";
const text = (v, max) => String(v || "").trim().slice(0, max);
const httpUrl = (v) => (/^https?:\/\/\S+$/i.test(String(v || "").trim()) ? String(v).trim().slice(0, 300) : "");

async function pinImage(image, name) {
  const raw = String(image || "");
  const m = raw.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!m) {
    const url = httpUrl(raw); // already a hosted image URL: keep it
    const ext = (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
    return { url, type: MIME_BY_EXT[ext] || "image/png" };
  }
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("Logo is larger than 3MB.");
  const ext = (m[1].split("/")[1] || "png").replace("svg+xml", "svg").replace("jpeg", "jpg");
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type: m[1] }), `${name || "logo"}.${ext}`);
  const res = await fetch(PIN_FILE, { method: "POST", headers: { Authorization: `Bearer ${jwt()}` }, body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.IpfsHash) throw new Error(j?.error?.details || j?.error || "Logo upload failed");
  return { url: GATEWAY + j.IpfsHash, type: m[1].toLowerCase() };
}

export async function GET() {
  // Lets you check the setup without uploading anything
  return NextResponse.json({ configured: Boolean(jwt()) });
}

export async function POST(request) {
  if (!jwt()) {
    return NextResponse.json(
      { uri: null, error: "Metadata storage is not set up (PINATA_JWT is missing on the server)." },
      { status: 503 }
    );
  }
  try {
    const body = await request.json();
    const name = text(body?.name, 32);
    const symbol = text(body?.symbol, 10);
    if (!name || !symbol) return NextResponse.json({ uri: null, error: "Name and symbol are required." }, { status: 400 });

    const { url: image, type: imageType } = await pinImage(body?.image, symbol);
    const website = httpUrl(body?.website);
    const twitter = httpUrl(body?.twitter);
    const telegram = httpUrl(body?.telegram);

    // Standard Metaplex fields plus the ones trading apps read (pump.fun-style top-level socials,
    // createdOn = the launchpad), so names, logos, links and "launched on CreateCrypto" show up elsewhere.
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const site = (process.env.SITE_URL || (host && !/^(localhost|127\.|0\.0\.0\.0)/.test(host) ? `https://${host}` : "https://fun-yellowgreen-deer-52.hostingersite.com")).replace(/\/+$/, "");
    const metadata = {
      name,
      symbol,
      description: text(body?.description, 1000),
      image,
      showName: true,
      createdOn: site,
      ...(website ? { website, external_url: website } : {}),
      ...(twitter ? { twitter } : {}),
      ...(telegram ? { telegram } : {}),
      extensions: { ...(website && { website }), ...(twitter && { twitter }), ...(telegram && { telegram }) },
      properties: image ? { files: [{ uri: image, type: imageType }], category: "image" } : {},
    };

    const res = await fetch(PIN_JSON, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt()}` },
      body: JSON.stringify({ pinataContent: metadata, pinataMetadata: { name: `${symbol}-metadata.json` } }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.IpfsHash) throw new Error(j?.error?.details || j?.error || "Metadata upload failed");
    return NextResponse.json({ uri: GATEWAY + j.IpfsHash, image });
  } catch (e) {
    return NextResponse.json({ uri: null, error: e?.message || "Metadata upload failed" }, { status: 500 });
  }
}
