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
// The first script asks for the 24-hour view (15-minute candles, chartOpen.js): a coin under 15 hours old opens
// on 1-minute candles and asks for its own.
export function takeEarly(coin, what, tf = "15m") {
  if (typeof window === "undefined" || (what === "chart" && tf !== "15m")) return null;
  const e = window.__prEarly;
  if (!e || !e[what] || Date.now() - e.t > 30000 || String(e.coin).toLowerCase() !== String(coin || "").toLowerCase()) return null;
  const p = e[what];
  e[what] = null;
  return p;
}
