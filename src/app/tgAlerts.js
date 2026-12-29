"use client";

// Price alerts on Telegram, browser side (server: api/tgAlerts.js). Once linked, this browser's alert list is sent to the
// server whenever it changes and every minute; the server checks it all day and answers what went off while the site was
// closed (marked reached here) and trailing stops' new highs. The link key is kept in `pr_tg_alerts_v1`.
import { useEffect, useRef, useState } from "react";
import { curCode } from "./currency";

const KEY = "pr_tg_alerts_v1";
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

let onCache = null;
/** Is the site's bot switched on (TELEGRAM_BOT_TOKEN)? One question per visit. */
export function tgAlertsOn() {
  onCache ||= fetch("/api/tg-alerts")
    .then((r) => r.json())
    .then((j) => Boolean(j?.on))
    .catch(() => false);
  return onCache;
}

const pack = (alerts) =>
  alerts.slice(0, 50).map((a) => ({ id: a.id, addr: a.addr, chain: a.chain || "", symbol: a.symbol, direction: a.direction, target: a.target, trail: a.trail || null, triggered: Boolean(a.triggered), hitPrice: a.hitPrice || 0, hitAt: a.hitAt || 0 }));

/** Keeps the server's copy of the alerts in step (page.js). */
export function useTgAlertSync(alerts, onHit, onRaise) {
  const link = useTgLink();
  const ref = useRef({ alerts, onHit, onRaise });
  ref.current = { alerts, onHit, onRaise };
  const sig = JSON.stringify(pack(alerts || []).map((a) => [a.id, a.target, a.triggered]));
  useEffect(() => {
    if (!link?.key) return undefined;
    let stop = false;
    const go = async () => {
      const r = await post({ op: "sync", key: link.key, cur: curCode(), alerts: pack(ref.current.alerts || []) });
      if (stop || !r) return;
      if (r.linked === false) return setTgLink(null);
      const waiting = new Set((ref.current.alerts || []).filter((a) => !a.triggered).map((a) => a.id));
      const fired = (r.fired || []).filter((f) => waiting.has(f.id));
      if (fired.length) ref.current.onHit?.(fired);
      if (r.raised?.length) ref.current.onRaise?.(r.raised);
    };
    const t = setTimeout(go, 1200);
    const every = setInterval(() => document.visibilityState === "visible" && go(), 60000);
    return () => {
      stop = true;
      clearTimeout(t);
      clearInterval(every);
    };
  }, [link?.key, sig]);
}

/** Starts linking: a t.me link to the bot with a one-time code. */
export const tgStart = () => post({ op: "link", cur: curCode() });
export const tgCheck = (code) => post({ op: "check", code });
export const tgTest = (key) => post({ op: "test", key });
export const tgOff = (key) => post({ op: "off", key });
