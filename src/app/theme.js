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
  if (meta) meta.setAttribute("content", light ? "#f8fcfa" : "#040a07");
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

// Inline colours (glows, chart canvases): in light mode greens stay green, the palest made a little deeper so they show on white
const GREEN_RGB = /rgba?\(\s*(16,\s*185,\s*129|110,\s*231,\s*183|20,\s*184,\s*166|52,\s*211,\s*153|5,\s*150,\s*105|45,\s*212,\s*191|167,\s*243,\s*208|6,\s*95,\s*70|4,\s*120,\s*87)/g;
const CYAN = {
  "16,185,129": "16,185,129", "110,231,183": "52,211,153", "20,184,166": "16,185,129", "52,211,153": "16,185,129",
  "5,150,105": "5,150,105", "45,212,191": "16,185,129", "167,243,208": "110,231,183", "6,95,70": "6,95,70", "4,120,87": "4,120,87",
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
        layout: { background: { type: "gradient", topColor: "#ffffff", bottomColor: "#f2fbf6" }, textColor: "#065f46", attributionLogo: false },
        grid: { vertLines: { color: "rgba(5,150,105,0.04)" }, horzLines: { color: "rgba(5,150,105,0.08)" } },
        crosshair: { vertLine: { color: "rgba(4,120,87,0.45)" }, horzLine: { color: "rgba(4,120,87,0.45)" } },
        rightPriceScale: { borderColor: "rgba(5,150,105,0.25)" },
        timeScale: { borderColor: "rgba(5,150,105,0.25)" },
      }
    : {
        layout: { background: { type: "gradient", topColor: "#05130d", bottomColor: "#020604" }, textColor: "#a7f3d0", attributionLogo: false },
        grid: { vertLines: { color: "rgba(16,185,129,0.035)" }, horzLines: { color: "rgba(16,185,129,0.06)" } },
        crosshair: { vertLine: { color: "rgba(167,243,208,0.4)" }, horzLine: { color: "rgba(167,243,208,0.4)" } },
        rightPriceScale: { borderColor: "rgba(16,185,129,0.22)" },
        timeScale: { borderColor: "rgba(16,185,129,0.22)" },
      };
}
