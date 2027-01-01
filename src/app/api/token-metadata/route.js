import { NextResponse } from "next/server";
import { publicFetch, bytesOf } from "../publicFetch";
import { bodyJson } from "../reqBody";
import { tooMany, overDailyCap, LIMIT_MODE } from "../visitor";
import { keepLaunchImage, keepLaunchJson } from "../launchFiles";
import { precheckSite } from "../../site/siteCheck";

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

// A pasted logo link is copied to IPFS too, so the coin's logo never breaks when that site
// changes or goes down. Public addresses only (publicFetch checks each connection), images only, at most 3MB.
async function fetchLogo(raw) {
  const res = await publicFetch(raw, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto/1.0)", Accept: "image/*" } });
  const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!res.ok || !/^image\/[a-z0-9.+-]+$/.test(type)) throw new Error("not an image");
  const buf = await bytesOf(res, MAX_IMAGE_BYTES);
  if (!buf.length) throw new Error("empty");
  return { type, bytes: buf };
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
  // kept here too: from Hostinger's address the public IPFS gateways refuse, so the site reads its own launches' logos from this copy
  keepLaunchImage(GATEWAY + j.IpfsHash, bytes);
  return { url: GATEWAY + j.IpfsHash, type };
}

export async function GET() {
  // Lets you check the setup without uploading anything
  return NextResponse.json({ configured: Boolean(jwt()), gateway: GATEWAY }); // the address written into new coins (public: it is in every coin)
}

export async function POST(request) {
  // Uploads go to the owner's storage: 20 per 10 minutes per connection, 500 a day for the whole site
  const busy = tooMany(request, "upload", 20, 10 * 60000);
  if (busy) return busy;
  if (LIMIT_MODE === "on" && overDailyCap("upload", 500)) return NextResponse.json({ uri: null, error: "Launch uploads are paused for today. Please try again tomorrow." }, { status: 503 });
  if (!jwt()) {
    return NextResponse.json(
      { uri: null, error: "Metadata storage is not set up (PINATA_JWT is missing on the server)." },
      { status: 503 }
    );
  }
  try {
    const body = await bodyJson(request, 5 * 1024 * 1024);
    const name = text(body?.name, 32);
    const symbol = text(body?.symbol, 10);
    if (!name || !symbol) return NextResponse.json({ uri: null, error: "Name and symbol are required." }, { status: 400 });
    // letters and numbers only: an emoji or symbol ticker shows blank in some wallets and can't be searched
    if (!/^[A-Za-z0-9]{1,10}$/.test(symbol)) return NextResponse.json({ uri: null, error: "The ticker can only use letters A-Z and numbers 0-9 (up to 10)." }, { status: 400 });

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
    keepLaunchJson(GATEWAY + j.IpfsHash, metadata);
    // the coin's free website is checked now, while the creator finishes the form, so it is ready the moment the coin launches
    try {
      precheckSite({ name, symbol, description: metadata.description, image });
    } catch {}
    return NextResponse.json({ uri: GATEWAY + j.IpfsHash, image });
  } catch (e) {
    return NextResponse.json({ uri: null, error: e?.message || "Metadata upload failed" }, { status: 500 });
  }
}
