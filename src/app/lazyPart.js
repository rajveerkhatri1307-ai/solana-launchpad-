"use client";

import React, { useEffect, useState } from "react";
import { walletReady } from "./walletReady";
import { onFirstUse, prefetchFiles } from "./firstUse";

// A big section of the site (coin page, Pro Hub, Trade, Tools…) whose code loads after the market table, so
// the first screen needs less than half the download. Once loaded it renders at once, with no flash.
//
// After a deploy the server only has the new files: a tab opened before it can fail to load a section. Then
// it is asked for once more, and if that fails too the page reloads itself (at most once every 5 minutes),
// which brings the new version; the coin in the address bar opens again.
const RELOAD_KEY = "pr_lazy_reload";
function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) < 5 * 60000) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    window.location.reload();
  } catch {}
}

export function lazyPart(load, Loading = null) {
  let Comp = null;
  let job = null;
  // a section is drawn once the wallet library is in too (it loads alongside, see WalletContextProvider.js);
  // if that never comes (no connection), after 10 s the section shows anyway
  const wallet = () => Promise.race([walletReady(), new Promise((r) => setTimeout(r, 10000))]);
  const preload = () =>
    (job ||= load()
      .catch(() => new Promise((r) => setTimeout(r, 1200)).then(load))
      .then((m) => wallet().then(() => m))
      .then((m) => (Comp = m.default || m))
      .catch((e) => {
        job = null;
        throw e;
      }));
  function Part(props) {
    const [, redraw] = useState(0);
    useEffect(() => {
      if (Comp) return;
      let on = true;
      let tries = 0;
      let timer = null;
      // a failed load reloads the page once (a deploy replaced the files); when that was done in the last 5 minutes, it
      // is tried again a few times (right after a deploy the server can answer for a moment with old or missing files)
      const go = () =>
        preload()
          .then(() => on && redraw((n) => n + 1))
          .catch(() => {
            reloadOnce();
            if (on && ++tries < 6) timer = setTimeout(go, 3000 * tries);
          });
      go();
      return () => {
        on = false;
        clearTimeout(timer);
      };
    }, []);
    if (Comp) return <Comp {...props} />;
    return Loading ? <Loading {...props} /> : null;
  }
  Part.preload = () => preload().catch(() => {});
  return Part;
}

/** Loads sections one after another while the browser is idle, so opening one later is instant. Their files are
 *  downloaded (not run) once the page has loaded; running them waits for the visitor's first touch or scroll
 *  (firstUse.js), so the first seconds of a visit go to the page itself. */
export function preloadIdle(parts, startMs = 2500) {
  if (typeof window === "undefined" || navigator.connection?.saveData) return () => {};
  let stop = false;
  let cancelUse = () => {};
  const fetchFiles = () => {
    const all = Object.values(window.__prFiles || {}).flat();
    const idleFn = typeof requestIdleCallback === "function" ? (f) => requestIdleCallback(f, { timeout: 3000 }) : (f) => setTimeout(f, 300);
    idleFn(() => !stop && prefetchFiles(all));
  };
  if (document.readyState === "complete") setTimeout(fetchFiles, 1500);
  else window.addEventListener("load", () => setTimeout(fetchFiles, 1500), { once: true });
  const idle = (fn) => (typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 200));
  const next = (i) => {
    if (stop || i >= parts.length) return;
    idle(() => {
      if (stop) return;
      Promise.resolve(parts[i].preload()).finally(() => setTimeout(() => next(i + 1), 250));
    });
  };
  let t = null;
  cancelUse = onFirstUse(() => {
    t = setTimeout(() => next(0), Math.min(startMs, 600));
  }, 25000);
  return () => {
    stop = true;
    cancelUse();
    clearTimeout(t);
  };
}
