"use client";

// Instagram's own frame of one post, reel or account, placed directly (no Instagram script runs in this page). The frame
// says how tall it is; a post's frame ends with 154 px of buttons and an account's with 48 px, which are cut off, so a card
// ends where the picture ends. The account's name and picture stay on top, with their link.
// Nobody waits for it: until the frame is ready (or for good, when a browser or its blocker refuses Instagram) the card
// shows our own picture of it (Poster.js).
import { useEffect, useState } from "react";

export const TAIL = { post: 154, account: 48 };
const ORIGIN = "https://www.instagram.com";
export const frameUrl = (it) => (it.account ? `${ORIGIN}/${it.account}/embed/` : `${ORIGIN}/${it.reel ? "reel" : "p"}/${it.id}/embed/`);

const open = new Set(); // { el, fn }
const I = { hearing: false, ok: 0, no: 0, shut: false, sent: false, subs: new Set() };
function hear() {
  if (I.hearing) return;
  I.hearing = true;
  window.addEventListener("message", (e) => {
    if (e.origin !== ORIGIN) return;
    let d = e.data;
    if (typeof d === "string") {
      try {
        d = JSON.parse(d);
      } catch {
        return;
      }
    }
    const h = Number(d?.details?.height);
    if (d?.type !== "MEASURE" || !(h > 0)) return;
    for (const f of open) if (f.el.contentWindow === e.source) f.fn(h);
  });
  // counts only, once a visit: tells the site whether Instagram opens in this kind of browser
  const tell = () => {
    if (I.sent || document.visibilityState === "visible" || !(I.ok + I.no)) return;
    I.sent = true;
    const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
    try {
      navigator.sendBeacon("/api/social", JSON.stringify({ frames: { ok: I.ok, no: I.no, safari } }));
    } catch {}
  };
  document.addEventListener("visibilitychange", tell);
}
/** Follow one frame's height. Returns the way to stop. */
export function watchFrame(el, fn) {
  hear();
  const f = { el, fn };
  open.add(f);
  return () => open.delete(f);
}
export function noteFrame(ok) {
  if (ok) {
    I.ok++;
    if (I.shut) setShut(false);
  } else if (++I.no >= 3 && !I.ok) setShut(true);
}
function setShut(v) {
  I.shut = v;
  I.subs.forEach((f) => f(v));
}
/** true while Instagram refuses this browser: cards keep our own pictures and stop asking, until one opens or "Try again" */
export function useInstaShut() {
  const [v, setV] = useState(I.shut);
  useEffect(() => {
    I.subs.add(setV);
    setV(I.shut);
    return () => I.subs.delete(setV);
  }, []);
  return v;
}
export function askInstaAgain() {
  I.no = 0;
  setShut(false);
}
