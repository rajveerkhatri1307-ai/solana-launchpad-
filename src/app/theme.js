"use client";

// Dark mode is the site as designed; light mode adds class "light" to <html> (see lightTheme.css).
// The choice is saved in the browser. layout.js applies it before the first paint (no flash).
import { useSyncExternalStore } from "react";

export const THEME_KEY = "pr_theme";
const EVENT = "pr-theme";

export function getTheme() {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.classList.contains("light") ? "light" : "dark";
}

export function setTheme(t) {
  const light = t === "light";
  document.documentElement.classList.toggle("light", light);
  document.documentElement.style.colorScheme = light ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", light ? "#f9fcfd" : "#040a07");
  try { localStorage.setItem(THEME_KEY, light ? "light" : "dark"); } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => "dark");
}

// Inline colours (glows, chart canvases): green becomes cyan in light mode
const GREEN_RGB = /rgba?\(\s*(16,\s*185,\s*129|110,\s*231,\s*183|20,\s*184,\s*166|52,\s*211,\s*153|5,\s*150,\s*105|45,\s*212,\s*191|167,\s*243,\s*208|6,\s*95,\s*70|4,\s*120,\s*87)/g;
const CYAN = {
  "16,185,129": "6,182,212", "110,231,183": "103,232,249", "20,184,166": "34,211,238", "52,211,153": "34,211,238",
  "5,150,105": "8,145,178", "45,212,191": "34,211,238", "167,243,208": "165,243,252", "6,95,70": "14,116,144", "4,120,87": "14,116,144",
};
export function cyanize(css) {
  return css
    .replace(GREEN_RGB, (all, rgb) => all.replace(rgb, CYAN[rgb.replace(/\s/g, "")] || rgb))
    .replace(/rgba\(4,\s*10,\s*7,\s*0\)/g, "rgba(255,255,255,0)");
}

// Chart canvas colours for each mode (candles stay green/red: they show real up and down moves)
export function chartTheme(light) {
  return light
    ? {
        layout: { background: { type: "gradient", topColor: "#ffffff", bottomColor: "#f2fbfd" }, textColor: "#155e75", attributionLogo: false },
        grid: { vertLines: { color: "rgba(8,145,178,0.04)" }, horzLines: { color: "rgba(8,145,178,0.08)" } },
        crosshair: { vertLine: { color: "rgba(14,116,144,0.45)" }, horzLine: { color: "rgba(14,116,144,0.45)" } },
        rightPriceScale: { borderColor: "rgba(8,145,178,0.25)" },
        timeScale: { borderColor: "rgba(8,145,178,0.25)" },
      }
    : {
        layout: { background: { type: "gradient", topColor: "#05130d", bottomColor: "#020604" }, textColor: "#a7f3d0", attributionLogo: false },
        grid: { vertLines: { color: "rgba(16,185,129,0.035)" }, horzLines: { color: "rgba(16,185,129,0.06)" } },
        crosshair: { vertLine: { color: "rgba(167,243,208,0.4)" }, horzLine: { color: "rgba(167,243,208,0.4)" } },
        rightPriceScale: { borderColor: "rgba(16,185,129,0.22)" },
        timeScale: { borderColor: "rgba(16,185,129,0.22)" },
      };
}
