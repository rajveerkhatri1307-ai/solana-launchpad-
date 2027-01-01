// The files of coins launched on CreateCrypto, kept on the server the moment the launch form uploads them.
// Each launch's logo and metadata file live on IPFS (Pinata), and from Hostinger's address the public IPFS
// gateways refuse (Pinata 429, dweb.link / w3s.link / ipfs.io 403; Dec 2026), so the site couldn't read its
// own launches' logos and links. The upload route has the very bytes in hand: they are kept here by their
// IPFS address (CID), and every reader of a coin's metadata or logo (curveData, logoLookup, logoCache) asks
// here before any gateway. One small file per CID in the temp folder, so restarts keep them and memory
// holds only the few read lately.
import fs from "fs";
import os from "os";
import path from "path";

const DIR = path.join(os.tmpdir(), "createcrypto-launch-files-v1");
const CID = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,100})$/;
const HOT = (globalThis.__prLaunchFiles ||= new Map()); // cid -> Buffer | object | null (null = not here)
const HOT_MAX = 300;

/** The site's own Pinata gateway ("https://<name>.mypinata.cloud/ipfs/", PINATA_GATEWAY), "" when not set. It serves the files the
 *  site pinned (its launches' details and logos) to the server too, while Pinata's public gateway refuses Hostinger's address (429). */
export function ownGateway() {
  const g = (process.env.PINATA_GATEWAY || "").trim().replace(/\/+$/, "");
  if (/^https:\/\/[a-z0-9.-]+$/i.test(g)) return `${g}/ipfs/`;
  if (/^https:\/\/[a-z0-9.-]+\/ipfs$/i.test(g)) return `${g}/`;
  return "";
}

/** The IPFS address in ipfs://<cid>, https://<gateway>/ipfs/<cid>[/...] or a bare CID; "" when there is none. */
export function cidOf(u) {
  const s = String(u || "").trim();
  const raw = s.startsWith("ipfs://") ? s.slice(7).replace(/^ipfs\//, "") : s.includes("/ipfs/") ? s.split("/ipfs/")[1] : s;
  const cid = (raw || "").split(/[/?#]/)[0];
  return CID.test(cid) ? cid : "";
}

function hot(cid, v) {
  HOT.delete(cid);
  HOT.set(cid, v);
  while (HOT.size > HOT_MAX) HOT.delete(HOT.keys().next().value);
  return v;
}

function write(name, data) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const file = path.join(DIR, name);
    fs.writeFileSync(file + ".tmp", data);
    fs.renameSync(file + ".tmp", file);
  } catch {}
}

// Only real raster pictures are kept (the form turns an SVG into a PNG before upload); readers always redraw them
function raster(b) {
  if (!b || b.length < 8) return false;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return true;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  if (b.slice(0, 4).toString("latin1") === "GIF8") return true;
  return b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP";
}

/** The launch form's logo, as uploaded (at most 3 MB, checked by the upload route). */
export function keepLaunchImage(url, bytes) {
  const cid = cidOf(url);
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  if (!cid || !raster(b)) return;
  write(cid + ".img", b);
  hot("i:" + cid, b);
}

/** The launch's metadata file (name, ticker, description, links, image address). */
export function keepLaunchJson(url, obj) {
  const cid = cidOf(url);
  if (!cid || !obj || typeof obj !== "object") return;
  write(cid + ".json", JSON.stringify(obj));
  hot("j:" + cid, obj);
}

/** The kept picture for an image address, or null. */
export function launchImageBytes(url) {
  const cid = cidOf(url);
  if (!cid) return null;
  const k = "i:" + cid;
  if (HOT.has(k)) return hot(k, HOT.get(k));
  let b = null;
  try {
    b = fs.readFileSync(path.join(DIR, cid + ".img"));
  } catch {}
  return hot(k, raster(b) ? b : null);
}

/** The kept metadata file for a metadata address, or null. */
export function launchJson(url) {
  const cid = cidOf(url);
  if (!cid) return null;
  const k = "j:" + cid;
  if (HOT.has(k)) return hot(k, HOT.get(k));
  let j = null;
  try {
    j = JSON.parse(fs.readFileSync(path.join(DIR, cid + ".json"), "utf8"));
  } catch {}
  return hot(k, j && typeof j === "object" ? j : null);
}

// Jupiter's own copy of coins' logos (its icon CDN answers Hostinger), for coins whose metadata can't be read:
// a launch made before this store existed, or one whose file the server never saw. 100 coins a call.
const JUP_ICONS = (globalThis.__prJupIcons ||= new Map()); // mint -> { u, at }
export async function jupIcons(mints) {
  const want = [...new Set(mints || [])].filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m));
  const out = {};
  const todo = [];
  for (const m of want) {
    const c = JUP_ICONS.get(m);
    if (c && (c.u || Date.now() - c.at < 5 * 60000)) {
      if (c.u) out[m] = c.u;
    } else todo.push(m);
  }
  for (let i = 0; i < todo.length; i += 100) {
    const part = todo.slice(i, i + 100);
    try {
      const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
      if (!r.ok) continue; // refused: nothing is remembered, asked again next time
      const list = await r.json();
      const got = new Map((Array.isArray(list) ? list : []).map((t) => [t?.id, t?.icon]));
      for (const m of part) {
        const u = String(got.get(m) || "");
        const ok = /^https:\/\/[^\s"<>]{8,500}$/.test(u) ? u : "";
        JUP_ICONS.set(m, { u: ok, at: Date.now() });
        if (ok) out[m] = ok;
      }
      while (JUP_ICONS.size > 5000) JUP_ICONS.delete(JUP_ICONS.keys().next().value);
    } catch {}
  }
  return out;
}
