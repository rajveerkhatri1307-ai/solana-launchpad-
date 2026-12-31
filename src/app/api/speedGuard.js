import crypto from "node:crypto";
// Speed guard robot (started in instrumentation.js): makes sure the site never hangs or loads late.
//   - Times every request the server answers, per route (median, slowest 5%, errors), and how long the
//     server's single thread was blocked (a blocked thread makes every visitor wait).
//   - When the server is busy it raises the "ease" level (robots.js): robots leave their background work
//     for later, so visitors' requests come first; memory running short makes the big caches give some back.
//   - Hears from visitors' browsers how fast the site really was for them (/api/vitals: numbers only, no
//     names, addresses or ids are kept).
//   - Remembers when the server was restarted and why it last crashed (temp file).
// Status: /api/speed-guard, card on /admin.
import http from "node:http";
import https from "node:https";
import dc from "node:diagnostics_channel";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import v8 from "node:v8";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { registerRobot, beat } from "./robots";

const FILE = path.join(os.tmpdir(), "createcrypto-starts-v1.json");
// Written every 30 s while the server runs (and on a normal exit): the next start reads it to tell how the last
// process ended: a new version, a normal stop, a crash, or killed without warning (the host's memory or idle limit)
const ALIVE = path.join(os.tmpdir(), "createcrypto-alive-v1.json"); // written every 10 s, with the peak memory since the last write
const BUILD = String(process.env.NEXT_PUBLIC_BUILD_STAMP || "");
// The memory the host lets this process use (cgroup limit), when it says: the process is killed past it, long
// before V8's own heap limit is reached
const CAP = (() => {
  try {
    const c = Number(process.constrainedMemory?.() || 0);
    return c > 64 * 1048576 && c < 2 ** 50 ? c : 0;
  } catch {
    return 0;
  }
})();
const TICK_MS = 5000;
const HOUR = 3600000;

const S = (globalThis.__prSpeed ||= {
  on: false,
  startedAt: 0,
  address: null, // where this server listens (the site doctor asks itself through it)
  routes: new Map(), // route -> { ring: [[t, ms, status]], i }
  open: 0, // requests being answered now
  samples: [], // [t, p99 ms, max ms] every 5 s, last 3 hours in minutes
  recent: [], // last few 5 s samples (ease decisions)
  calmSince: 0,
  cpu: null,
  cpuShare: null,
  easeLog: [],
  visits: [], // { t, phone, ttfb, fcp, rows, blocked, chart }
  visitsMinute: [0, 0],
  starts: [],
  lastCrash: null,
  trimmedAt: 0,
});
globalThis.__prEase ||= { level: 0, since: 0, reason: "" };

const routeName = (url = "/", method = "GET") => {
  const p = url.split("?")[0];
  if (p.startsWith("/_next/static/")) return "code and style files";
  if (p.startsWith("/api/")) return "/" + p.split("/").slice(1, 3).join("/");
  if (/\.(png|jpg|svg|ico|webp|gz|js|txt|xml|webmanifest)$/i.test(p)) return "pictures and other files";
  if (p.startsWith("/c/")) return "/c/<coin>";
  return p.length > 1 ? p.slice(0, 30) : `home page${method === "HEAD" ? " (check)" : ""}`;
};
// answers that stream for a long time by design
const STREAMS = new Set(["/api/ai-chat"]);

const SEEN = new WeakSet(); // requests already being timed (they can be heard in more than one way)
function noteAddress(server) {
  try {
    const a = server?.address?.();
    if (a && !S.address) S.address = a;
  } catch {}
}
function track(server, req, res, how) {
  if (SEEN.has(req)) return;
  SEEN.add(req);
  S.heard = { ...(S.heard || {}), [how]: (S.heard?.[how] || 0) + 1 };
  const t0 = performance.now();
  const doctor = Boolean(req.headers["x-pr-doctor"]);
  if (!S.address) noteAddress(server);
  const name = routeName(req.url, req.method);
  S.open++;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    S.open--;
    if (doctor) return;
    let r = S.routes.get(name);
    if (!r) {
      if (S.routes.size > 150) return;
      S.routes.set(name, (r = { ring: [], n: 0 }));
    }
    const row = [Date.now(), Math.round(performance.now() - t0), res.writableFinished ? res.statusCode : 499];
    if (r.ring.length < 400) r.ring.push(row);
    else r.ring[r.n % 400] = row;
    r.n++;
  };
  res.once("finish", end);
  res.once("close", end);
}

// The web server this process runs, found among its open handles: hosts start the site in their own way (Hostinger's
// runner listens on its own socket, not on port 3000), so neither its address nor its class can be taken for granted.
function findServer() {
  const list = typeof process._getActiveHandles === "function" ? process._getActiveHandles() : [];
  let n = 0;
  for (const h of list) {
    if (typeof h?.listenerCount !== "function" || typeof h.address !== "function" || !h.listenerCount("request")) continue;
    n++;
    noteAddress(h);
    if (h.__prTimed) continue;
    h.__prTimed = true;
    h.prependListener("request", (req, res) => {
      try {
        track(h, req, res, "server");
      } catch {}
    });
  }
  S.servers = n;
}

function watchRequests() {
  if (globalThis.__prHttpWatched) return;
  globalThis.__prHttpWatched = true;
  for (const ms of [500, 5000, 20000, 60000, 180000]) setTimeout(findServer, ms).unref?.();
  // Node's own announcement of each HTTP request, whatever started the server
  dc.subscribe("http.server.request.start", (m) => {
    try {
      track(m.server, m.request, m.response, "node");
    } catch {}
  });
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (ev, req, res) {
    if (ev === "request" && res) {
      try {
        track(this, req, res, "emit");
      } catch {}
    }
    return emit.apply(this, arguments);
  };
}

function setEase(level, reason) {
  const e = globalThis.__prEase;
  if (e.level === level) return;
  S.easeLog.push({ t: Date.now(), from: e.level, to: level, reason });
  if (S.easeLog.length > 60) S.easeLog.shift();
  Object.assign(e, { level, since: Date.now(), reason });
}

let hist = null;
function tick() {
  const now = Date.now();
  const p99 = Math.max(0, Math.round(hist.percentile(99) / 1e6) - 20);
  const max = Math.max(0, Math.round(hist.max / 1e6) - 20);
  hist.reset();
  S.recent.push([now, p99, max]);
  if (S.recent.length > 6) S.recent.shift();
  const last = S.samples.at(-1);
  if (last && now - last[0] < 60000) {
    last[1] = Math.max(last[1], p99);
    last[2] = Math.max(last[2], max);
  } else S.samples.push([now, p99, max]);
  if (S.samples.length > 180) S.samples.shift();

  const cpu = process.cpuUsage();
  if (S.cpu) S.cpuShare = Math.round(((cpu.user + cpu.system - S.cpu.sum) / 1000 / (now - S.cpu.t)) * 100);
  S.cpu = { sum: cpu.user + cpu.system, t: now };

  const heap = v8.getHeapStatistics();
  const rssNow = process.memoryUsage().rss;
  S.peakRss = Math.max(S.peakRss || 0, rssNow);
  const mem = Math.max(heap.used_heap_size / heap.heap_size_limit, CAP ? rssNow / CAP : 0);
  if (mem > 0.85 && now - S.trimmedAt > 60000) {
    S.trimmedAt = now;
    for (const fn of globalThis.__prTrim?.values() || []) {
      try {
        fn();
      } catch {}
    }
  }

  const busy = S.recent.slice(-3).filter((x) => x[1] > 200 || x[2] > 900).length;
  const level = globalThis.__prEase.level;
  if (p99 > 700 || mem > 0.93) setEase(2, mem > 0.93 ? "memory nearly full" : `thread blocked ${p99} ms`);
  else if (busy >= 2 || mem > 0.85) {
    if (level < 1) setEase(1, mem > 0.85 ? "memory getting full" : `thread blocked ${Math.max(p99, max)} ms`);
  }
  if (p99 > 200 || max > 900 || mem > 0.85) S.calmSince = 0;
  else S.calmSince ||= now;
  if (level > 0 && S.calmSince && now - S.calmSince > 30000) {
    setEase(level - 1, "calm again");
    S.calmSince = now;
  }
  beat("speed");
}

function noteAlive(exitCode) {
  try {
    const m = process.memoryUsage();
    const peak = Math.max(S.peakRss || 0, m.rss);
    S.peakRss = 0;
    fs.writeFileSync(
      ALIVE,
      JSON.stringify({ t: Date.now(), pid: process.pid, build: BUILD, rss: Math.round(m.rss / 1048576), peak: Math.round(peak / 1048576), heap: Math.round(m.heapUsed / 1048576), ext: Math.round(m.external / 1048576), exit: exitCode ?? null })
    );
  } catch {}
}

// How the previous process ended, judged from its last heartbeat
function previousEnd() {
  let a = null;
  try {
    a = JSON.parse(fs.readFileSync(ALIVE, "utf8"));
  } catch {}
  const now = Date.now();
  if (!a?.t) return { at: now, why: "first start seen" };
  const crashed = S.lastCrash && S.lastCrash.t >= a.t - 60000;
  const why =
    a.build && BUILD && a.build !== BUILD
      ? "new version deployed"
      : crashed
        ? "crashed (error in the code)"
        : a.exit != null
          ? `stopped normally (exit code ${a.exit})`
          : "killed without warning (host: memory or idle limit)";
  return { at: now, why, downS: Math.max(0, Math.round((now - a.t) / 1000)), lastRssMB: a.rss, peakRssMB: a.peak, lastHeapMB: a.heap, lastExternalMB: a.ext };
}

function noteStart() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    S.starts = (j.starts || []).filter((t) => Date.now() - t < 7 * 24 * HOUR).slice(-200);
    S.lastCrash = j.crash || null;
    S.ends = (j.ends || []).filter((e) => Date.now() - e.at < 7 * 24 * HOUR).slice(-60);
  } catch {}
  S.ends ||= [];
  S.ends.push(previousEnd());
  S.starts.push(Date.now());
  noteAlive();
  const beatAlive = setInterval(noteAlive, 10000);
  beatAlive.unref?.();
  process.on("exit", (code) => noteAlive(code));
  // A promise that fails with nobody waiting for it must never stop the server (Node's default is to exit):
  // counted and kept for the status page instead
  process.on("unhandledRejection", (e) => {
    S.rejections = (S.rejections || 0) + 1;
    S.lastRejection = { t: Date.now(), text: String(e?.stack || e?.message || e).slice(0, 500) };
  });
  const save = () => fs.writeFileSync(FILE, JSON.stringify({ starts: S.starts, crash: S.lastCrash, ends: S.ends }));
  try {
    save();
  } catch {}
  process.on("uncaughtExceptionMonitor", (e, origin) => {
    S.lastCrash = { t: Date.now(), origin, text: String(e?.stack || e).slice(0, 700) };
    try {
      save();
    } catch {}
  });
}

export function startSpeedGuard() {
  if (S.on) return;
  S.on = true;
  S.startedAt = Date.now();
  noteStart();
  watchRequests();
  hist = monitorEventLoopDelay({ resolution: 20 });
  hist.enable();
  registerRobot({ id: "speed", name: "Speed guard", job: "Times every answer, keeps the site from hanging and puts visitors before background work", everyMs: TICK_MS });
  const t = setInterval(tick, TICK_MS);
  t.unref?.();
}

// ---- what visitors' browsers saw (/api/vitals) ----
const int = (v, max) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Math.round(Number(v)) : null);
export function noteVisit(b) {
  const minute = Math.floor(Date.now() / 60000);
  if (S.visitsMinute[0] !== minute) S.visitsMinute = [minute, 0];
  if (++S.visitsMinute[1] > 400) return;
  const charts = (Array.isArray(b?.charts) ? b.charts : []).slice(0, 10).map((x) => int(x, 60000)).filter((x) => x != null);
  S.visits.push({
    t: Date.now(),
    phone: b?.phone ? 1 : 0,
    ttfb: int(b?.ttfb, 60000),
    fcp: int(b?.fcp, 60000),
    rows: int(b?.rows, 60000),
    blocked: int(b?.blocked, 600000),
    worst: int(b?.worst, 60000),
    eased: b?.eased ? 1 : 0,
    charts,
  });
  if (S.visits.length > 3000) S.visits.shift();
}

const q = (list, p) => {
  const a = list.filter((x) => x != null).sort((x, y) => x - y);
  return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null;
};
const seen = (list) => ({
  visits: list.length,
  firstAnswerMs: { median: q(list.map((v) => v.ttfb), 0.5), slowest10: q(list.map((v) => v.ttfb), 0.9) },
  firstPaintMs: { median: q(list.map((v) => v.fcp), 0.5), slowest10: q(list.map((v) => v.fcp), 0.9) },
  tableShownMs: { median: q(list.map((v) => v.rows), 0.5), slowest10: q(list.map((v) => v.rows), 0.9) },
  tapToChartMs: { count: list.flatMap((v) => v.charts).length, median: q(list.flatMap((v) => v.charts), 0.5), slowest10: q(list.flatMap((v) => v.charts), 0.9) },
  worstFreezeMs: { median: q(list.map((v) => v.worst), 0.5), slowest10: q(list.map((v) => v.worst), 0.9) },
  easedForSlowDevice: list.filter((v) => v.eased).length,
});

export function speedGuardStatus() {
  const now = Date.now();
  const heap = v8.getHeapStatistics();
  const routes = [...S.routes.entries()].map(([route, r]) => {
    const rows = r.ring.filter((x) => now - x[0] < HOUR);
    const ms = rows.map((x) => x[1]);
    return {
      route,
      answers: rows.length,
      medianMs: q(ms, 0.5),
      slowest5: q(ms, 0.95),
      errors: rows.filter((x) => x[2] >= 500).length,
      gaveUp: rows.filter((x) => x[2] === 499).length,
      streams: STREAMS.has(route) || undefined,
    };
  });
  const day = S.visits.filter((v) => now - v.t < 24 * HOUR);
  const lag = S.samples.filter((x) => now - x[0] < HOUR);
  return {
    running: S.on,
    upSince: S.startedAt ? new Date(S.startedAt).toISOString() : null,
    restarts24h: Math.max(0, S.starts.filter((t) => now - t < 24 * HOUR).length - 1),
    // How each recent process ended (newest last): new version / crashed / stopped / killed by the host
    restartReasons24h: (S.ends || [])
      .filter((e) => now - e.at < 24 * HOUR && e.why !== "first start seen")
      .reduce((o, e) => ((o[e.why] = (o[e.why] || 0) + 1), o), {}),
    lastRestarts: (S.ends || []).slice(-8).map((e) => ({ ...e, at: new Date(e.at).toISOString() })),
    limits: globalThis.__prLimitHits ? { mode: "see visitor.js", wouldRefuse: globalThis.__prLimitHits } : null,
    // the server's use of the site's paid Solana server this hour, per robot (solanaRpc.js budgets)
    paidSolanaThisHour: Object.fromEntries([...(globalThis.__prRpcPaid || new Map())].filter(([, v]) => v.hour === Math.floor(Date.now() / 3600000)).map(([k, v]) => [k, v.n])),
    unhandledErrors: S.rejections ? { count: S.rejections, last: { at: new Date(S.lastRejection.t).toISOString(), text: S.lastRejection.text } } : null,
    lastCrash: S.lastCrash ? { at: new Date(S.lastCrash.t).toISOString(), text: S.lastCrash.text } : null,
    ease: { level: globalThis.__prEase.level, reason: globalThis.__prEase.reason, changes: S.easeLog.slice(-10).map((x) => ({ ...x, t: new Date(x.t).toISOString() })) },
    server: {
      answeringNow: S.open,
      cpuPercentOfOneCore: S.cpuShare,
      memoryMB: Math.round(process.memoryUsage().rss / 1048576),
      memoryCapMB: CAP ? Math.round(CAP / 1048576) : null,
      // where the memory is: V8's heap (JS objects) vs outside it (Buffers, images being decoded, native libraries)
      memoryParts: (() => {
        const m = process.memoryUsage();
        return { heapUsedMB: Math.round(m.heapUsed / 1048576), externalMB: Math.round(m.external / 1048576), arrayBuffersMB: Math.round(m.arrayBuffers / 1048576), otherMB: Math.round((m.rss - m.heapTotal - m.external) / 1048576) };
      })(),
      heapUsedMB: Math.round(heap.used_heap_size / 1048576),
      heapLimitMB: Math.round(heap.heap_size_limit / 1048576),
      blockedMsWorstLastHour: lag.length ? Math.max(...lag.map((x) => x[2])) : null,
      blockedMsTypical: q(lag.map((x) => x[1]), 0.5),
      minutesWithAHangLastHour: lag.filter((x) => x[2] > 500).length,
      cores: os.cpus()?.length || null,
      // how the host runs this program (to see that requests are timed and the robots reach the site)
      runs: { node: process.version, entry: path.basename(process.argv[1] || ""), listensOn: S.address ? (typeof S.address === "string" ? "a socket" : "a port") : "not found", serversFound: S.servers ?? null, requestsHeard: S.heard || null, robotsAskThrough: S.door || null },
    },
    slowestRoutes: routes.filter((r) => r.answers >= 3 && !r.streams).sort((a, b) => (b.slowest5 || 0) - (a.slowest5 || 0)).slice(0, 12),
    busiestRoutes: [...routes].sort((a, b) => b.answers - a.answers).slice(0, 8),
    routesWithErrors: routes.filter((r) => r.errors > 0),
    visitors24h: { phones: seen(day.filter((v) => v.phone)), computers: seen(day.filter((v) => !v.phone)) },
  };
}

// Where this server can be asked: its own address when it is known, else the port it was given, else the public site
// (some hosts let the program answer only through their own web server).
const SITE = (process.env.SITE_URL || "https://createcrypto.in").replace(/\/+$/, "");
function doors() {
  const out = [];
  const a = S.address;
  if (typeof a === "string" && a) out.push({ key: "socket", target: { socketPath: a } });
  else if (a?.port) out.push({ key: "port", target: { host: "127.0.0.1", port: a.port } });
  else if (Number(process.env.PORT)) out.push({ key: "env port", target: { host: "127.0.0.1", port: Number(process.env.PORT) } });
  if (process.env.NODE_ENV === "production") out.push({ key: "public site", site: true });
  // the one that answered last time first
  return S.door ? out.sort((x, y) => (y.key === S.door) - (x.key === S.door)) : out;
}
const NOT_HERE = /ECONNREFUSED|ENOENT|EACCES|EINVAL|ENOTSOCK|EPERM|ENOTFOUND|EAI_AGAIN/;

function askOnce(door, url, { method, text, timeoutMs, headers }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const done = (x) => resolve({ ms: Date.now() - t0, ...x });
    const opts = {
      path: url,
      method,
      headers: { accept: "application/json", "accept-encoding": "gzip", "x-pr-doctor": "1", "x-pr-self": selfToken(), ...(door.site ? {} : { host: "localhost" }), ...(text ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}), ...headers },
      timeout: timeoutMs,
    };
    const site = door.site ? new URL(SITE) : null;
    const lib = site ? (site.protocol === "http:" ? http : https) : http;
    const req = lib.request(site ? { ...opts, hostname: site.hostname, port: site.port || undefined } : { ...door.target, ...opts }, (res) => {
      const parts = [];
      let n = 0;
      res.on("data", (d) => {
        n += d.length;
        if (n < 6e6) parts.push(d);
      });
      res.on("end", async () => {
        let buf = Buffer.concat(parts);
        if (/gzip/.test(res.headers["content-encoding"] || "")) {
          const { gunzipSync } = await import("node:zlib");
          try {
            buf = gunzipSync(buf);
          } catch {}
        }
        const t = buf.toString("utf8");
        let json = null;
        try {
          json = JSON.parse(t);
        } catch {}
        done({ status: res.statusCode, json, text: json ? "" : t.slice(0, 2000), bytes: n });
      });
      res.on("error", (e) => done({ status: 0, error: e.message }));
    });
    req.on("timeout", () => req.destroy(new Error(`no answer in ${Math.round(timeoutMs / 1000)} s`)));
    req.on("error", (e) => done({ status: 0, error: e.message, notHere: NOT_HERE.test(`${e.code} ${e.message}`) }));
    if (text) req.write(text);
    req.end();
  });
}

// A random key known only to this process: the server's own robots send it, so per-visitor limits never count them
export function selfToken() {
  return (globalThis.__prSelfToken ||= crypto.randomUUID() + crypto.randomUUID());
}

/** Asks this same server for one of its own pages, the way a visitor would (site doctor, first screen, tools robot). */
globalThis.__prAskSelf = (...a) => askSelf(...a); // for code shared with the browser (tools/siteJson.js)
export async function askSelf(url, { method = "GET", body = null, timeoutMs = 20000, headers = {} } = {}) {
  if (!S.address) findServer();
  const text = body == null ? null : typeof body === "string" ? body : JSON.stringify(body);
  let last = { status: 0, error: "the server's own address isn't known yet", ms: 0 };
  for (const door of doors()) {
    last = await askOnce(door, url, { method, text, timeoutMs, headers });
    if (!last.notHere) {
      if (last.status) S.door = door.key;
      return last;
    }
  }
  return last;
}
