"use client";

// Small shared pieces of the Home pages: number formats, one shared poll per URL, and the links into the other
// sections (Trade tabs, Pro Hub tabs, Community categories). Kept light: the Home page is the site's first screen.
import { useEffect, useState } from "react";
import { cv, cs, curCode, isUsd, dollars } from "../currency";

const SUFFIX = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];
const INR_SUFFIX = [
  [1e12, " L Cr"],
  [1e7, " Cr"],
  [1e5, " L"],
  [1e3, "K"],
];
// $1.82T, $63.1B, $4.20M, $12.3K in the visitor's currency (currency.js; rupees as ₹1.51 L Cr, ₹45.8 L); a missing figure is "—"
export function money(v, given) {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  const n = given ? Number(v) : cv(Number(v));
  const sign = given || cs();
  const a = Math.abs(n);
  const sfx = !given && curCode() === "INR" ? INR_SUFFIX : SUFFIX;
  for (const [d, s] of sfx) {
    if (a >= d) {
      const x = a / d;
      return `${n < 0 ? "-" : ""}${sign}${x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)}${s}`;
    }
  }
  return `${n < 0 ? "-" : ""}${sign}${a.toLocaleString(curCode() === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: a >= 1 ? 2 : 6 })}`;
}

// The second figure under a big amount: the dollars behind it when the visitor's currency isn't the dollar ("$87,412"),
// nothing when it is (the main figure is already in dollars). `rate` is unused, kept for the callers.
export function rupees(usd, rate) {
  const n = Number(usd);
  if (isUsd() || !Number.isFinite(n)) return "";
  return n >= 1e7 ? money(n, "$") : dollars(n, n >= 100 ? 0 : n >= 1 ? 2 : 6);
}

export function ago(t, now = Date.now()) {
  const s = Math.max(1, Math.round((now - Number(t)) / 1000));
  if (!(Number(t) > 0)) return "";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

// Fear & Greed bands, as the Pro Hub's Market health card writes them
export function moodName(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  return n < 25 ? "Extreme fear" : n < 45 ? "Fear" : n < 55 ? "Neutral" : n < 75 ? "Greed" : "Extreme greed";
}

// One poll per URL for every part of the page that wants it; re-read every `every` ms while the tab is visible,
// first read after `delay` ms (so the coin rows of the first screen come first)
const FEEDS = new Map();
export function useFeed(url, every = 60000, delay = 0) {
  const [data, setData] = useState(() => FEEDS.get(url)?.data ?? null);
  useEffect(() => {
    if (!url) return undefined;
    let f = FEEDS.get(url);
    if (!f) {
      f = { data: null, at: 0, subs: new Set(), busy: false };
      FEEDS.set(url, f);
    }
    const feed = f;
    const sub = (d) => setData(d);
    feed.subs.add(sub);
    if (feed.data) setData(feed.data);
    const read = async () => {
      if (feed.busy || document.visibilityState !== "visible" || Date.now() - feed.at < every - 500) return;
      feed.busy = true;
      try {
        const r = await fetch(url, { cache: "no-store" });
        if (r.ok) {
          feed.data = await r.json();
          feed.at = Date.now();
          feed.subs.forEach((s) => s(feed.data));
        }
      } catch {
      } finally {
        feed.busy = false;
      }
    };
    const t0 = setTimeout(read, delay);
    const iv = setInterval(read, Math.max(3000, every));
    return () => {
      clearTimeout(t0);
      clearInterval(iv);
      feed.subs.delete(sub);
    };
  }, [url, every, delay]);
  return data;
}

/* ---------- links into the other sections ---------- */
const goto = (section) => window.dispatchEvent(new CustomEvent("pr:goto", { detail: section }));
export const openSection = (section) => goto(section);
// Trade → spot / futures / options
export function openTrade(tab = "spot") {
  window.__prOpenTrade = { tab, at: Date.now() };
  try {
    localStorage.setItem("pr_trade_tab", tab);
  } catch {}
  goto("trade");
  window.dispatchEvent(new CustomEvent("pr:trade"));
}
// Pro Hub → market / lab / ai (and one Market page)
export function openHub(tab = "market", desk = "") {
  try {
    localStorage.setItem("pr_hub_tab", tab);
    if (desk) sessionStorage.setItem("pr_hub_desk", desk);
  } catch {}
  goto("home");
}
// Community → callouts / x / insta / bsky / news (and one callouts tab)
export function openCommunity(cat = "callouts", tab = "") {
  try {
    localStorage.setItem("pr_comm_cat_v1", cat);
    if (tab) localStorage.setItem("pr_comm_tab_v1", tab);
  } catch {}
  goto("community");
}
