import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import net from "node:net";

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

// Only public internet addresses: never this server, its network or cloud metadata
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
}

// A pasted logo link is copied to IPFS too, so the coin's logo never breaks when that site
// changes or goes down. Public addresses only, images only, at most 3MB, up to 3 redirects.
async function fetchLogo(raw) {
  let url = new URL(raw);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port)) || url.username) throw new Error("bad link");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("bad link");
    const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
    if (!addrs.length || addrs.some((x) => privateIp(x.address))) throw new Error("bad link");
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000), headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto/1.0)", Accept: "image/*" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url);
      continue;
    }
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!res.ok || !/^image\/[a-z0-9.+-]+$/.test(type)) throw new Error("not an image");
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) throw new Error("too big");
    return { type, bytes: buf };
  }
  throw new Error("too many redirects");
}

async function pinImage(image, name) {
  const raw = String(image || "");
  const m = raw.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  let type, bytes;
  if (m) {
    type = m[1].toLowerCase();
    bytes = Buffer.from(m[2], "base64");
  } else {
    const url = httpUrl(raw);
    if (!url) throw new Error("Please upload a logo for your coin.");
    try {
      ({ type, bytes } = await fetchLogo(url));
    } catch {
      throw new Error("Couldn't load a picture from that logo link. Upload the photo instead.");
    }
  }
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("Logo is larger than 3MB.");
  const ext = (type.split("/")[1] || "png").replace("svg+xml", "svg").replace("jpeg", "jpg");
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type }), `${name || "logo"}.${ext}`);
  const res = await fetch(PIN_FILE, { method: "POST", headers: { Authorization: `Bearer ${jwt()}` }, body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.IpfsHash) throw new Error(j?.error?.details || j?.error || "Logo upload failed");
  return { url: GATEWAY + j.IpfsHash, type };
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
    const site = (process.env.SITE_URL || (host && !/^(localhost|127\.|0\.0\.0\.0)/.test(host) ? `https://${host}` : "https://createcrypto.in")).replace(/\/+$/, "");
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
