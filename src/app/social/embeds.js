"use client";

// Real posts, shown at once. A post on X: its text, writer and time come with the page (X's own embed service gives them),
// so it can be read immediately; a post with pictures, a video or a link is then drawn by X's own code. A post, reel or
// account on Instagram: our own picture of it first (Poster.js), Instagram's frame over it when that is ready (frames.js).
// Only what is near the screen is loaded, a few at a time (the last one scrolled to first), and taken down far away from it
// (its height is kept). Nothing ever waits for X or Instagram, and a refusal leaves the card as it is.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { ImageIcon, Instagram, Heart, MessageCircle, Repeat2 } from "lucide-react";
import { browserEase } from "../speedWatch";
import { ago } from "../WorldFeed";
import { postLink } from "../socialLinks";
import { XMark } from "./xmark";
import Poster from "./Poster";
import { TAIL, frameUrl, watchFrame, noteFrame, useInstaShut } from "./frames";

/** false while the page these cards belong to is kept ready behind another one: nothing new is started or taken down */
export const PaneOn = createContext(true);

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
const laneI = lane(5);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** true while the element is near the screen; false again only when it is far away */
function useNear(ref, force, warm) {
  const on = useContext(PaneOn);
  const [near, setNear] = useState(Boolean(warm));
  useEffect(() => {
    if (force != null || !on) return undefined;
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
  }, [ref, force, on]);
  return force != null ? force : near;
}

/* ---------- a post on X ---------- */
const away = { target: "_blank", rel: "noopener noreferrer nofollow" };
const hue = (s) => [...String(s || "")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
/** The text as written, with its @names and #tags leading where they lead on X */
function Words({ text }) {
  return String(text)
    .split(/([@#][\p{L}\p{N}_]{1,40})/u)
    .map((w, i, all) =>
      i % 2 && !/[\p{L}\p{N}_/.]$/u.test(all[i - 1]) ? (
        <a key={i} {...away} href={w[0] === "@" ? `https://x.com/${encodeURIComponent(w.slice(1))}` : `https://x.com/hashtag/${encodeURIComponent(w.slice(1))}`} className="soc-tag">
          {w}
        </a>
      ) : (
        w
      )
    );
}
const Act = ({ href, label, children }) => (
  <a {...away} href={href} aria-label={label} title={label} className="p-1.5 -m-1.5 rounded-full text-purple-100/45 hover:text-fuchsia-300">
    {children}
  </a>
);
function PostText({ post, whole, children }) {
  const h = hue(post.by);
  return (
    <div className="p-3.5">
      <div className="flex items-start gap-2.5">
        <span className="shrink-0 w-10 h-10 rounded-full grid place-items-center font-black text-sm" style={{ background: `linear-gradient(135deg, hsl(${h} 72% 46%), hsl(${(h + 48) % 360} 74% 38%))`, color: "#fff" }}>
          {(post.nm || post.by || "?").slice(0, 1).toUpperCase()}
        </span>
        <a {...away} href={`https://x.com/${post.by}`} className="min-w-0 flex-1 block">
          <span className="block font-black text-white text-[14px] leading-tight truncate">{post.nm || post.by}</span>
          <span className="block text-[12.5px] text-purple-100/55 truncate">@{post.by}</span>
        </a>
        <XMark className="w-4 h-4 text-white/70 shrink-0" />
      </div>
      {post.tx && (
        <p lang={post.lg} dir="auto" className="mt-2 text-[15px] leading-snug text-white/90 whitespace-pre-line break-words">
          <Words text={post.tx} />
        </p>
      )}
      {children}
      {whole && (
        <div className="mt-2.5 flex items-center gap-5 text-[12.5px] text-purple-100/50">
          <a {...away} href={postLink(post)} className="hover:underline mr-auto">
            {post.at ? new Date(post.at).toLocaleString(undefined, { hour: "numeric", minute: "2-digit", day: "numeric", month: "short", year: "numeric" }) : ago(post.f)}
          </a>
          <Act label="Reply" href={`https://x.com/intent/post?in_reply_to=${post.id}`}>
            <MessageCircle className="w-4 h-4" />
          </Act>
          <Act label="Repost" href={`https://x.com/intent/retweet?tweet_id=${post.id}`}>
            <Repeat2 className="w-4 h-4" />
          </Act>
          <Act label="Like" href={`https://x.com/intent/like?tweet_id=${post.id}`}>
            <Heart className="w-4 h-4" />
          </Act>
        </div>
      )}
    </div>
  );
}
const X_TAIL = 50; // X's frame ends with a "Read … replies" bar this tall
export function XPost({ post, active, onGone, warm }) {
  const box = useRef(null);
  const host = useRef(null);
  const high = useRef(0);
  const near = useNear(box, active, warm);
  const rich = Boolean(post.med || post.ln || !post.tx);
  const [st, setSt] = useState("text"); // text -> ready | blocked | gone
  const [cut, setCut] = useState(0);
  const [ask, setAsk] = useState(() => browserEase() < 2); // a very slow device shows the text and loads the rest on a tap
  useEffect(() => {
    if (!near || !ask || !rich) return undefined;
    let dead = false;
    let slot = null;
    let eye = null;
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
              return;
            }
            const fit = () => frame.offsetHeight > 120 && setCut(frame.offsetHeight - X_TAIL);
            fit();
            if (typeof ResizeObserver !== "undefined") (eye = new ResizeObserver(fit)).observe(frame);
            setSt("ready");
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
      eye?.disconnect();
      if (box.current) high.current = box.current.offsetHeight;
      slot?.remove();
      setSt("text");
      setCut(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, ask, rich, post.id]);
  const ready = st === "ready";
  return (
    <div ref={box} className="relative min-w-0 soc-embed overflow-hidden" style={ready && cut ? { height: cut } : rich && !near && high.current ? { minHeight: high.current } : undefined}>
      {rich && <div ref={host} className={ready ? "" : "absolute inset-x-0 top-0 opacity-0 pointer-events-none overflow-hidden h-full"} aria-hidden={!ready} />}
      {!ready && (
        <PostText post={post} whole={!rich || st !== "text" || !ask}>
          {rich && !ask ? (
            <button type="button" onClick={() => setAsk(true)} className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black bg-white/10 text-white">
              <ImageIcon className="w-3.5 h-3.5" /> Show the full post
            </button>
          ) : post.med && st === "text" ? (
            <div className="relative overflow-hidden mt-2.5 h-52 rounded-xl bg-white/[0.05]">
              <span aria-hidden="true" className="soc-shine" />
            </div>
          ) : null}
        </PostText>
      )}
    </div>
  );
}

/* ---------- a post, a reel or an account on Instagram ---------- */
export function InstaEmbed({ post, acc, active, warm, onOpen, onGone, note }) {
  const box = useRef(null);
  const frame = useRef(null);
  const shut = useInstaShut();
  const near = useNear(box, active, warm);
  const [on, setOn] = useState(false); // the frame is in the page
  const [h, setH] = useState(0); // as tall as the frame says
  const [no, setNo] = useState(false);
  const [again, setAgain] = useState(0);
  const loaded = useRef(0);
  const go = near && (active || !shut);
  useEffect(() => {
    if (!go) return undefined;
    let dead = false;
    let settle = null;
    const stop = laneI(box.current, () => {
      if (dead) return Promise.resolve();
      loaded.current = 0;
      setNo(false);
      setOn(true);
      return new Promise((free) => {
        const t0 = Date.now();
        settle = free;
        const t = setInterval(() => {
          if (dead) return clearInterval(t);
          const sinceLoad = loaded.current ? Date.now() - loaded.current : 0;
          if (frame.current?.dataset.h) {
            clearInterval(t);
            noteFrame(true);
            return free();
          }
          if (Date.now() - t0 > 6000) free(); // the next one may start; this one keeps loading
          if (sinceLoad > 7000 || Date.now() - t0 > 25000) {
            clearInterval(t);
            setOn(false);
            setNo(true);
            noteFrame(false);
            free();
            onGone?.();
          }
          return undefined;
        }, 200);
      });
    });
    return () => {
      dead = true;
      stop();
      settle?.();
      setOn(false);
      setH(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, again]);
  useEffect(() => {
    const el = frame.current;
    if (!on || !el) return undefined;
    let t = null;
    const stop = watchFrame(el, (tall) => {
      if (tall < 230) return;
      clearTimeout(t);
      // an account's frame first gives the height of its grey boxes, a moment later its own
      t = setTimeout(() => {
        el.dataset.h = String(tall);
        setH(tall);
      }, acc && !el.dataset.h ? 260 : 0);
    });
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [on, acc]);
  const it = acc ? { account: acc.u } : { id: post.id, reel: post.reel };
  const tail = acc ? TAIL.account : TAIL.post;
  return (
    <div className="ig-box min-w-0">
      <div ref={box} className={`relative overflow-hidden ${acc ? "ig-acc" : "ig-post"}`} style={h ? { height: h - tail } : undefined}>
        {(!h || no) && <Poster post={post} acc={acc} loading={on && !h} onOpen={active ? undefined : onOpen} />}
        {on && (
          <iframe
            key={again}
            ref={frame}
            src={frameUrl(it)}
            title={acc ? `${acc.n} on Instagram` : `A ${post.reel ? "reel" : "post"} from Instagram`}
            onLoad={() => (loaded.current = Date.now())}
            scrolling="no"
            allowFullScreen
            allow="encrypted-media; picture-in-picture; fullscreen"
            className="absolute left-0 top-0 w-full border-0"
            style={{ height: h || 620, background: "#fff", opacity: h ? 1 : 0, pointerEvents: h ? "auto" : "none" }}
          />
        )}
        {h > 0 && !acc && (
          <span aria-hidden="true" className="ig-corner absolute top-0 right-0 h-[53px] w-[144px] flex items-center justify-end pr-3">
            <Instagram className="w-5 h-5" style={{ color: "#db2777" }} />
          </span>
        )}
        {no && active && (
          <div className="absolute inset-x-0 bottom-0 p-3 text-center" style={{ background: "rgba(7,4,13,0.86)", color: "#fff" }}>
            <p className="text-[12.5px]">{note || "Instagram isn't answering this browser right now."}</p>
            <button type="button" onClick={() => setAgain((n) => n + 1)} className="mt-2 px-4 py-1.5 rounded-lg text-[12px] font-black" style={{ background: "#fff", color: "#111" }}>
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
