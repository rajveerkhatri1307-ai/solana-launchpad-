// The list of the server's robots. Each one reports when it has worked (`beat`), so the site doctor
// (siteDoctor.js) sees one that has stopped and starts it again, and /admin shows them all in one place.
// Also the "ease" level set by the speed guard (speedGuard.js): 0 = normal, 1 = the server is busy (robots
// skip their background work), 2 = very busy (only what visitors are looking at right now).
// Kept on globalThis: every API route is bundled separately, but they all run in one process.
const R = (globalThis.__prRobots ||= new Map());

/** { id, name, job, everyMs, restart?: () => void, off?: reason it isn't running } */
export function registerRobot(def) {
  const old = R.get(def.id) || {};
  R.set(def.id, { runs: 0, errors: 0, restarts: 0, lastAt: 0, lastError: null, ...old, ...def, since: old.since || Date.now() });
}

export function beat(id, err = null) {
  const r = R.get(id);
  if (!r) return;
  r.lastAt = Date.now();
  r.runs++;
  if (err) {
    r.errors++;
    r.lastError = { at: Date.now(), text: String(err?.message || err).slice(0, 160) };
  }
}

export function robotState(r, now = Date.now()) {
  if (r.off) return "off";
  // robots that only work when there is something to do say themselves whether they are stuck
  if (typeof r.alive === "function") return r.alive() ? "working" : "stopped";
  const quiet = now - (r.lastAt || r.since);
  // a robot is late after several missed turns (never less than a minute: a busy server makes turns longer)
  return quiet > Math.max(60000, r.everyMs * 6) ? "stopped" : "working";
}

export function robotList() {
  const now = Date.now();
  return [...R.values()].map((r) => ({
    id: r.id,
    name: r.name,
    job: r.job,
    state: robotState(r, now),
    off: r.off || undefined,
    lastWorkedSecondsAgo: r.lastAt ? Math.round((now - r.lastAt) / 1000) : null,
    everySeconds: Math.round(r.everyMs / 1000),
    runs: r.runs,
    errors: r.errors,
    lastError: r.lastError,
    restarts: r.restarts,
  }));
}

/** Starts robots that have stopped again. Returns the names of the ones it restarted. */
export function reviveRobots() {
  const now = Date.now();
  const out = [];
  for (const r of R.values()) {
    if (robotState(r, now) !== "stopped" || typeof r.restart !== "function") continue;
    if (now - (r.restartedAt || 0) < 5 * 60000) continue;
    r.restartedAt = now;
    r.restarts++;
    try {
      r.restart();
      out.push(r.name);
    } catch (e) {
      r.lastError = { at: now, text: String(e?.message || e).slice(0, 160) };
    }
  }
  return out;
}

export const easeLevel = () => globalThis.__prEase?.level || 0;

// Big in-memory stores that can give memory back when the server runs short (speedGuard.js calls them)
const TRIM = (globalThis.__prTrim ||= new Map());
export const onMemoryShort = (id, fn) => TRIM.set(id, fn);
