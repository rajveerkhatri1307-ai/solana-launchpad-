import { PublicKey } from "@solana/web3.js";
import { withRpc, rpcUrls, rpcIsOut } from "./solanaRpc";
import { publicFetch } from "./publicFetch";
import { launchImageBytes, launchJson, jupIcons } from "./launchFiles";

// Real coin logos straight from each coin's own on-chain metadata, for coins that
// DexScreener / GeckoTerminal / CoinGecko list without an image (about a third of new
// pump.fun coins). Reads the Metaplex metadata account (or the Token-2022 metadata
// extension), fetches its JSON and returns the "image" field. Nothing is guessed.

const META_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const CACHE = (globalThis.__prChainLogos ||= new Map()); // mint -> { img, t }
const CACHE_MAX = 20000;
const MISS_TTL = 10 * 60 * 1000;
// ipfs.io answers "429, switching to a service worker gateway only" (Dec 2026): last
const IPFS_GATEWAYS = ["https://gateway.pinata.cloud/ipfs/", "https://dweb.link/ipfs/", "https://w3s.link/ipfs/", "https://ipfs.io/ipfs/"];
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function remember(mint, img) {
  if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(mint, { img, t: Date.now() });
}

function readStr(buf, off) {
  if (off + 4 > buf.length) return [null, off];
  const len = buf.readUInt32LE(off);
  if (len > 1000 || off + 4 + len > buf.length) return [null, off];
  return [buf.slice(off + 4, off + 4 + len).toString("utf8").replace(/\0/g, "").trim(), off + 4 + len];
}

// Metaplex: key(1) updateAuthority(32) mint(32) name symbol uri
function metaplexUri(data) {
  let off = 65;
  let s;
  [s, off] = readStr(data, off); // name
  if (s === null) return "";
  [s, off] = readStr(data, off); // symbol
  if (s === null) return "";
  [s] = readStr(data, off); // uri
  return s || "";
}

// Token-2022 mint with the TokenMetadata extension (type 19)
function token2022Uri(data) {
  if (data.length <= 166) return "";
  let off = 166;
  while (off + 4 <= data.length) {
    const type = data.readUInt16LE(off);
    const len = data.readUInt16LE(off + 2);
    const start = off + 4;
    if (type === 19) {
      let p = start + 64;
      let s;
      [s, p] = readStr(data, p);
      if (s === null) return "";
      [s, p] = readStr(data, p);
      if (s === null) return "";
      [s] = readStr(data, p);
      return s || "";
    }
    if (type === 0 && len === 0) break;
    off = start + len;
  }
  return "";
}

function gatewayUrls(uri) {
  const u = String(uri || "").trim();
  if (u.startsWith("ipfs://")) {
    const cid = u.slice(7).replace(/^ipfs\//, "");
    return IPFS_GATEWAYS.map((g) => g + cid);
  }
  if (u.includes("/ipfs/")) {
    const path = u.split("/ipfs/")[1];
    return [u, ...IPFS_GATEWAYS.map((g) => g + path).filter((x) => x !== u)];
  }
  return u.startsWith("http") ? [u] : [];
}

async function imageFromUri(uri) {
  // a coin launched here: its metadata file and picture are kept on this server (launchFiles.js)
  if (launchImageBytes(uri)) return uri;
  const own = launchJson(uri);
  if (own) {
    const img = String(own.image || "").trim();
    return /^(https?|ipfs):\/\//.test(img) ? img : "";
  }
  const t0 = Date.now();
  for (const url of gatewayUrls(uri).slice(0, 3)) {
    if (Date.now() - t0 > 9000) break;
    try {
      // the address comes from the coin's own metadata: public internet addresses only
      const r = await publicFetch(url, { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json,*/*" } });
      if (!r.ok) continue;
      const type = r.headers.get("content-type") || "";
      if (type.startsWith("image/")) return url; // the URI is the image itself
      const j = await r.json();
      const img = String(j?.image || j?.image_uri || j?.properties?.files?.[0]?.uri || "").trim();
      if (img.startsWith("http") || img.startsWith("ipfs://")) return img.startsWith("ipfs://") ? IPFS_GATEWAYS[0] + img.slice(7) : img;
      return "";
    } catch {}
  }
  return "";
}

// Helius RPCs also answer DAS getAssetBatch, which returns the image in one call
async function fromHelius(mints) {
  // a paid extra: skipped while Helius is out of its allowance (rpcUrls puts it last then)
  const url = rpcUrls().find((u) => /helius/i.test(u) && !rpcIsOut(u));
  if (!url) return {};
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetBatch", params: { ids: mints } }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json();
    const out = {};
    for (const a of j?.result || []) {
      // Helius serves its own fast copy of the same image (cdn_uri); IPFS originals can take 5-8 s
      const img = a?.content?.files?.[0]?.cdn_uri || a?.content?.links?.image || a?.content?.files?.[0]?.uri || "";
      if (a?.id && typeof img === "string" && img.startsWith("http")) out[a.id] = img;
    }
    return out;
  } catch {
    return {};
  }
}

async function fromChain(mints) {
  const keys = mints.map((m) => new PublicKey(m));
  const metaKeys = keys.map((k) => PublicKey.findProgramAddressSync([Buffer.from("metadata"), META_PROGRAM.toBuffer(), k.toBuffer()], META_PROGRAM)[0]);
  const uris = {};
  await withRpc(async (conn) => {
    const [metas, mintAccs] = await Promise.all([
      conn.getMultipleAccountsInfo(metaKeys),
      conn.getMultipleAccountsInfo(keys),
    ]);
    mints.forEach((m, i) => {
      let uri = metas[i]?.data ? metaplexUri(Buffer.from(metas[i].data)) : "";
      if (!uri && mintAccs[i]?.data) uri = token2022Uri(Buffer.from(mintAccs[i].data));
      if (uri) uris[m] = uri;
    });
  });
  const out = {};
  const list = Object.entries(uris);
  for (let i = 0; i < list.length; i += 10) {
    await Promise.all(
      list.slice(i, i + 10).map(async ([m, uri]) => {
        const img = await imageFromUri(uri);
        if (img) out[m] = img;
      })
    );
  }
  return out;
}

/** mint -> image address from each coin's own metadata (remembered; a miss is asked again after 10 min) */
export async function chainLogos(list) {
  const mints = [...new Set((list || []).map((m) => String(m).trim()).filter((m) => MINT_RE.test(m)))].slice(0, 100);
  const result = {};
  const todo = [];
  for (const m of mints) {
    const c = CACHE.get(m);
    if (c && (c.img || Date.now() - c.t < MISS_TTL)) {
      if (c.img) result[m] = c.img;
    } else todo.push(m);
  }
  if (todo.length) {
    let found = await fromHelius(todo);
    const rest = todo.filter((m) => !found[m]);
    if (rest.length) {
      try {
        found = { ...found, ...(await fromChain(rest)) };
      } catch {}
    }
    // nothing readable (the coin's metadata sits on a gateway that refuses this server): Jupiter's own copy
    const left = todo.filter((m) => !found[m]);
    if (left.length) found = { ...found, ...(await jupIcons(left).catch(() => ({}))) };
    for (const m of todo) {
      remember(m, found[m] || "");
      if (found[m]) result[m] = found[m];
    }
  }
  return result;
}

// Coins of other chains that the lists give no picture for: GeckoTerminal's own record of the token (30 per call,
// through the GeckoTerminal gate at background priority; its "missing" placeholder doesn't count).
// -> { status: "ok" | "busy", found: { address: imageUrl } }
export async function gtLogos(net, addrs) {
  const list = [...new Set(addrs)].filter((a) => /^[A-Za-z0-9:_.-]{20,140}$/.test(a)).slice(0, 30);
  if (!net || !list.length) return { status: "ok", found: {} };
  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${net}/tokens/multi/${list.join(",")}`, {
      headers: { Accept: "application/json;version=20230302", "x-pr-prio": "back" },
      signal: AbortSignal.timeout(15000),
    });
    if (r.status === 429) return { status: "busy", found: {} };
    if (!r.ok) return { status: "ok", found: {} };
    const j = await r.json();
    const found = {};
    for (const t of j?.data || []) {
      const a = t?.attributes?.address;
      const u = String(t?.attributes?.image_url || "");
      if (a && /^https:\/\//.test(u) && !/missing/i.test(u) && u.length < 600) found[String(a).toLowerCase()] = u;
    }
    return { status: "ok", found };
  } catch {
    return { status: "busy", found: {} };
  }
}


// For the coin links store (coinLinks.js): each coin's metadata address (Metaplex record, else the Token-2022 metadata extension)
// and its metadata file's JSON (public addresses only, through publicFetch)
export async function metaUris(mints) {
  const list = mints.filter((m) => MINT_RE.test(m)).slice(0, 100);
  if (!list.length) return {};
  const keys = list.map((m) => new PublicKey(m));
  const metaKeys = keys.map((k) => PublicKey.findProgramAddressSync([Buffer.from("metadata"), META_PROGRAM.toBuffer(), k.toBuffer()], META_PROGRAM)[0]);
  const uris = {};
  await withRpc(async (conn) => {
    const [metas, mintAccs] = await Promise.all([conn.getMultipleAccountsInfo(metaKeys), conn.getMultipleAccountsInfo(keys)]);
    list.forEach((m, i) => {
      let uri = metas[i]?.data ? metaplexUri(Buffer.from(metas[i].data)) : "";
      if (!uri && mintAccs[i]?.data) uri = token2022Uri(Buffer.from(mintAccs[i].data));
      uris[m] = uri || "";
    });
  });
  return uris;
}
export async function metaJson(uri) {
  const own = launchJson(uri);
  if (own) return own;
  const t0 = Date.now();
  for (const url of gatewayUrls(uri).slice(0, 3)) {
    if (Date.now() - t0 > 9000) break;
    try {
      const r = await publicFetch(url, { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json,*/*" } });
      if (!r.ok || (r.headers.get("content-type") || "").startsWith("image/")) continue;
      const j = await r.json();
      return j && typeof j === "object" ? j : null;
    } catch {}
  }
  return null;
}
