// One gatekeeper for every GeckoTerminal request the server makes.
//
// GeckoTerminal's free API allows ~30 requests/minute per IP. Many routes (coin lists,
// search, charts, sparklines) call it, and each open browser tab polls some of them, so
// without coordination the site exceeded the limit and got 429s. This wraps fetch for
// api.geckoterminal.com only:
//   - responses are cached and shared by every visitor (TTL by kind of data)
//   - identical requests in flight are merged
//   - at most BUDGET real requests per minute; when over budget, a stale copy is served
//   - a 429 pauses real requests briefly and serves stale copies meanwhile
//   - priorities (header x-pr-prio, removed before sending): "chart" (a chart someone opened) may use
//     the whole budget and waits up to 6 s for a slot; "normal" (coin lists, search; the default)
//     stops at 85%; "warm" (the chart robot) at 65% and "back" (small-chart backfill) at 50%, and
//     those two never wait, so an opened chart always finds room

const HOST = "api.geckoterminal.com";
const BUDGET = 26; // real requests per rolling minute
const STALE_MAX = 30 * 60000;
const SHARE = { chart: 1, normal: 0.85, warm: 0.65, back: 0.5 };
const WAIT_STEPS = { chart: 12, normal: 16, warm: 0, back: 0 }; // x 500 ms

// Reads and removes the priority header (without changing the caller's headers object)
function takePrio(init) {
  const h = init?.headers;
  if (!h) return { prio: "normal", init };
  let prio = "";
  let headers = h;
  if (typeof h.get === "function") {
    prio = h.get("x-pr-prio") || "";
    if (prio) {
      headers = new Headers(h);
      headers.delete("x-pr-prio");
    }
  } else if (typeof h === "object" && !Array.isArray(h)) {
    const k = Object.keys(h).find((x) => x.toLowerCase() === "x-pr-prio");
    if (k) {
      prio = String(h[k] || "");
      headers = { ...h };
      delete headers[k];
    }
  }
  return { prio: SHARE[prio] != null ? prio : "normal", init: headers === h ? init : { ...init, headers } };
}

function ttlFor(path) {
  if (path.includes("/ohlcv/")) return 240000;
  if (path.endsWith("/trades") || path.includes("/trades?")) return 60000;
  if (/\/tokens\/[^/]+(\/pools)?(\?|$)/.test(path)) return 3600000; // token info / its pools
  if (/trending_pools|new_pools|\/dexes\/|\/pools\?/.test(path)) return 150000; // coin lists
  return 60000;
}

export function installGtGate() {
  if (globalThis.__gtGateInstalled) return;
  globalThis.__gtGateInstalled = true;

  const realFetch = globalThis.fetch;
  const cache = new Map(); // url -> { body, ts }
  const inflight = new Map(); // url -> Promise<{ status, body }>
  const sent = []; // timestamps of real requests
  let pausedUntil = 0;
  const stats = { real: 0, cached: 0, stale: 0, limited: 0, last429: null, sent: { chart: 0, normal: 0, warm: 0, back: 0 }, refused: { chart: 0, normal: 0, warm: 0, back: 0 } };
  globalThis.__gtGateStats = () => ({ ...stats, cacheSize: cache.size, sentLastMinute: sent.length, pausedUntil });
  // Lets other server code reuse saved responses (e.g. prices inside coin-list pages)
  globalThis.__gtGateEach = (fn) => {
    for (const [url, entry] of cache) fn(url, entry.body, entry.ts);
  };

  const respond = (body, status = 200) =>
    new Response(body, { status, headers: { "content-type": "application/json", "x-gt-gate": "1" } });

  const canSend = (prio = "normal") => {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60000) sent.shift();
    return now >= pausedUntil && sent.length < Math.max(1, Math.floor(BUDGET * SHARE[prio]));
  };

  globalThis.fetch = async function gatedFetch(input, init) {
    let url;
    try {
      url = new URL(typeof input === "string" ? input : input?.url || String(input));
    } catch {
      return realFetch(input, init);
    }
    if (url.hostname !== HOST || (init?.method && init.method.toUpperCase() !== "GET")) return realFetch(input, init);
    const taken = takePrio(init);
    const prio = taken.prio;
    init = taken.init;

    const key = url.toString();
    const hit = cache.get(key);
    const age = hit ? Date.now() - hit.ts : Infinity;
    if (hit && age < ttlFor(url.pathname + url.search)) {
      stats.cached++;
      return respond(hit.body);
    }
    if (inflight.has(key)) {
      const r = await inflight.get(key);
      return respond(r.body, r.status);
    }

    // Over its share: wait briefly for a free slot (charts and lists only), else serve a stale copy,
    // else report 429
    if (!canSend(prio)) {
      // waiting out a 20 s pause (after a 429) is pointless: only wait when a slot can open in time
      const until = Date.now() + WAIT_STEPS[prio] * 500;
      while (!canSend(prio) && Date.now() < until && pausedUntil < until) await new Promise((r) => setTimeout(r, 500));
      // another request for the same data may have been sent meanwhile
      if (inflight.has(key)) {
        const r = await inflight.get(key);
        return respond(r.body, r.status);
      }
      if (!canSend(prio)) {
        stats.refused[prio]++;
        if (hit && age < STALE_MAX) {
          stats.stale++;
          return respond(hit.body);
        }
        stats.limited++;
        return respond('{"error":"rate limited (gate)"}', 429);
      }
    }

    sent.push(Date.now());
    stats.real++;
    stats.sent[prio]++;
    const job = (async () => {
      try {
        const res = await realFetch(key, { ...(init || {}), cache: "no-store", signal: AbortSignal.timeout(8000) });
        const body = await res.text();
        if (res.ok) cache.set(key, { body, ts: Date.now() });
        if (res.status === 429) {
          pausedUntil = Date.now() + 20000;
          stats.last429 = new Date().toISOString();
          if (hit && age < STALE_MAX) return { status: 200, body: hit.body };
        }
        return { status: res.status, body };
      } catch {
        if (hit && age < STALE_MAX) return { status: 200, body: hit.body };
        return { status: 503, body: '{"error":"unreachable"}' };
      }
    })();
    inflight.set(key, job);
    try {
      const r = await job;
      return respond(r.body, r.status);
    } finally {
      inflight.delete(key);
      if (cache.size > 3000) cache.delete(cache.keys().next().value);
    }
  };
}
