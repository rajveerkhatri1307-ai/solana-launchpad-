"use client";

// Speed guard, in the visitor's browser:
//  - Notices when this device can't keep up (long blocked moments, timers firing late, few frames a second)
//    and eases the page: first the decoration stops (glows, runners, shines), then live prices redraw every
//    2-3 seconds instead of every second. It goes back to normal once the page has been calm for a while.
//    No figure is ever changed or hidden by it.
//  - Tells the site once per visit how fast it really was here (/api/vitals: a few numbers, nothing else).
const KEY = "pr_ease_v1"; // a slow device starts eased next time too (for a day)
const W = { on: false, level: 0, subs: new Set(), long: 0, late: 0, busyRuns: 0, calmMs: 0, ups: 0, blocked: 0, worst: 0, eased: false, rows: null, tapAt: null, charts: [], sent: false };

/** 0 = normal, 1 = decoration off, live redraws every 2 s, 2 = every 3 s */
export const browserEase = () => W.level;
export const onBrowserEase = (fn) => {
  W.subs.add(fn);
  return () => W.subs.delete(fn);
};

let holds = 0;
function paint() {
  const level = Math.max(W.level, holds ? 1 : 0);
  try {
    if (level) document.documentElement.dataset.ease = String(level);
    else delete document.documentElement.dataset.ease;
  } catch {}
}
/** A window covers the page: the decoration behind it rests until the returned function is called. */
export function restDecor() {
  holds++;
  paint();
  return () => {
    holds = Math.max(0, holds - 1);
    paint();
  };
}

function setLevel(n) {
  const level = Math.max(0, Math.min(2, n));
  if (level === W.level) return;
  if (level > W.level) W.ups++;
  W.level = level;
  if (level) W.eased = true;
  paint();
  try {
    if (level) localStorage.setItem(KEY, String(Date.now()));
    else localStorage.removeItem(KEY);
  } catch {}
  W.subs.forEach((f) => f(level));
}

/** The coin table drew its first real rows. */
export function markRows() {
  if (W.rows == null && typeof performance !== "undefined") W.rows = Math.round(performance.now());
}
/** A coin page was opened (`fromLink`: the page itself was opened with the coin). */
export function markTap(fromLink = false) {
  if (typeof performance !== "undefined") W.tapAt = fromLink ? 0 : performance.now();
}
/** Real candles are on screen. */
export function markChart() {
  if (W.tapAt == null) return;
  if (W.charts.length < 10) W.charts.push(Math.round(performance.now() - W.tapAt));
  W.tapAt = null;
}

function send() {
  if (W.sent) return;
  W.sent = true;
  try {
    const n = performance.getEntriesByType("navigation")[0];
    const f = performance.getEntriesByName("first-contentful-paint")[0];
    navigator.sendBeacon?.(
      "/api/vitals",
      JSON.stringify({
        phone: window.matchMedia("(max-width: 767px)").matches ? 1 : 0,
        ttfb: n ? Math.round(n.responseStart) : null,
        fcp: f ? Math.round(f.startTime) : null,
        rows: W.rows,
        blocked: Math.round(W.blocked),
        worst: Math.round(W.worst),
        eased: W.eased ? 1 : 0,
        charts: W.charts,
      })
    );
  } catch {}
}

export function startSpeedWatch() {
  if (W.on || typeof window === "undefined") return () => {};
  W.on = true;
  const t0 = performance.now();
  try {
    if (Date.now() - Number(localStorage.getItem(KEY) || 0) < 864e5) setLevel(1);
  } catch {}
  let obs = null;
  try {
    obs = new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        W.long += e.duration;
        W.blocked += Math.max(0, e.duration - 50);
        W.worst = Math.max(W.worst, e.duration);
      }
    });
    obs.observe({ type: "longtask", buffered: true });
  } catch {}
  const visible = () => document.visibilityState === "visible";
  let last = performance.now();
  const beatId = setInterval(() => {
    const now = performance.now();
    if (visible()) W.late += Math.max(0, now - last - 550);
    last = now;
  }, 500);
  // frames a second, sampled for half a second in every window
  let fps = 60;
  const sampleFps = () => {
    let n = 0;
    const s = performance.now();
    const step = (t) => {
      n++;
      if (t - s < 500) requestAnimationFrame(step);
      else fps = (n / (t - s)) * 1000;
    };
    requestAnimationFrame(step);
  };
  let from = performance.now();
  const judge = setInterval(() => {
    const now = performance.now();
    const span = now - from;
    from = now;
    const share = Math.max(W.long, W.late) / span;
    W.long = 0;
    W.late = 0;
    // a window that was hidden, throttled or still loading says nothing about the device
    if (!visible() || span > 9000 || now - t0 < 9000) {
      W.busyRuns = 0;
      return;
    }
    const busy = share > 0.45 || fps < 18;
    if (busy) {
      W.busyRuns++;
      W.calmMs = 0;
      if (W.busyRuns >= 2) {
        W.busyRuns = 0;
        setLevel(W.level + 1);
      }
    } else {
      W.busyRuns = 0;
      W.calmMs = share < 0.15 ? W.calmMs + span : 0;
      // back to normal after a calm minute, longer each time it had to ease again; a third time it stays eased
      if (W.level && W.ups < 3 && W.calmMs > 60000 * Math.max(1, W.ups)) {
        W.calmMs = 0;
        setLevel(W.level - 1);
      }
    }
    sampleFps();
  }, 5000);
  const timer = setTimeout(send, 45000);
  const bye = () => {
    if (document.visibilityState === "hidden" && performance.now() - t0 > 3000) send();
  };
  document.addEventListener("visibilitychange", bye);
  return () => {
    W.on = false;
    obs?.disconnect();
    clearInterval(beatId);
    clearInterval(judge);
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", bye);
  };
}
