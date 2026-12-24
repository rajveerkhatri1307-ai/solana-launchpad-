// One gatekeeper for the server's CoinGecko calls (api.coingecko.com, free API without a key).
//
// CoinGecko allows only a handful of calls a minute per address, and less from a shared host. The big-coin
// list, every exchange coin's figures, search, coin ages, charts of coins no exchange feed covers and the AI
// Analyst all use it; asked freely they got 429s and nobody had fresh figures. This wraps fetch for that host:
//   - at most `limit` real calls per rolling minute; a 429 lowers it (and pauses as long as CoinGecko says),
//     quiet minutes raise it again (4 to 12 a minute)
//   - identical calls are merged and shared; answers are reused for 45 s (coin lists), longer for data that
//     hardly changes; when a call can't be sent, its last copy (up to an hour old) is served instead
//   - callers say how urgent they are (header x-pr-prio, removed before sending): "chart" (someone is
//     waiting) may use all of it, "normal" 80%, "back" (robots filling lists) half and never waits
const HOST = "api.coingecko.com";
const MAX = 12;
const MIN = 4;
const SHARE = { chart: 1, normal: 0.8, back: 0.5 };
const WAIT_MS = { chart: 5000, normal: 2500, back: 0 };
const STALE_MAX = 3600000;

const ttlFor = (p) => {
  if (/\/ohlc|market_chart/.test(p)) return 240000;
  if (/\/coins\/list|\/exchanges/.test(p)) return 6 * 3600000;
  if (/\/coins\/markets|\/global|trending/.test(p)) return 45000;
  if (/\/search/.test(p)) return 600000;
  return 120000;
};

export function installCgGate() {
  if (globalThis.__cgGateInstalled) return;
  globalThis.__cgGateInstalled = true;
  const base = globalThis.fetch;
  const sent = [];
  const cache = new Map(); // url -> { body, ts }
  const inflight = new Map();
  let limit = 8;
  let changedAt = Date.now();
  let pausedUntil = 0;
  const stats = { real: 0, reused: 0, old: 0, refused: { chart: 0, normal: 0, back: 0 }, r429: 0, last429: null };
  const used = () => {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60000) sent.shift();
    return sent.length;
  };
  const free = (prio) => Date.now() >= pausedUntil && used() < Math.max(1, Math.floor(limit * SHARE[prio]));
  globalThis.__cgGateStats = () => ({ ...stats, limitPerMin: limit, usedLastMinute: used(), pausedForMs: Math.max(0, pausedUntil - Date.now()), cached: cache.size });
  const respond = (status, body) => new Response(body, { status, headers: { "content-type": "application/json" } });

  globalThis.fetch = async function cgGatedFetch(input, init) {
    let url;
    try {
      url = new URL(typeof input === "string" ? input : input?.url || String(input));
    } catch {
      return base(input, init);
    }
    if (url.hostname !== HOST || (init?.method && init.method.toUpperCase() !== "GET")) return base(input, init);
    let prio = "normal";
    let headers = init?.headers;
    if (headers) {
      const h = new Headers(headers);
      const p = h.get("x-pr-prio");
      if (p && SHARE[p] != null) prio = p;
      h.delete("x-pr-prio");
      headers = h;
    }
    if (limit < MAX && Date.now() - changedAt > 6 * 60000) {
      limit++;
      changedAt = Date.now();
    }
    const key = url.toString();
    const hit = cache.get(key);
    const age = hit ? Date.now() - hit.ts : Infinity;
    if (age < ttlFor(url.pathname)) {
      stats.reused++;
      return respond(200, hit.body);
    }
    if (inflight.has(key)) {
      const r = await inflight.get(key);
      return respond(r.status, r.body);
    }
    if (!free(prio)) {
      const until = Date.now() + WAIT_MS[prio];
      while (!free(prio) && Date.now() < until && pausedUntil < until) await new Promise((r) => setTimeout(r, 300));
      if (inflight.has(key)) {
        const r = await inflight.get(key);
        return respond(r.status, r.body);
      }
      if (!free(prio)) {
        stats.refused[prio]++;
        if (hit && age < STALE_MAX) {
          stats.old++;
          return respond(200, hit.body);
        }
        return respond(429, '{"error":"rate limited (gate)"}');
      }
    }
    sent.push(Date.now());
    stats.real++;
    const job = (async () => {
      try {
        const { next, signal, ...rest } = init || {};
        const res = await base(key, { ...rest, headers, cache: "no-store", signal: AbortSignal.timeout(/\/coins\/list/.test(key) ? 30000 : 12000) });
        const body = await res.text();
        // the robots keep what they read themselves; a very big answer (the full coin list) isn't kept here either
        if (res.ok && prio !== "back" && body.length < 1500000) {
          cache.delete(key);
          cache.set(key, { body, ts: Date.now() });
        } else if (res.status === 429) {
          const wait = Math.min(120, Math.max(20, Number(res.headers.get("retry-after")) || 60));
          pausedUntil = Date.now() + wait * 1000;
          limit = Math.max(MIN, Math.floor(limit * 0.75));
          changedAt = Date.now();
          stats.r429++;
          stats.last429 = new Date().toISOString();
        }
        if (!res.ok && hit && age < STALE_MAX) return { status: 200, body: hit.body };
        return { status: res.status, body };
      } catch {
        if (hit && age < STALE_MAX) return { status: 200, body: hit.body };
        return { status: 503, body: '{"error":"unreachable"}' };
      }
    })();
    inflight.set(key, job);
    try {
      const r = await job;
      return respond(r.status, r.body);
    } finally {
      inflight.delete(key);
      while (cache.size > 60) cache.delete(cache.keys().next().value);
    }
  };
}
