"use client";

// Real posts drawn by X's and Instagram's own embed code, in the visitor's browser. Their code is loaded only when one
// of these comes near the screen, a few posts at a time (the last one scrolled to first), and a post far away from the
// screen is taken down again (its height is kept), so thousands of posts can be scrolled without slowing the page.
import React, { useEffect, useRef, useState } from "react";
import { Instagram, ImageIcon, RotateCw } from "lucide-react";
import { browserEase } from "../speedWatch";
import { ago } from "../WorldFeed";
import { XMark } from "./xmark";

/* ---------- their code, loaded once ---------- */
const jobs = {};
function script(name, src, ready) {
  return (jobs[name] ||= new Promise((ok, no) => {
    const fail = () => {
      jobs[name] = null;
      no(new Error("blocked"));
    };
    if (ready()) return ok(ready());
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onerror = fail;
    document.head.appendChild(s);
    const t0 = Date.now();
    const t = setInterval(() => {
      const r = ready();
      if (r) {
        clearInterval(t);
        ok(r);
      } else if (Date.now() - t0 > 15000) {
        clearInterval(t);
        fail();
      }
    }, 60);
  }));
}
export const loadX = () => script("x", "https://platform.twitter.com/widgets.js", () => (window.twttr?.widgets?.createTweet ? window.twttr : null));
export const loadInsta = () => script("i", "https://www.instagram.com/embed.js", () => (window.instgrm?.Embeds?.process ? window.instgrm : null));

// a few at once, always the one nearest to the middle of the screen first
function lane(max) {
  let on = 0;
  let wait = [];
  const far = (j) => {
    const r = j.el?.getBoundingClientRect();
    return r ? Math.abs((r.top + Math.min(r.bottom, r.top + 600)) / 2 - window.innerHeight / 2) : 1e9;
  };
  const run = () => {
    wait = wait.filter((j) => !j.dead);
    while (on < max && wait.length) {
      let j = wait[0];
      for (const k of wait) if (far(k) < far(j)) j = k;
      wait = wait.filter((k) => k !== j);
      on++;
      j.f().finally(() => {
        on--;
        run();
      });
    }
  };
  return (el, f) => {
    const j = { el, f, dead: false };
    wait.push(j);
    // let the others of the same screen join first, so the nearest one really is first
    setTimeout(run, 30);
    return () => (j.dead = true);
  };
}
const laneX = lane(4);
const laneI = lane(4);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** true while the element is near the screen; false again only when it is far away */
function useNear(ref, force) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (force != null) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const a = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "700px 0px" });
    const b = new IntersectionObserver((e) => !e[e.length - 1].isIntersecting && setNear(false), { rootMargin: "2600px 0px" });
    a.observe(el);
    b.observe(el);
    return () => {
      a.disconnect();
      b.disconnect();
    };
  }, [ref, force]);
  return force != null ? force : near;
}

/* ---------- a post on X ---------- */
function PostText({ post, note }) {
  return (
    <div className="p-3.5">
      <div className="flex items-start gap-2.5">
        <span className="shrink-0 w-10 h-10 rounded-full bg-white/10 grid place-items-center font-black text-white text-sm">{(post.nm || post.by || "?").slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <p className="font-black text-white text-[14px] leading-tight truncate">{post.nm || post.by}</p>
          <p className="text-[12.5px] text-purple-100/55 truncate">
            @{post.by}
            {post.at ? ` · ${ago(post.at)}` : ""}
          </p>
        </div>
        <XMark className="w-4 h-4 text-white/70 shrink-0" />
      </div>
      {post.tx && (
        <p lang={post.lg} dir="auto" className="mt-2 text-[14.5px] leading-snug text-white/90 whitespace-pre-line break-words">
          {post.tx}
        </p>
      )}
      {note}
    </div>
  );
}
export function XPost({ post, active, onGone }) {
  const box = useRef(null);
  const host = useRef(null);
  const high = useRef(0);
  const near = useNear(box, active);
  const [st, setSt] = useState("text"); // text -> ready | blocked | gone
  const [ask, setAsk] = useState(() => browserEase() < 2); // a very slow device shows the text and loads the rest on a tap
  useEffect(() => {
    if (!near || !ask) return undefined;
    let dead = false;
    let slot = null;
    const stop = laneX(box.current, async () => {
      try {
        const t = await loadX();
        if (dead || !host.current) return;
        slot = document.createElement("div");
        host.current.appendChild(slot);
        const wide = Math.min(550, Math.max(250, host.current.clientWidth));
        const mine = slot;
        const job = t.widgets.createTweet(post.id, slot, { theme: document.documentElement.classList.contains("light") ? "light" : "dark", dnt: true, conversation: "none", align: "center", width: wide });
        const done = Promise.race([job, pause(40000).then(() => "slow")]).then(
          (made) => {
            if (dead) return;
            const frame = mine.querySelector("iframe");
            if (made === undefined || !frame || (made === "slow" && frame.offsetHeight < 60)) {
              mine.remove();
              setSt(made === undefined ? "gone" : "blocked");
              onGone?.(post, made === undefined);
            } else setSt("ready");
          },
          () => !dead && setSt("blocked")
        );
        await Promise.race([done, pause(8000)]); // a slow one keeps loading while the next one starts
      } catch {
        if (!dead) setSt("blocked");
      }
    });
    return () => {
      dead = true;
      stop();
      if (box.current) high.current = box.current.offsetHeight;
      slot?.remove();
      setSt("text");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, ask, post.id]);
  return (
    <div ref={box} className="relative min-w-0 soc-embed" style={!near && high.current ? { minHeight: high.current } : undefined}>
      <div ref={host} className={st === "ready" ? "" : "absolute inset-x-0 top-0 opacity-0 pointer-events-none overflow-hidden h-full"} aria-hidden={st !== "ready"} />
      {st !== "ready" && (
        <PostText
          post={post}
          note={
            !ask ? (
              <button type="button" onClick={() => setAsk(true)} className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black bg-white/10 text-white">
                <ImageIcon className="w-3.5 h-3.5" /> Show the full post
              </button>
            ) : st === "gone" ? (
              <p className="mt-2 text-[11.5px] text-purple-100/50">This post was deleted on X.</p>
            ) : st === "blocked" ? (
              <p className="mt-2 text-[11.5px] text-purple-100/50">{post.med ? "X's viewer didn't load here, so the pictures are missing." : "Shown as text: X's viewer didn't load here."}</p>
            ) : post.med ? (
              <div className="mt-2.5 h-44 rounded-xl bg-white/[0.05] grid place-items-center text-purple-100/40">
                <ImageIcon className="w-6 h-6 animate-pulse" />
              </div>
            ) : null
          }
        />
      )}
    </div>
  );
}

/* ---------- a post, a reel or an account on Instagram ---------- */
export function InstaEmbed({ link, account = false, active, tall = account ? 424 : 620, onGone }) {
  const box = useRef(null);
  const host = useRef(null);
  const high = useRef(0);
  const near = useNear(box, active);
  const [st, setSt] = useState("wait"); // wait -> ready | blocked
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!near) return undefined;
    let dead = false;
    let slot = null;
    const stop = laneI(box.current, async () => {
      try {
        const g = await loadInsta();
        if (dead || !host.current) return;
        slot = document.createElement("div");
        const q = document.createElement("blockquote");
        q.className = "instagram-media";
        q.setAttribute("data-instgrm-permalink", link);
        q.setAttribute("data-instgrm-version", "14");
        if (!account) q.setAttribute("data-instgrm-captioned", "");
        q.style.cssText = "margin:0;width:100%;min-width:0;max-width:100%;border:0;background:transparent";
        slot.appendChild(q);
        host.current.appendChild(slot);
        g.Embeds.process();
        const mine = slot;
        const done = (async () => {
          for (let i = 0; i < 260 && !dead; i++) {
            await pause(150);
            if ((mine.querySelector("iframe")?.offsetHeight || 0) > 150) return dead || setSt("ready");
          }
          if (dead) return undefined;
          mine.remove();
          setSt("blocked");
          return onGone?.();
        })();
        await Promise.race([done, pause(8000)]); // a slow one keeps loading while the next one starts
      } catch {
        if (!dead) setSt("blocked");
      }
    });
    return () => {
      dead = true;
      stop();
      if (box.current) high.current = box.current.offsetHeight;
      slot?.remove();
      setSt("wait");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, link, again]);
  return (
    <div ref={box} className="relative min-w-0 soc-embed soc-insta" style={!near && high.current ? { minHeight: high.current } : undefined}>
      <div ref={host} className={st === "ready" ? "" : "absolute inset-x-0 top-0 h-full overflow-hidden opacity-0 pointer-events-none"} aria-hidden={st !== "ready"} />
      {st !== "ready" && (
        <div className="grid place-items-center text-center px-5" style={{ minHeight: high.current || tall }}>
          {st === "blocked" ? (
            <div className="space-y-2 text-[12.5px] text-purple-100/60">
              <Instagram className="w-7 h-7 mx-auto text-pink-300/70" />
              <p>{account ? "Instagram didn't show this account here." : "Instagram didn't show this post here. It may be deleted, or your browser blocks Instagram."}</p>
              <button type="button" onClick={() => (setSt("wait"), setAgain((n) => n + 1))} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black bg-white/10 text-white">
                <RotateCw className="w-3.5 h-3.5" /> Try again
              </button>
            </div>
          ) : (
            <div className="space-y-2 text-[12px] text-purple-100/45">
              <Instagram className="w-7 h-7 mx-auto animate-pulse text-pink-300/60" />
              <p>Loading from Instagram</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
