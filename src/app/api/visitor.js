// Who a request came from, and per-visitor limits for routes that cost something (AI, uploads, partner APIs).
// The address is the one the host's own proxy wrote (x-real-ip, else the last X-Forwarded-For entry it appended):
// the first X-Forwarded-For entry is whatever the caller typed, so limits keyed on it could be dodged by sending a
// new one each time. Limits are set at flood level: many people in India share one mobile-network address, so a
// limit must stop a script, never a family or an office.
const LIMITS = (globalThis.__prLimits ||= new Map()); // bucket:ip -> { n, start }

export function visitorIp(req) {
  const real = (req.headers.get("x-real-ip") || "").trim();
  if (real) return real;
  const parts = (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
  return parts[parts.length - 1] || "?";
}

// The server's own robots (askSelf in speedGuard.js) carry a key only this process knows
const isSelf = (req) => {
  const k = req.headers.get("x-pr-self");
  return Boolean(k && globalThis.__prSelfToken && k === globalThis.__prSelfToken);
};

/** true when this visitor has used up `max` calls of `bucket` in the current window */
export function overLimit(req, bucket, max, windowMs = 60000) {
  if (isSelf(req)) return false;
  const key = bucket + ":" + visitorIp(req);
  const now = Date.now();
  let e = LIMITS.get(key);
  if (!e || now - e.start >= windowMs) {
    e = { n: 0, start: now };
    LIMITS.set(key, e);
    if (LIMITS.size > 50000) {
      for (const [k, v] of LIMITS) if (now - v.start > 10 * 60000) LIMITS.delete(k);
      if (LIMITS.size > 50000) LIMITS.clear();
    }
  }
  e.n++;
  return e.n > max;
}

// "on": over-limit callers get 429. ("watch" would only count them.) Checked live on Hostinger (Dec 2026, /api/speed-guard?me=1):
// x-real-ip is written by the host and replaces any value a caller types, and equals the last X-Forwarded-For entry; no CDN in front.
export const LIMIT_MODE = "on";
const HITS = (globalThis.__prLimitHits ||= {});
export function limitStats() {
  return { mode: LIMIT_MODE, wouldRefuse: HITS };
}

/** A 429 answer, or null when the visitor is within the limit */
export function tooMany(req, bucket, max, windowMs = 60000) {
  if (!overLimit(req, bucket, max, windowMs)) return null;
  HITS[bucket] = (HITS[bucket] || 0) + 1;
  if (LIMIT_MODE !== "on") return null;
  return Response.json(
    { error: "Too many requests from your connection. Please wait a minute and try again." },
    { status: 429, headers: { "Retry-After": String(Math.ceil(windowMs / 1000)), "Cache-Control": "no-store" } }
  );
}

// Whole-site daily caps (every visitor together), e.g. uploads to the owner's storage
const DAY = (globalThis.__prDayCaps ||= new Map()); // bucket -> { day, n }
export function overDailyCap(bucket, max) {
  const day = new Date().toISOString().slice(0, 10);
  let e = DAY.get(bucket);
  if (!e || e.day !== day) DAY.set(bucket, (e = { day, n: 0 }));
  e.n++;
  return e.n > max;
}
