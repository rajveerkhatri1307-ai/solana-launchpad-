// Small helpers shared by the market desk robot's readers (hubData.js, hubMore.js).
export const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(2)));
export const rd = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
export const sig = (v, n = 6) => (v == null || !Number.isFinite(v) ? null : Number(v.toPrecision(n)));
export const whole = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v));
export const sum = (o) => Object.values(o || {}).reduce((s, v) => s + (Number(v) || 0), 0);
export async function json(url, headers = {}, ms = 25000, opts = {}) {
  const r = await fetch(url, { cache: "no-store", ...opts, headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; createcrypto/1.0)", ...headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  return r.json();
}
export const post = (url, body, ms = 15000) => json(url, { "Content-Type": "application/json" }, ms, { method: "POST", body: JSON.stringify(body) });
