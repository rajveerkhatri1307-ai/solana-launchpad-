"use client";
// The coin tables' link icons (website, X, Telegram under a coin's name): asked of /api/coin-links for the rows on screen, bundled
// every 250 ms, kept in memory and in localStorage (pr_links_v1, a data cache: 1 day for coins with links, 30 min for none).
import { useEffect, useState } from "react";

const KEY = "pr_links_v1";
const mem = new Map(); // key -> { l: [w, x, t], at }
const subs = new Map(); // key -> Set(fn)
const queue = new Set();
let timer = null;
let loaded = false;
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const linkKey = (a) => (SOL.test(String(a || "")) ? String(a) : String(a || "").toLowerCase());
const fresh = (v) => v && Date.now() - v.at < (v.l.some(Boolean) ? 86400e3 : 1800e3);

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    for (const [k, v] of JSON.parse(localStorage.getItem(KEY) || "[]")) if (fresh(v)) mem.set(k, v);
  } catch {}
}
let saveT = null;
function save() {
  if (saveT) return;
  saveT = setTimeout(() => {
    saveT = null;
    try {
      localStorage.setItem(KEY, JSON.stringify([...mem].filter(([, v]) => fresh(v)).slice(-3000)));
    } catch {}
  }, 2000);
}
async function flush() {
  timer = null;
  const keys = [...queue].slice(0, 80);
  keys.forEach((k) => queue.delete(k));
  if (!keys.length) return;
  try {
    const r = await fetch("/api/coin-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) });
    const j = r.ok ? await r.json() : null;
    const got = j?.links || {};
    for (const k of keys) {
      const l = got[k];
      if (!l) continue; // not read yet (the server is reading its metadata): asked again when the row comes back on screen
      mem.set(k, { l, at: Date.now() });
      subs.get(k)?.forEach((fn) => fn(l));
    }
    save();
    // coins the server is still reading: one more try in a few seconds
    const later = keys.filter((k) => !got[k]);
    if (later.length) setTimeout(() => later.forEach(ask), 6000);
  } catch {}
  if (queue.size && !timer) timer = setTimeout(flush, 250);
}
function ask(k) {
  if (fresh(mem.get(k))) return;
  queue.add(k);
  if (!timer) timer = setTimeout(flush, 250);
}

/** [website, x, telegram] of a coin ("" = none), or null while unknown */
export function useCoinLinks(addr) {
  const k = addr ? linkKey(addr) : "";
  const [l, setL] = useState(() => {
    load();
    return (k && mem.get(k)?.l) || null;
  });
  useEffect(() => {
    if (!k) return undefined;
    load();
    const v = mem.get(k);
    if (v) setL(v.l);
    if (!fresh(v)) ask(k);
    let set = subs.get(k);
    if (!set) subs.set(k, (set = new Set()));
    set.add(setL);
    return () => set.delete(setL);
  }, [k]);
  return l;
}
