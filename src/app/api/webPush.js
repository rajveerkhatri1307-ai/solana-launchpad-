// Web Push (the device's own notifications) without any library: VAPID (RFC 8292) and aes128gcm payload encryption (RFC 8291),
// with Node's crypto only. Keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY on the host (base64url, as web-push makes them) when set,
// else made once and kept in a temp file. If that file is lost, the browsers notice the new public key and subscribe again.
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const FILE = path.join(os.tmpdir(), "createcrypto-vapid-v1.json");
const V = (globalThis.__prVapid ||= { pub: null, jwk: null });
const b64u = (b) => Buffer.from(b).toString("base64url");
const unb64u = (s) => Buffer.from(String(s || ""), "base64url");
// the push services browsers use: the server only ever posts to these (an endpoint is something a visitor sends)
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

function fromRaw(pubRaw, dRaw) {
  return { kty: "EC", crv: "P-256", x: b64u(pubRaw.subarray(1, 33)), y: b64u(pubRaw.subarray(33, 65)), d: b64u(dRaw) };
}
function keys() {
  if (V.pub) return V;
  const ep = process.env.VAPID_PUBLIC_KEY, ed = process.env.VAPID_PRIVATE_KEY;
  if (ep && ed && unb64u(ep).length === 65) {
    V.pub = ep;
    V.jwk = fromRaw(unb64u(ep), unb64u(ed));
    return V;
  }
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (j.pub && j.jwk?.d) return Object.assign(V, { pub: j.pub, jwk: j.jwk });
  } catch {}
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" });
  V.jwk = jwk;
  V.pub = b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)]));
  try {
    fs.writeFileSync(FILE, JSON.stringify({ pub: V.pub, jwk }), { mode: 0o600 });
  } catch {}
  return V;
}
export const vapidPublicKey = () => keys().pub;

/** A subscription the browser sent: only https endpoints of the browsers' push services, with proper keys. */
export function cleanSub(sub) {
  try {
    const u = new URL(String(sub?.endpoint || ""));
    const test = process.env.PUSH_TEST_ENDPOINT && String(sub.endpoint).startsWith(process.env.PUSH_TEST_ENDPOINT);
    if (!test && (u.protocol !== "https:" || !HOSTS.some((h) => h.test(u.hostname)))) return null;
    const p = unb64u(sub?.keys?.p256dh), a = unb64u(sub?.keys?.auth);
    if (p.length !== 65 || p[0] !== 4 || a.length !== 16 || String(sub.endpoint).length > 1000) return null;
    return { endpoint: String(sub.endpoint), keys: { p256dh: b64u(p), auth: b64u(a) } };
  } catch {
    return null;
  }
}

function vapidHeader(endpoint) {
  const { pub, jwk } = keys();
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: (process.env.SITE_URL || "https://createcrypto.in").replace(/\/+$/, "") }));
  const key = crypto.createPrivateKey({ key: jwk, format: "jwk" });
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`;
}

const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
/** RFC 8291 aes128gcm: the push service can't read it, only the browser that subscribed. */
export function encrypt(sub, text) {
  const ua = unb64u(sub.keys.p256dh);
  const auth = unb64u(sub.keys.auth);
  const ecdh = crypto.createECDH("prime256v1");
  const as = ecdh.generateKeys();
  const shared = ecdh.computeSecret(ua);
  const prkKey = hmac(auth, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), ua, as, Buffer.from([1])]));
  const salt = crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "binary")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "binary")).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(text, "utf8"), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, ct]);
}

/** Sends one notification. { ok } or { gone: true } when the browser unsubscribed (the subscription should be dropped). */
export async function sendPush(sub, payload, { ttl = 24 * 3600, urgency = "high" } = {}) {
  const body = encrypt(sub, JSON.stringify(payload));
  const r = await fetch(sub.endpoint, {
    method: "POST",
    headers: { Authorization: vapidHeader(sub.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttl), Urgency: urgency },
    body,
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 404 || r.status === 410) return { gone: true };
  // 403 = the subscription was made with another key (the key file was lost): the browser subscribes again by itself
  if (r.status === 403) return { gone: true };
  return { ok: r.ok, status: r.status };
}
