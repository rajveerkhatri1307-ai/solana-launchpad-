"use client";

// Keeps the table's real 24h lines in this browser between visits, so every mini chart is
// drawn the moment its row appears; the server's fresh line replaces it within seconds.
// Only real recorded points are kept (a line is thinned to at most MAX_PTS of its own points,
// always keeping the first, last, highest and lowest), nothing is added.
const KEY = "pr_sparks_v1";
const MAX_PTS = 120;
const MAX_COINS = 450;
const DAY = 86400;

let saved = null;
let saveTimer = null;

function thin(pts) {
  if (pts.length <= MAX_PTS) return pts;
  let iMin = 0, iMax = 0;
  pts.forEach((p, i) => {
    if (p[1] < pts[iMin][1]) iMin = i;
    if (p[1] > pts[iMax][1]) iMax = i;
  });
  const keep = new Set([0, pts.length - 1, iMin, iMax]);
  const step = (pts.length - 1) / (MAX_PTS - 4);
  for (let k = 0; keep.size < MAX_PTS && k * step < pts.length; k++) keep.add(Math.round(k * step));
  return [...keep].sort((a, b) => a - b).map((i) => pts[i]);
}

function read() {
  if (saved) return saved;
  saved = {};
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "{}");
    const now = Date.now() / 1000;
    for (const [addr, v] of Object.entries(j || {})) {
      const pts = Array.isArray(v?.p) ? v.p.filter((p) => Array.isArray(p) && p[0] >= now - DAY && p[1] > 0) : [];
      // a line whose newest price is more than 6 hours old is no longer this coin's day
      if (pts.length >= 2 && now - pts.at(-1)[0] < 6 * 3600) saved[addr] = { p: pts, s: v.s || 0 };
    }
  } catch {}
  return saved;
}

// Lines saved from earlier visits: { addr: [[t, price], ...] }
export function storedSparks() {
  if (typeof window === "undefined") return {};
  const out = {};
  for (const [addr, v] of Object.entries(read())) out[addr] = v.p;
  return out;
}

function scheduleSave(s) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const keys = Object.keys(s).sort((a, b) => (s[b].s || 0) - (s[a].s || 0));
      for (const k of keys.slice(MAX_COINS)) delete s[k];
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      try { localStorage.removeItem(KEY); } catch {}
    }
  }, 1500);
}

export function rememberSparks(map) {
  if (typeof window === "undefined" || !map) return;
  const s = read();
  const now = Date.now();
  for (const [addr, pts] of Object.entries(map)) {
    if (Array.isArray(pts) && pts.length >= 2 && Array.isArray(pts[0])) s[addr] = { p: thin(pts), s: now };
  }
  scheduleSave(s);
}

// Lines the server withdrew (the coin's line moved to another pool, or was off its price): never drawn
// again from this browser's store
export function forgetSparks(keys) {
  if (typeof window === "undefined" || !keys?.length) return;
  const s = read();
  let n = 0;
  for (const k of keys) if (s[k]) { delete s[k]; n++; }
  if (n) scheduleSave(s);
}
