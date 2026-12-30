"use client";

// Runs `fn` once, at the visitor's first touch, click, key, scroll or wheel (whichever comes first), or after
// `fallbackMs` at the latest. Heavy start-up work that nothing on the first screen needs (the wallet library, the
// other sections' code) waits for this, so the first seconds of a visit stay free for drawing the page and the
// live prices, and the work is done before the visitor's next move needs it.
const EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"];
export function onFirstUse(fn, fallbackMs = 20000) {
  if (typeof window === "undefined") return () => {};
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    stop();
    fn();
  };
  const t = setTimeout(go, fallbackMs);
  const stop = () => {
    clearTimeout(t);
    for (const e of EVENTS) window.removeEventListener(e, go, true);
  };
  for (const e of EVENTS) window.addEventListener(e, go, { capture: true, passive: true });
  return () => {
    done = true;
    stop();
  };
}

/** Asks the browser to download these code files into its cache at the lowest priority, without running them. */
export function prefetchFiles(files) {
  if (typeof document === "undefined" || !Array.isArray(files)) return;
  const have = new Set([...document.querySelectorAll("link[rel=prefetch],link[rel=preload],script[src]")].map((l) => l.href || l.src));
  for (const f of files) {
    const href = new URL("/_next/static/chunks/" + f, location.href).href;
    if (have.has(href)) continue;
    have.add(href);
    const l = document.createElement("link");
    l.rel = "prefetch";
    l.as = "script";
    l.href = href;
    document.head.appendChild(l);
  }
}
