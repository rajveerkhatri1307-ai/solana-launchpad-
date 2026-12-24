// Downloads from addresses that come from coins' own metadata or from visitors: only public internet
// addresses (never this server, its network or a cloud's metadata address), http(s) on normal ports, a few
// redirects (each checked again), and a size limit.
import { lookup } from "node:dns/promises";
import net from "node:net";

export function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
}

const HOSTS = (globalThis.__prPublicHosts ||= new Map()); // host -> { ok, at }
async function publicHost(host) {
  const hit = HOSTS.get(host);
  if (hit && Date.now() - hit.at < 5 * 60000) return hit.ok;
  let ok = false;
  if (!/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/i.test(host)) {
    const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
    ok = addrs.length > 0 && !addrs.some((x) => privateIp(x.address));
  }
  HOSTS.set(host, { ok, at: Date.now() });
  if (HOSTS.size > 2000) HOSTS.delete(HOSTS.keys().next().value);
  return ok;
}

/** fetch() for a public address; throws for anything else. Returns the final Response. */
export async function publicFetch(raw, { signal, headers, hops = 3 } = {}) {
  let url = new URL(raw);
  for (let hop = 0; hop <= hops; hop++) {
    if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port)) || url.username) throw new Error("bad link");
    if (!(await publicHost(url.hostname.replace(/^\[|\]$/g, "")))) throw new Error("not a public address");
    const res = await fetch(url, { redirect: "manual", signal, headers });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url);
      continue;
    }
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
