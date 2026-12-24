"use client";

import { chartFocused } from "./gtPriority";

// One queue for every GeckoTerminal request this browser makes. GeckoTerminal allows each
// visitor about 30 requests a minute; before this, charts, table sparklines and coin discovery
// all asked at once, went over the limit and charts came back empty. Now:
//  - at most ~26 requests a minute in total (a small burst, then one every ~2.3s),
//  - charts first (0), then sparklines and feeds (1), then background discovery (2),
//  - identical requests share one answer (cached 20s, deduplicated while in flight),
//  - a refusal (429, which browsers often report as a network error) pauses everyone 30s,
//  - each kind keeps headroom for the ones above it: in any 60s, background discovery stops at 10
//    requests and sparklines/feeds at 18, so a chart opened at any moment still has room,
//  - a request whose caller gave up (an AbortSignal: the visitor left that coin's chart) leaves the
//    queue before it is sent, so it never delays the chart opened next.
const GAP_MS = 2300;
const BURST = 6;
const CACHE_MS = 20000;
const HEADERS = { Accept: "application/json;version=20230302" };

export const GT_PRIORITY = { CHART: 0, NORMAL: 1, BACKGROUND: 2 };
const WINDOW_LIMIT = [26, 18, 10];
const sent = []; // send times in the last minute

const queues = [[], [], []];
const cache = new Map(); // url -> { at, res }
const inflight = new Map(); // url -> Promise
let tokens = BURST;
let lastRefill = Date.now();
let pausedUntil = 0;
let lastProbe = 0;
let probes = 0; // chart requests sent in the current 4s probe slot
let timer = null;

function refill() {
  const now = Date.now();
  tokens = Math.min(BURST, tokens + (now - lastRefill) / GAP_MS);
  lastRefill = now;
}

function schedule(delay) {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    pump();
  }, Math.max(0, delay));
}

function pump() {
  for (;;) {
    // While a coin's chart is open only its requests go out; the rest wait in their queues
    const qi = chartFocused() ? (queues[0].length ? 0 : -1) : queues.findIndex((x) => x.length);
    if (qi < 0) {
      if (chartFocused() && (queues[1].length || queues[2].length)) schedule(1000);
      return;
    }
    const now = Date.now();
    if (now < pausedUntil) {
      // A refusal pauses everyone, but a chart may try once every 4s: refusals caused by
      // background requests often clear long before the pause ends
      if (qi === 0 && (now - lastProbe > 4000 || probes < 2)) {
        if (now - lastProbe > 4000) { lastProbe = now; probes = 0; }
        probes += 1;
        sent.push(now);
        send(queues[0].shift(), true);
        continue;
      }
      return schedule(Math.min(pausedUntil - now, qi === 0 ? 4000 - (now - lastProbe) + 20 : Infinity));
    }
    while (sent.length && now - sent[0] > 60000) sent.shift();
    const limit = WINDOW_LIMIT[qi];
    if (sent.length >= limit) return schedule(60000 - (now - sent[sent.length - limit]) + 50);
    refill();
    if (tokens < 1) return schedule((1 - tokens) * GAP_MS);
    tokens -= 1;
    sent.push(now);
    const job = queues[qi].shift();
    send(job);
  }
}

async function send(job, probe = false) {
  const { url, resolve } = job;
  job.sentAt = Date.now();
  let res;
  try {
    const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    if (r.status === 429) pausedUntil = Date.now() + 30000;
    else if (probe && r.ok && pausedUntil) {
      pausedUntil = 0; // the refusal has cleared: send what's waiting now
      if (timer) { clearTimeout(timer); timer = null; }
      setTimeout(pump, 0);
    }
    res = { status: r.status, json: r.ok ? await r.json().catch(() => null) : null };
  } catch {
    // GeckoTerminal's 429 carries no CORS header, so the browser reports a network error
    pausedUntil = Math.max(pausedUntil, Date.now() + 20000);
    res = { status: 0, json: null };
  }
  if (res.json) cache.set(url, { at: Date.now(), res });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  resolve(res);
}

const GAVE_UP = { status: 0, json: null, aborted: true };

// { status, json }: status 200 with json on success, 429 or 0 when refused, other codes as sent.
// signal (optional): when it aborts while the request still waits in the queue, the request is
// dropped (unless another caller without a signal waits for the same answer).
export function gtRequest(url, priority = GT_PRIORITY.NORMAL, signal) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.res);
  if (signal?.aborted) return Promise.resolve(GAVE_UP);
  const queued = inflight.get(url);
  if (queued) {
    const job = queued.job;
    if (job && !job.sentAt) {
      if (!signal) job.keep = true;
      else watchAbort(job, signal);
    }
    return queued;
  }
  const job = { url, resolve: null, sentAt: 0, keep: !signal, signals: 0, q: Math.max(0, Math.min(2, priority)) };
  const p = new Promise((resolve) => {
    job.resolve = resolve;
    if (signal) watchAbort(job, signal);
    queues[job.q].push(job);
    if (timer && priority === GT_PRIORITY.CHART) {
      // a chart shouldn't wait out a timer set for a lower-priority job
      clearTimeout(timer);
      timer = null;
    }
    pump();
  }).finally(() => inflight.delete(url));
  p.job = job;
  inflight.set(url, p);
  return p;
}

// A queued job whose every caller gave up leaves the queue
function watchAbort(job, signal) {
  job.signals += 1;
  signal.addEventListener(
    "abort",
    () => {
      job.signals -= 1;
      if (job.sentAt || job.keep || job.signals > 0) return;
      const q = queues[job.q];
      const i = q.indexOf(job);
      if (i < 0) return;
      q.splice(i, 1);
      job.resolve(GAVE_UP);
    },
    { once: true }
  );
}

// The JSON body, or null when GeckoTerminal had nothing or refused
export async function gtJson(url, priority = GT_PRIORITY.NORMAL, signal) {
  return (await gtRequest(url, priority, signal)).json;
}
