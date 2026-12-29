"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

// Coin logos in this browser: small copies (96 px, about 3 KB) from the site's logo robot
// (/api/logo-batch, a whole screen in one answer), remembered in IndexedDB, so a logo seen once is there
// in the first frame on every later visit.
const LOGOS = new Map(); // key -> data URL
const STATE = new Map(); // key -> "wait" (asked, no answer yet) | "soon" (the robot is fetching it) | "none"
const SUBS = new Map(); // key -> Set of redraw functions
const DB = "pr_logos_v1";
const KEEP = 1600;
const KEEP_MS = 14 * 86400000;

const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const logoKey = (addr) => {
  const a = String(addr || "").trim();
  return SOL.test(a) ? a : a.toLowerCase();
};

// `ver` moves whenever any logo arrives or is known to be missing (useLogoGate redraws on it, a few times a second at most)
let ver = 0;
const VER_SUBS = new Set();
let verTimer = null;
const tell = (key) => {
  SUBS.get(key)?.forEach((fn) => fn());
  if (verTimer || !VER_SUBS.size) return;
  verTimer = setTimeout(() => {
    verTimer = null;
    ver++;
    VER_SUBS.forEach((fn) => fn());
  }, 120);
};

// The logos on screen lately, also kept in localStorage: read before the first frame, so a returning
// visitor's table has them in the same frame as its rows (the IndexedDB copy above takes 0.3-1 s to read).
const HOT_KEY = "pr_logo_hot_v1";
const HOT_MAX = 140;
const HOT_CHARS = 520000;
const hot = new Map(); // key -> data URL, oldest first
function readHot() {
  try {
    const o = JSON.parse(localStorage.getItem(HOT_KEY) || "null");
    if (!o || typeof o !== "object") return;
    for (const [k, d] of Object.entries(o)) {
      if (typeof d !== "string" || !d.startsWith("data:image/")) continue;
      hot.set(k, d);
      LOGOS.set(k, d);
    }
  } catch {}
}
let hotTimer = null;
function noteHot(key) {
  const d = LOGOS.get(key);
  if (!d) return;
  if (hot.get(key) === d) {
    hot.delete(key);
    hot.set(key, d);
    return;
  }
  hot.delete(key);
  hot.set(key, d);
  if (hotTimer) return;
  hotTimer = setTimeout(() => {
    hotTimer = null;
    const keys = [...hot.keys()];
    let chars = 0;
    const out = {};
    for (let i = keys.length - 1; i >= 0 && Object.keys(out).length < HOT_MAX; i--) {
      const d1 = hot.get(keys[i]);
      if (chars + d1.length > HOT_CHARS) continue;
      chars += d1.length;
      out[keys[i]] = d1;
    }
    for (const k of keys) if (!(k in out)) hot.delete(k);
    try {
      localStorage.setItem(HOT_KEY, JSON.stringify(out));
    } catch {
      try {
        localStorage.removeItem(HOT_KEY);
      } catch {}
    }
  }, 2500);
}

// ---- saved between visits ----
let dbJob = null;
const db = () =>
  (dbJob ||= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("l");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
let loadJob = null;
export function loadSavedLogos() {
  return (loadJob ||= (async () => {
    const d = await db();
    if (!d) return;
    const rows = await new Promise((resolve) => {
      try {
        const out = [];
        const req = d.transaction("l").objectStore("l").openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return resolve(out);
          out.push([c.key, c.value]);
          c.continue();
        };
        req.onerror = () => resolve(out);
      } catch {
        resolve([]);
      }
    });
    const now = Date.now();
    const old = [];
    rows.sort((a, b) => (b[1]?.t || 0) - (a[1]?.t || 0));
    rows.forEach(([k, v], i) => {
      if (i >= KEEP || !v?.d || now - (v.t || 0) > KEEP_MS) {
        old.push(k);
        return;
      }
      if (!LOGOS.has(k)) {
        LOGOS.set(k, v.d);
        tell(k);
      }
    });
    if (old.length) {
      try {
        const st = d.transaction("l", "readwrite").objectStore("l");
        old.forEach((k) => st.delete(k));
      } catch {}
    }
  })().catch(() => {}));
}
let unsaved = new Map();
let saveTimer = null;
function saveSoon(key, d) {
  unsaved.set(key, { d, t: Date.now() });
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const rows = unsaved;
    unsaved = new Map();
    const base = await db();
    if (!base) return;
    try {
      const st = base.transaction("l", "readwrite").objectStore("l");
      rows.forEach((v, k) => st.put(v, k));
    } catch {}
  }, 1500);
}

// ---- asking the logo robot ----
const ASK_TIMES = new Map(); // key -> how often it was asked
let pending = new Set();
let askTimer = null;
function askSoon(ms = 60) {
  if (askTimer) return;
  askTimer = setTimeout(ask, ms);
}
async function ask() {
  askTimer = null;
  await Promise.race([loadSavedLogos(), new Promise((r) => setTimeout(r, 400))]);
  const keys = [...pending].filter((k) => !LOGOS.has(k)).slice(0, 48);
  pending.forEach((k) => (LOGOS.has(k) || keys.includes(k)) && pending.delete(k));
  if (pending.size) askSoon(30);
  if (!keys.length) return;
  keys.forEach((k) => ASK_TIMES.set(k, (ASK_TIMES.get(k) || 0) + 1));
  let j = null;
  try {
    const r = await fetch("/api/logo-batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }), cache: "no-store" });
    j = r.ok ? await r.json() : null;
  } catch {}
  const soon = new Set(j?.soon || []);
  const again = [];
  for (const k of keys) {
    const d = j?.logos?.[k];
    if (typeof d === "string" && d.startsWith("data:image/")) {
      LOGOS.set(k, d);
      STATE.delete(k);
      saveSoon(k, d);
    } else {
      STATE.set(k, soon.has(k) ? "soon" : "none");
      if (soon.has(k) && (ASK_TIMES.get(k) || 0) < 4) again.push(k);
    }
    tell(k);
  }
  if (again.length) {
    setTimeout(() => {
      again.forEach((k) => pending.add(k));
      askSoon();
    }, 2500 * (ASK_TIMES.get(again[0]) || 1));
  }
}

/** Marks a logo as needed on this screen (it is asked for with the others, in one request). */
export function wantLogo(key) {
  if (!key || LOGOS.has(key) || STATE.has(key)) return;
  STATE.set(key, "wait");
  pending.add(key);
  askSoon();
}

/** Logos that came with the table's first screen. */
export function seedLogos(map) {
  for (const [k0, d] of Object.entries(map || {})) {
    const k = logoKey(k0);
    if (LOGOS.has(k) || typeof d !== "string" || !d.startsWith("data:image/")) continue;
    LOGOS.set(k, d);
    STATE.delete(k);
    pending.delete(k);
    saveSoon(k, d);
    tell(k);
  }
}

export const savedLogo = (key) => LOGOS.get(key) || "";

// Pictures this browser loaded itself, for coins the robot couldn't get (IPFS gateways refuse the server's address but
// answer visitors): key -> the address that loaded (the picture is then in the browser's cache, so it shows at once)
const DIRECT = new Map();
const DIRECT_TRIED = new Map(); // key -> "wait" | "failed"
function pictureUrls(raw) {
  const u = String(raw || "").trim();
  const cid = u.startsWith("ipfs://") ? u.slice(7).replace(/^ipfs\//, "") : (u.match(/\/ipfs\/([^?#]+)/) || [])[1];
  if (cid) return ["https://gateway.pinata.cloud/ipfs/" + cid, "https://dweb.link/ipfs/" + cid];
  return /^https:\/\//.test(u) && u.length < 600 ? [u] : [];
}
function loadDirect(key, raw) {
  if (DIRECT.has(key) || DIRECT_TRIED.has(key)) return;
  const urls = pictureUrls(raw);
  if (!urls.length) return DIRECT_TRIED.set(key, "failed");
  DIRECT_TRIED.set(key, "wait");
  if (DIRECT_TRIED.size > 3000) DIRECT_TRIED.delete(DIRECT_TRIED.keys().next().value);
  const at = (i) => {
    if (i >= urls.length) {
      DIRECT_TRIED.set(key, "failed");
      return tell(key);
    }
    const img = new Image();
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      if (img.naturalWidth > 0) {
        DIRECT.set(key, urls[i]);
        if (DIRECT.size > 3000) DIRECT.delete(DIRECT.keys().next().value);
        tell(key);
      } else at(i + 1);
    };
    img.onerror = () => at(i + 1);
    img.src = urls[i];
  };
  at(0);
}

/** { src, state }: the stored logo ("" while there is none) and what is known about it. */
export function useStoredLogo(key, wanted = true) {
  const snap = useSyncExternalStore(
    (fn) => {
      if (!key) return () => {};
      if (!SUBS.has(key)) SUBS.set(key, new Set());
      SUBS.get(key).add(fn);
      return () => {
        SUBS.get(key)?.delete(fn);
        if (!SUBS.get(key)?.size) SUBS.delete(key);
      };
    },
    () => LOGOS.get(key) || (DIRECT.has(key) ? "url:" + DIRECT.get(key) : "") || STATE.get(key) || "",
    () => ""
  );
  useEffect(() => {
    if (wanted) wantLogo(key);
  }, [key, wanted]);
  const has = snap.startsWith("data:");
  useEffect(() => {
    if (wanted && has) noteHot(key);
  }, [key, wanted, has]);
  const direct = snap.startsWith("url:") ? snap.slice(4) : "";
  return { src: has ? snap : "", direct, state: has ? "ready" : direct ? "direct" : snap };
}

if (typeof window !== "undefined") {
  readHot();
  loadSavedLogos();
}

// A coin under 2 minutes old is shown with its logo, never with letters standing in while the picture loads (the owner's
// rule): its row waits until the logo is here or known to be missing, 40 s at most. Rows of older coins are never held.
const GATE_YOUNG = 120000;
const GATE_HOLD = 15000;
const GATE_ROWS = 40; // only rows near the top wait (and have their pictures fetched by this browser)
const firstSeen = new Map();
const bornOf = (c) => {
  const t = c?.createdAt ?? c?.pairCreatedAt;
  return typeof t === "number" ? t : Date.parse(t || "") || 0;
};
export function useLogoGate(list) {
  const v = useSyncExternalStore(
    (fn) => {
      VER_SUBS.add(fn);
      return () => VER_SUBS.delete(fn);
    },
    () => ver,
    () => 0
  );
  const [tick, setTick] = useState(0);
  const { out, next } = useMemo(() => {
    if (typeof window === "undefined" || !Array.isArray(list)) return { out: list, next: 0 };
    const now = Date.now();
    let held = null;
    let next = 0;
    list.forEach((c, i) => {
      if (i >= GATE_ROWS) return;
      const born = bornOf(c);
      if (!born || now - born > GATE_YOUNG) return;
      const k = logoKey(c?.baseToken?.address);
      if (!k || LOGOS.has(k) || DIRECT.has(k) || DIRECT_TRIED.get(k) === "failed") return;
      // the robot's copy is asked for, and this browser loads the picture itself at the same time
      loadDirect(k, c?.info?.imageUrl);
      if (!firstSeen.has(k)) {
        firstSeen.set(k, now);
        if (firstSeen.size > 3000) firstSeen.delete(firstSeen.keys().next().value);
      }
      const until = firstSeen.get(k) + GATE_HOLD;
      if (until <= now) return;
      wantLogo(k);
      (held ||= new Set()).add(i);
      next = next ? Math.min(next, until) : until;
    });
    return { out: held ? list.filter((_, i) => !held.has(i)) : list, next };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, v, tick]);
  useEffect(() => {
    if (!next) return undefined;
    const t = setTimeout(() => setTick((n) => n + 1), Math.max(50, next - Date.now() + 20));
    return () => clearTimeout(t);
  }, [next]);
  return out;
}
