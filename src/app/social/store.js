"use client";

// What the X and Instagram pages already know, kept while the site is open: opening them, or going back to a tab, shows
// its posts at once and refreshes them behind. The first pages come in one small answer (/api/social?boot=1), asked for
// before the visitor gets here (page.js, or earlyScript.js when a link opens the Community page directly).
const K = { lists: new Map(), boot: null, at: 0, sums: null, warmed: new Set() };
const json = (u) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export const queryOf = (k, sort, cat = "", q = "") => new URLSearchParams({ k, sort, ...(cat ? { cat } : {}), ...(q ? { q } : {}) }).toString();
const first = { x: queryOf("x", "hot"), i: queryOf("i", "hot"), b: queryOf("b", "hot"), n: queryOf("n", "hot") };

export function remember(query, st) {
  K.lists.delete(query);
  K.lists.set(query, { ...st, at: Date.now() });
  if (K.lists.size > 40) K.lists.delete(K.lists.keys().next().value);
}
/** The posts of a list as last seen (half an hour at most), or null */
export function recall(query) {
  const v = K.lists.get(query);
  return v && Date.now() - v.at < 30 * 60000 ? v : null;
}
const take = (query, j) => {
  if (Array.isArray(j?.posts) && !recall(query)?.rows.length) remember(query, { rows: j.posts, more: Boolean(j.more), all: j.all || 0, ready: true });
};

/** Both pages' first posts and the sums, once a minute at most */
export function loadBoot() {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (K.boot && Date.now() - K.at < 60000) return K.boot;
  K.at = Date.now();
  const early = window.__prSocial;
  window.__prSocial = null;
  K.boot = (early || json("/api/social?boot=1")).then((j) => {
    if (!j?.x) {
      K.at = 0;
      return null;
    }
    K.sums = j.sums || K.sums;
    take(first.x, j.x);
    take(first.i, j.i);
    take(first.b, j.b);
    take(first.n, j.n);
    return j;
  });
  return K.boot;
}
export const lastSums = () => K.sums;

/** The first page of the other tabs, one by one while nothing else happens, so a tap on one shows it at once */
export function warmLists(queries) {
  if (typeof window === "undefined" || navigator.connection?.saveData) return () => {};
  let on = true;
  (async () => {
    for (const q of queries) {
      if (!on) return;
      if (recall(q) || K.warmed.has(q)) continue;
      await new Promise((r) => setTimeout(r, 350));
      if (!on) return;
      K.warmed.add(q);
      take(q, await json(`/api/social?${q}&from=0&n=24`));
    }
  })();
  return () => {
    on = false;
  };
}
