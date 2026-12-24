// One gatekeeper for the server's reads of pump.fun's trade feed (frontend-api-v3.pump.fun/trades/).
//
// The coin charts, the table's small charts (which also read whole days back), the live trade
// tape and the price check all read it. Together they asked faster than pump.fun allows, it
// answered 429, and an open chart then got no trades at all. This wraps fetch for that feed only:
//   - at most `limit` real requests per rolling minute (and a few per second, so a burst doesn't
//     trip pump.fun's own limit). The limit learns pump.fun's real one: a 429 lowers it by 20% (and
//     pauses everything for 15 s), every 5 quiet minutes raise it by 10% again, up to
//     PUMP_TRADES_PER_MIN (default 120). From Hostinger's shared address pump.fun allows far less
//     than from a home connection.
//   - callers say how urgent a read is (header x-pr-prio, removed before sending): "chart"
//     (someone has the chart open) > "warm" (the chart robot getting a likely chart ready) >
//     "line" (a small chart's newest trades) > "back" (reading a small chart's earlier hours).
//     Less urgent reads only use the part of the budget the urgent ones leave free, so an open
//     chart always finds a slot.
//   - identical reads in flight are merged; a newest page is reused for 2 s, an older page
//     (it never changes) for 5 minutes.
//   - a read the gate can't send now gets its last copy (newest page: up to 60 s old) or a
//     503 "busy"; callers keep what they already have.

const HOST = "frontend-api-v3.pump.fun";
const MAX = Math.max(30, Number(process.env.PUMP_TRADES_PER_MIN) || 120);
const MIN = 30;
// a chart someone has open may use all of it; the robot 60%, small charts 45% and their read back 30%
const SHARE = { chart: 1, warm: 0.6, line: 0.45, back: 0.3 };
const WAIT_MS = { chart: 4000, warm: 2500, line: 0, back: 0 };

export function installPumpGate() {
  if (globalThis.__pumpGateInstalled) return;
  globalThis.__pumpGateInstalled = true;

  const base = globalThis.fetch;
  const sent = []; // times of real requests in the last minute
  const cache = new Map(); // url -> { body, ts }
  const inflight = new Map(); // url -> Promise<{ status, body }>
  let limit = MAX;
  let changedAt = Date.now();
  let pausedUntil = 0;
  const zero = () => ({ chart: 0, warm: 0, line: 0, back: 0 });
  const stats = { real: 0, reused: 0, merged: 0, sent: zero(), refused: zero(), servedOld: 0, r429: 0, last429: null };

  const used = () => {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60000) sent.shift();
    return sent.length;
  };
  // per second: at most a 20th of the minute's limit (min 2), so the minute isn't spent in one burst
  const lastSecond = () => {
    const now = Date.now();
    let n = 0;
    for (let i = sent.length - 1; i >= 0 && now - sent[i] < 1000; i--) n++;
    return n;
  };
  const free = (prio) => Date.now() >= pausedUntil && used() < Math.floor(limit * SHARE[prio]) && lastSecond() < Math.max(2, Math.floor(limit / 20));
  globalThis.__pumpGateStats = () => ({
    ...stats,
    limitPerMin: limit,
    maxPerMin: MAX,
    usedLastMinute: used(),
    pausedForMs: Math.max(0, pausedUntil - Date.now()),
    cached: cache.size,
  });

  const respond = (status, body, note = "") =>
    new Response(body, { status, headers: { "content-type": "application/json", "x-pump-gate": note || "1" } });

  globalThis.fetch = async function pumpGatedFetch(input, init) {
    let url;
    try {
      url = new URL(typeof input === "string" ? input : input?.url || String(input));
    } catch {
      return base(input, init);
    }
    if (url.hostname !== HOST || !url.pathname.startsWith("/trades/") || (init?.method && init.method.toUpperCase() !== "GET")) {
      return base(input, init);
    }

    let prio = "line";
    let headers = init?.headers;
    if (headers) {
      const h = new Headers(headers);
      const p = h.get("x-pr-prio");
      if (p && SHARE[p] != null) prio = p;
      h.delete("x-pr-prio");
      headers = h;
    }

    // a quiet stretch: give back some of the budget a 429 took
    if (limit < MAX && Date.now() - changedAt > 5 * 60000) {
      limit = Math.min(MAX, Math.ceil(limit * 1.1));
      changedAt = Date.now();
    }

    const key = url.toString();
    const older = url.searchParams.has("cursor");
    const hit = cache.get(key);
    const age = hit ? Date.now() - hit.ts : Infinity;
    if (age < (older ? 300000 : 2000)) {
      stats.reused++;
      return respond(200, hit.body);
    }
    if (inflight.has(key)) {
      stats.merged++;
      const r = await inflight.get(key);
      return respond(r.status, r.body);
    }
    if (!free(prio)) {
      const until = Date.now() + WAIT_MS[prio];
      // waiting out a 15 s pause is pointless: only wait when a slot can open in time
      while (!free(prio) && Date.now() < until && pausedUntil < until) await new Promise((r) => setTimeout(r, 200));
      if (inflight.has(key)) {
        stats.merged++;
        const r = await inflight.get(key);
        return respond(r.status, r.body);
      }
      if (!free(prio)) {
        stats.refused[prio]++;
        if (hit && (older || age < 60000)) {
          stats.servedOld++;
          return respond(200, hit.body, "old");
        }
        return respond(503, '{"error":"busy (gate)"}', "busy");
      }
    }

    sent.push(Date.now());
    stats.real++;
    stats.sent[prio]++;
    const job = (async () => {
      try {
        const res = await base(key, { ...(init || {}), headers, cache: "no-store", signal: init?.signal || AbortSignal.timeout(8000) });
        const body = await res.text();
        if (res.ok) cache.set(key, { body, ts: Date.now() });
        if (res.status === 429) {
          pausedUntil = Date.now() + 15000;
          limit = Math.max(MIN, Math.floor(limit * 0.8));
          changedAt = Date.now();
          stats.r429++;
          stats.last429 = new Date().toISOString();
          if (hit && (older || age < 60000)) return { status: 200, body: hit.body };
        }
        return { status: res.status, body };
      } catch {
        if (hit && (older || age < 60000)) return { status: 200, body: hit.body };
        return { status: 503, body: '{"error":"unreachable"}' };
      }
    })();
    inflight.set(key, job);
    try {
      const r = await job;
      return respond(r.status, r.body);
    } finally {
      inflight.delete(key);
      while (cache.size > 300) cache.delete(cache.keys().next().value);
    }
  };
}
