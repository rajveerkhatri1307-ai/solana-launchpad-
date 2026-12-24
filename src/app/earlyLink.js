"use client";

// A link to a coin (/?coin=…) starts its requests in the page's very first script (earlyScript.js, placed in
// layout.js), while the site's code is still downloading. The page picks the answers up here instead of
// asking again, so the chart is usually ready the moment the page is.

/** The coin table's first screen, asked for in the page's first script (null when it wasn't). Once. */
export function takeHome() {
  if (typeof window === "undefined" || !window.__prHome) return null;
  const p = window.__prHome;
  window.__prHome = null;
  return p;
}

/** The early request for this coin ("pairs" | "chart" | "big"), once, or null when there was none. */
export function takeEarly(coin, what, tf = "1d") {
  if (typeof window === "undefined" || tf !== "1d") return null;
  const e = window.__prEarly;
  if (!e || !e[what] || Date.now() - e.t > 30000 || String(e.coin).toLowerCase() !== String(coin || "").toLowerCase()) return null;
  const p = e[what];
  e[what] = null;
  return p;
}
