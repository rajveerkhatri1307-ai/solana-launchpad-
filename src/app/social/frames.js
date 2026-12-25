"use client";

// Instagram's and X's own frames of one post, placed directly and locked: nothing inside can open another page or window,
// so nobody ever leaves the site (`sandbox` without allow-popups and allow-top-navigation).
//   Instagram first comes without its scripts: the writer's name and the picture are in the page it sends, so they stand
//   there in about half a second with a third of the requests. Only a reel someone is looking at gets the frame with
//   scripts over it, because playing needs them.
//   The card is as tall as the post: a post's shape (picture height / width) is known for the posts looked at by hand
//   (api/instaShapes.json), else a frame with scripts tells it once and the site remembers it for everyone.
import { useEffect, useState } from "react";

const INSTA = "https://www.instagram.com";
const TWIT = "https://platform.twitter.com";
export const HEAD = 54; // the writer's line above the picture
export const TAIL = 154; // "View more on Instagram" and the buttons under it: cut off
export const PICTURE_ONLY = "";
export const LOCKED = "allow-scripts allow-same-origin";
export const instaUrl = (p) => `${INSTA}/${p.reel ? "reel" : "p"}/${p.id}/embed/`;
let xn = 0;
export const xUrl = (id, wide, light) => {
  const name = `cc-x-${++xn}`;
  return { name, url: `${TWIT}/embed/Tweet.html?${new URLSearchParams({ dnt: "true", embedId: name, frame: "false", hideCard: "false", hideThread: "true", id, lang: "en", theme: light ? "light" : "dark", width: `${wide}px` })}` };
};

const open = new Set(); // { el, fn }: Instagram's frames by their window, X's too
const I = { hearing: false, ok: 0, no: 0, shut: false, sent: false, asked: false, subs: new Set(), shapes: new Map() };
function hear() {
  if (I.hearing) return;
  I.hearing = true;
  window.addEventListener("message", (e) => {
    if (e.origin !== INSTA && e.origin !== TWIT) return;
    let d = e.data;
    if (typeof d === "string") {
      try {
        d = JSON.parse(d);
      } catch {
        return;
      }
    }
    let say = null;
    if (e.origin === INSTA) {
      const h = Number(d?.details?.height);
      if (d?.type === "MEASURE" && h > 0) say = { h };
    } else {
      const t = d?.["twttr.embed"];
      const m = String(t?.method || "").replace("twttr.private.", "");
      if (m === "resize") say = { h: Number(t.params?.[0]?.height) || 0 };
      else if (m === "rendered") say = { ready: true };
      else if (m === "no_results") say = { gone: true };
    }
    if (say) for (const f of open) if (f.el.contentWindow === e.source) f.fn(say);
  });
  // counts only, once a visit: tells the site whether Instagram opens in this kind of browser
  document.addEventListener("visibilitychange", () => {
    if (I.sent || document.visibilityState === "visible" || !(I.ok + I.no)) return;
    I.sent = true;
    const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
    try {
      navigator.sendBeacon("/api/social", JSON.stringify({ frames: { ok: I.ok, no: I.no, safari } }));
    } catch {}
  });
}
/** Hear what one frame says ({ h } its height, { ready }, { gone }). Returns the way to stop. */
export function watchFrame(el, fn) {
  hear();
  const f = { el, fn };
  open.add(f);
  return () => open.delete(f);
}

/** The shape of a post's picture: as told by the site, by a frame seen before, else what most of its kind have */
export const shapeOf = (p) => I.shapes.get(p.id) || p.r || (p.reel || p.pl ? 1.25 : 1);
/** A frame with scripts said how tall it is */
export function learnShape(p, r) {
  if (!(r > 0.4 && r < 1.45)) return false;
  const was = shapeOf(p);
  I.shapes.set(p.id, r);
  if (!p.r) {
    fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shape: p.key, r: Math.round(r * 1000) / 1000 }) }).catch(() => {});
  }
  return Math.abs(was - r) > 0.008;
}

/** Whether Instagram can be reached from this browser at all: a content blocker refuses this small question at once */
export function askInsta() {
  if (I.asked) return;
  I.asked = true;
  fetch(`${INSTA}/embed.js`, { mode: "no-cors", credentials: "omit" }).catch(() => navigator.onLine !== false && !I.ok && setShut(true));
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
/** true while Instagram refuses this browser: cards keep our own pictures and stop asking, until "Try again" */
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
  I.asked = false;
  setShut(false);
  askInsta();
}
