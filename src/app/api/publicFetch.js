// Downloads from addresses that come from coins' own metadata or from visitors: only public internet
// addresses (never this server, its network or a cloud's metadata address), http(s) on normal ports, a few
// redirects (each checked again), and a size limit.
// The address is checked at the moment of connecting (the request's own DNS lookup), not by a separate lookup
// before it: a name that answers a public address first and a private one a second later (DNS rebinding) can't
// slip through.
import dns from "node:dns";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";
import { Readable } from "node:stream";

export function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || (a === 192 && b === 0) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) {
    const tail = v.slice(7);
    return net.isIPv4(tail) ? privateIp(tail) : true;
  }
  return (
    v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") ||
    v.startsWith("fea") || v.startsWith("feb") || v.startsWith("fec") || v.startsWith("64:ff9b") || v.startsWith("2001:db8") || v.startsWith("ff")
  );
}

const BLOCKED_NAME = /^(localhost|.*\.local|.*\.internal|.*\.localhost|metadata|metadata\.google\.internal)$/i;

// The lookup the connection itself uses: every address the name answers must be public
function guardedLookup(host, opts, cb) {
  if (typeof opts === "function") (cb = opts), (opts = {});
  if (BLOCKED_NAME.test(host)) return cb(Object.assign(new Error("not a public address"), { code: "ENOTPUBLIC" }));
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs?.length || addrs.some((x) => privateIp(x.address))) return cb(Object.assign(new Error("not a public address"), { code: "ENOTPUBLIC" }));
    if (opts && opts.all) return cb(null, addrs);
    const first = (opts?.family && addrs.find((x) => x.family === opts.family)) || addrs[0];
    cb(null, first.address, first.family);
  });
}

function checkUrl(url) {
  if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port)) || url.username || url.password) throw new Error("bad link");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (BLOCKED_NAME.test(host)) throw new Error("not a public address");
  if (net.isIP(host) && privateIp(host)) throw new Error("not a public address");
}

const NULL_BODY = new Set([101, 204, 205, 304]);

function requestOnce(url, { signal, headers }) {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      { method: "GET", headers: { "Accept-Encoding": "gzip, deflate, br", ...(headers || {}) }, lookup: guardedLookup, signal, timeout: 15000 },
      (res) => {
        const h = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v == null) continue;
          if (Array.isArray(v)) v.forEach((x) => h.append(k, String(x)));
          else h.set(k, String(v));
        }
        const status = res.statusCode || 0;
        if (status < 200 || status > 599 || NULL_BODY.has(status)) {
          res.resume();
          resolve(new Response(null, { status: status >= 200 && status <= 599 ? status : 502, headers: h }));
          return;
        }
        let body = res;
        const enc = String(res.headers["content-encoding"] || "").toLowerCase().trim();
        const unzip = enc === "gzip" || enc === "x-gzip" ? zlib.createGunzip() : enc === "deflate" ? zlib.createInflate() : enc === "br" ? zlib.createBrotliDecompress() : null;
        if (unzip) {
          body = res.pipe(unzip);
          res.on("error", (e) => unzip.destroy(e));
          h.delete("content-encoding");
          h.delete("content-length");
        }
        resolve(new Response(Readable.toWeb(body), { status, statusText: res.statusMessage || "", headers: h }));
      }
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.end();
  });
}

/** fetch() for a public address; throws for anything else. Returns the final Response. */
export async function publicFetch(raw, { signal, headers, hops = 3 } = {}) {
  let url = new URL(raw);
  for (let hop = 0; hop <= hops; hop++) {
    checkUrl(url);
    const res = await requestOnce(url, { signal, headers });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      res.body?.cancel?.().catch?.(() => {});
      url = new URL(res.headers.get("location"), url);
      continue;
    }
    res.finalUrl = url.href;
    return res;
  }
  throw new Error("too many redirects");
}

/** The body as bytes, given up on once it is bigger than `max`. */
export async function bytesOf(res, max) {
  if (Number(res.headers.get("content-length") || 0) > max) throw new Error("too big");
  const reader = res.body?.getReader?.();
  if (!reader) {
    const b = Buffer.from(await res.arrayBuffer());
    if (b.length > max) throw new Error("too big");
    return b;
  }
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      reader.cancel().catch(() => {});
      throw new Error("too big");
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
