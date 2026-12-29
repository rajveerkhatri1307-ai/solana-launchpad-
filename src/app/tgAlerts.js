"use client";

// Price alerts on the device (its own notifications, Web Push through /sw.js) and on Telegram, browser side (server:
// api/tgAlerts.js). Once either is on, this browser's alert list is sent to the server whenever it changes and every minute;
// the server checks it all day and answers what went off while the site was closed (marked reached here) and trailing stops'
// new highs. Keys: `pr_tg_alerts_v1` (Telegram), `pr_push_alerts_v1` (this device, with the server's public key it used).
import { useEffect, useRef, useState } from "react";
import { curCode } from "./currency";

const KEY = "pr_tg_alerts_v1";
const PKEY = "pr_push_alerts_v1";
const post = (body) =>
  fetch("/api/tg-alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(15000) })
    .then((r) => r.json())
    .catch(() => null);

export function tgLink() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v?.key ? v : null;
  } catch {
    return null;
  }
}
export function setTgLink(v) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event("pr:tglink"));
}
export function pushLink() {
  try {
    const v = JSON.parse(localStorage.getItem(PKEY) || "null");
    return v?.key ? v : null;
  } catch {
    return null;
  }
}
function setPushLink(v) {
  try {
    if (v) localStorage.setItem(PKEY, JSON.stringify(v));
    else localStorage.removeItem(PKEY);
  } catch {}
  window.dispatchEvent(new Event("pr:tglink"));
}
export function usePushLink() {
  const [link, setLink] = useState(null);
  useEffect(() => {
    const read = () => setLink(pushLink());
    read();
    window.addEventListener("pr:tglink", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("pr:tglink", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return link;
}

/** "ok" | "ios" (iPhone/iPad: only from the Home Screen app) | "no" (this browser has no push) */
export function pushSupport() {
  if (typeof window === "undefined") return "no";
  const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (ok) return "ok";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "no";
}
const swReg = () => navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready);
/** Asks the device's permission (inside a tap), subscribes and links: "on" | "denied" | "error". */
export async function enablePush() {
  try {
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") return perm === "denied" ? "denied" : "error";
    const [reg, info] = await Promise.all([swReg(), serverInfo()]);
    if (!info?.push) return "error";
    let sub = await reg.pushManager.getSubscription();
    if (sub && pushLink()?.vapid && pushLink().vapid !== info.push) (await sub.unsubscribe().catch(() => {}), (sub = null));
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: info.push });
    const r = await post({ op: "push", sub: sub.toJSON(), cur: curCode() });
    if (!r?.key) return "error";
    setPushLink({ key: r.key, vapid: info.push, at: Date.now() });
    return "on";
  } catch {
    return "error";
  }
}
export async function disablePush() {
  const l = pushLink();
  if (l) await post({ op: "off", key: l.key });
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {}
  setPushLink(null);
}
/** A notification from the open site itself (phones show them only through the service worker). */
export async function localNotify(title, body, url, tag) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/sw.js") : null;
    if (reg) return reg.showNotification(title, { body, tag, icon: "/logo.png", data: { url } });
    new Notification(title, { body, tag });
  } catch {}
}

export function useTgLink() {
  const [link, setLink] = useState(null);
  useEffect(() => {
    const read = () => setLink(tgLink());
    read();
    window.addEventListener("pr:tglink", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("pr:tglink", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return link;
}

let infoCache = null;
/** { on: the Telegram bot is switched on, push: the device notifications' public key }. One question per visit. */
export function serverInfo() {
  infoCache ||= fetch("/api/tg-alerts")
    .then((r) => r.json())
    .catch(() => {
      infoCache = null;
      return null;
    });
  return infoCache;
}
export const tgAlertsOn = () => serverInfo().then((j) => Boolean(j?.on));

const pack = (alerts) =>
  alerts.slice(0, 50).map((a) => ({ id: a.id, addr: a.addr, chain: a.chain || "", symbol: a.symbol, direction: a.direction, target: a.target, trail: a.trail || null, triggered: Boolean(a.triggered), hitPrice: a.hitPrice || 0, hitAt: a.hitAt || 0 }));

/** Keeps the server's copy of the alerts in step (page.js). */
export function useTgAlertSync(alerts, onHit, onRaise) {
  const tg = useTgLink();
  const dev = usePushLink();
  const ref = useRef({ alerts, onHit, onRaise });
  ref.current = { alerts, onHit, onRaise };
  const sig = JSON.stringify(pack(alerts || []).map((a) => [a.id, a.target, a.triggered]));
  // the server made a new key pair (its key file was lost): this device subscribes again by itself
  useEffect(() => {
    if (!dev?.key || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    serverInfo().then((i) => i?.push && dev.vapid && i.push !== dev.vapid && enablePush());
  }, [dev?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const links = [tg && ["tg", tg.key], dev && ["dev", dev.key]].filter(Boolean);
    if (!links.length) return undefined;
    let stop = false;
    const one = async ([kind, key]) => {
      const r = await post({ op: "sync", key, cur: curCode(), alerts: pack(ref.current.alerts || []) });
      if (stop || !r) return;
      if (r.linked === false) return kind === "tg" ? setTgLink(null) : setPushLink(null);
      const waiting = new Set((ref.current.alerts || []).filter((a) => !a.triggered).map((a) => a.id));
      const fired = (r.fired || []).filter((f) => waiting.has(f.id));
      if (fired.length) ref.current.onHit?.(fired);
      if (r.raised?.length) ref.current.onRaise?.(r.raised);
    };
    const go = () => Promise.all(links.map(one));
    const t = setTimeout(go, 1200);
    const every = setInterval(() => document.visibilityState === "visible" && go(), 60000);
    return () => {
      stop = true;
      clearTimeout(t);
      clearInterval(every);
    };
  }, [tg?.key, dev?.key, sig]);
}

/** Starts linking: a t.me link to the bot with a one-time code. */
export const tgStart = () => post({ op: "link", cur: curCode() });
export const tgCheck = (code) => post({ op: "check", code });
export const tgTest = (key) => post({ op: "test", key });
export const tgOff = (key) => post({ op: "off", key });
