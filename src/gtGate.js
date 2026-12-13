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

const HOST = "api.geckoterminal.com";
const BUDGET = 26; // real requests per rolling minute
const STALE_MAX = 30 * 60000;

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
  const stats = { real: 0, cached: 0, stale: 0, limited: 0, last429: null };
  globalThis.__gtGateStats = () => ({ ...stats, cacheSize: cache.size, sentLastMinute: sent.length, pausedUntil });
  // Lets other server code reuse saved responses (e.g. prices inside coin-list pages)
  globalThis.__gtGateEach = (fn) => {
    for (const [url, entry] of cache) fn(url, entry.body, entry.ts);
  };

  const respond = (body, status = 200) =>
    new Response(body, { status, headers: { "content-type": "application/json", "x-gt-gate": "1" } });

  const canSend = () => {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60000) sent.shift();
    return now >= pausedUntil && sent.length < BUDGET;
  };

  globalThis.fetch = async function gatedFetch(input, init) {
    let url;
    try {
      url = new URL(typeof input === "string" ? input : input?.url || String(input));
    } catch {
      return realFetch(input, init);
    }
    if (url.hostname !== HOST || (init?.method && init.method.toUpperCase() !== "GET")) return realFetch(input, init);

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

    // Over budget: wait briefly for a free slot, else serve a stale copy, else report 429
    if (!canSend()) {
      for (let i = 0; i < 16 && !canSend(); i++) await new Promise((r) => setTimeout(r, 500));
      if (!canSend()) {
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
