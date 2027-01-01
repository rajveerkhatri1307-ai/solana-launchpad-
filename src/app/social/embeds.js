"use client";

// Real posts, shown at once, and never a way out of the site. A post on X: its text, writer and time come with the page
// (X's own embed service gives them), so it can be read immediately; a post with pictures, a video or a link is then drawn
// by X's own frame. A post or reel on Instagram: its picture comes from Instagram's own page of it without any scripts
// (about half a second); a reel in front of the visitor gets the frame that can play, and plays right here.
// Both frames are locked (frames.js): nothing in them can open X, Instagram or anything else. Only what is near the screen
// is loaded and it is taken down far away from it; a reel that leaves the screen stops.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { ImageIcon, Loader2, Play } from "lucide-react";
import { browserEase } from "../speedWatch";
import { ago } from "../WorldFeed";
import { XMark } from "./xmark";
import { InstaMark } from "./InstaMark";
import Poster from "./Poster";
import { HEAD, TAIL, PICTURE_ONLY, LOCKED, instaUrl, xUrl, watchFrame, shapeOf, learnShape, noteFrame, askInsta, useInstaShut } from "./frames";

/** false while the page these cards belong to is kept ready behind another one: nothing new is started or taken down */
export const PaneOn = createContext(true);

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
const laneX = lane(6);
const laneI = lane(10); // pictures only: light
const laneP = lane(2); // the ones that can play

/** true while the element is near the screen; false again only when it is far away */
function useNear(ref, force, warm) {
  const on = useContext(PaneOn);
  const [near, setNear] = useState(Boolean(warm));
  useEffect(() => {
    if (force != null || !on) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const a = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "1100px 0px" });
    const b = new IntersectionObserver((e) => !e[e.length - 1].isIntersecting && setNear(false), { rootMargin: "3000px 0px" });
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
export const hue = (s) => [...String(s || "")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
/** The text as written, with its @names, #tags and $tickers in colour */
export function Words({ text }) {
  return String(text)
    .split(/([@#$][\p{L}\p{N}_]{1,40})/u)
    .map((w, i, all) =>
      i % 2 && !/[\p{L}\p{N}_/.]$/u.test(all[i - 1]) && !/^\$\d/.test(w) ? (
        <span key={i} className="soc-tag">
          {w}
        </span>
      ) : (
        w
      )
    );
}
function PostText({ post, whole, children }) {
  const h = hue(post.by);
  return (
    <div className="p-3.5">
      <div className="flex items-start gap-2.5">
        <span className="shrink-0 w-10 h-10 rounded-full grid place-items-center font-black text-sm" style={{ background: `linear-gradient(135deg, hsl(${h} 72% 46%), hsl(${(h + 48) % 360} 74% 38%))`, color: "#fff" }}>
          {(post.nm || post.by || "?").slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 block">
          <span className="block font-black text-white text-[14px] leading-tight truncate">{post.nm || post.by}</span>
          <span className="block text-[12.5px] text-purple-100/55 truncate">@{post.by}</span>
        </span>
        <XMark className="w-4 h-4 text-white/70 shrink-0" />
      </div>
      {post.tx && (
        <p lang={post.lg} dir="auto" className="mt-2 text-[15px] leading-snug text-white/90 whitespace-pre-line break-words">
          <Words text={post.tx} />
        </p>
      )}
      {children}
      {whole && <p className="mt-2 text-[12.5px] text-purple-100/50">{post.at ? new Date(post.at).toLocaleString(undefined, { hour: "numeric", minute: "2-digit", day: "numeric", month: "short", year: "numeric" }) : ago(post.f)}</p>}
    </div>
  );
}
const X_TAIL = 84; // under the time, X's frame ends with a line of buttons and a "Read … replies" bar: cut off
export function XPost({ post, active, onGone, warm }) {
  const box = useRef(null);
  const frame = useRef(null);
  const high = useRef(0);
  const near = useNear(box, active, warm);
  const rich = Boolean(post.med || post.ln || !post.tx);
  const [ask, setAsk] = useState(() => browserEase() < 2); // a very slow device shows the text and loads the rest on a tap
  const [src, setSrc] = useState(null); // { name, url, wide }
  const [h, setH] = useState(0);
  const [st, setSt] = useState("text"); // text -> ready | blocked | gone
  useEffect(() => {
    if (!near || !ask || !rich) return undefined;
    let dead = false;
    let free = null;
    let quiet = null;
    let unhear = null;
    const stop = laneX(box.current, () => {
      if (dead || !box.current) return Promise.resolve();
      const wide = Math.min(550, Math.max(250, box.current.clientWidth));
      setSrc({ ...xUrl(post.id, wide, document.documentElement.classList.contains("light")), wide });
      return new Promise((ok) => {
        free = ok;
        setTimeout(ok, 5000); // a slow one keeps loading while the next one starts
        const t0 = Date.now();
        const wait = setInterval(() => {
          if (dead || !frame.current) return dead && clearInterval(wait);
          clearInterval(wait);
          let tall = 0;
          unhear = watchFrame(frame.current, (say) => {
            if (say.h > 120) setH((tall = say.h));
            if (say.ready || (say.h > 120 && Date.now() - t0 > 3000)) {
              if (tall) setSt("ready");
              clearTimeout(quiet);
              ok();
            }
            if (say.gone) {
              clearTimeout(quiet);
              setSt("gone");
              setSrc(null);
              onGone?.(post, true);
              ok();
            }
          });
          quiet = setTimeout(() => {
            if (dead || tall) return;
            setSt("blocked");
            setSrc(null);
            onGone?.(post, false);
          }, 30000);
        }, 16);
      });
    });
    return () => {
      dead = true;
      stop();
      free?.();
      unhear?.();
      clearTimeout(quiet);
      if (box.current) high.current = box.current.offsetHeight;
      setSrc(null);
      setSt("text");
      setH(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, ask, rich, post.id]);
  const ready = st === "ready" && h > 0;
  return (
    <div ref={box} className="relative min-w-0 overflow-hidden" style={ready ? { height: h - X_TAIL } : rich && !near && high.current ? { minHeight: high.current } : undefined}>
      {src && (
        <iframe
          key={src.name}
          ref={frame}
          src={src.url}
          sandbox={LOCKED}
          title={`A post by ${post.nm || post.by || "someone"} on X`}
          scrolling="no"
          allowFullScreen
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          className="absolute top-0 border-0"
          style={{ width: src.wide, left: "50%", marginLeft: -src.wide / 2, height: h || 600, opacity: ready ? 1 : 0, pointerEvents: ready ? "auto" : "none" }}
        />
      )}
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

/* ---------- a post or a reel on Instagram ---------- */
/** true once at least half of it has been on screen for a moment; false as soon as it is gone */
function useSeen(ref, on) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!on || !ref.current || typeof IntersectionObserver === "undefined") return setSeen(false);
    let t = null;
    const io = new IntersectionObserver(
      (e) => {
        const r = e[e.length - 1];
        clearTimeout(t);
        if (r.intersectionRatio >= 0.5) t = setTimeout(() => setSeen(true), 350);
        else if (r.intersectionRatio < 0.1) setSeen(false);
      },
      { threshold: [0, 0.1, 0.5] }
    );
    io.observe(ref.current);
    return () => {
      clearTimeout(t);
      io.disconnect();
      setSeen(false);
    };
  }, [ref, on]);
  return seen;
}
export function InstaEmbed({ post, active, warm, onOpen }) {
  const box = useRef(null);
  const play = useRef(null);
  const pane = useContext(PaneOn);
  const shut = useInstaShut();
  const near = useNear(box, active, warm);
  const [shape, setShape] = useState(() => shapeOf(post));
  const [pic, setPic] = useState(false); // the picture's frame is in the page
  const [there, setThere] = useState(false); // … and has answered
  const [asked, setAsked] = useState(false); // tapped before it could play
  const [live, setLive] = useState(0); // the frame that plays: 0 none, 1 coming, 2 here
  const [no, setNo] = useState(false);
  const [again, setAgain] = useState(0);
  const film = post.pl === 1 || (post.pl == null && Boolean(post.reel));
  // Phones never get the script-less picture frame: it can't say whether Instagram put the post in it, and from busy
  // shared mobile addresses Instagram often answers with an empty page or its login wall (a white box with links).
  // There the card shows our own picture until Instagram's full frame says it has drawn the post.
  const [phone] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px), (pointer: coarse)").matches);
  const quiet = typeof navigator !== "undefined" && Boolean(navigator.connection?.saveData);
  const go = near && !shut;
  const seen = useSeen(box, go && pane && (film || active || phone));
  const [held, setHeld] = useState(false); // a phone keeps a loaded post while it is near the screen
  useEffect(() => {
    if (!go) setHeld(false);
    else if (phone && seen) setHeld(true);
  }, [phone, seen, go]);
  const eager = active || (seen && browserEase() < 1 && !quiet);
  const wants = phone ? go && pane && ((held && !quiet) || active || asked) : go && seen && (eager || asked);

  // the picture
  useEffect(() => {
    if (!go) return undefined;
    askInsta();
    if (phone) return undefined;
    let dead = false;
    const stop = laneI(box.current, () => {
      if (!dead) setPic(true);
      return new Promise((ok) => setTimeout(ok, 900));
    });
    return () => {
      dead = true;
      stop();
      setPic(false);
      setThere(false);
    };
  }, [go, again, phone]);

  // the frame that plays
  useEffect(() => {
    if (!wants) return undefined;
    let dead = false;
    let unhear = null;
    let settle = null;
    const stop = laneP(box.current, () => {
      if (dead) return Promise.resolve();
      setNo(false);
      setLive(1);
      return new Promise((ok) => {
        settle = ok;
        const t0 = Date.now();
        let up = false;
        const t = setInterval(() => {
          if (dead) return clearInterval(t);
          if (!unhear && play.current) {
            unhear = watchFrame(play.current, ({ h }) => {
              if (dead || h < 230) return;
              const wide = play.current?.clientWidth || 0;
              if (wide && learnShape(post, (h - TAIL - HEAD) / wide)) setShape(shapeOf(post));
              if (up) return;
              up = true;
              noteFrame(true);
              // the picture inside it is drawn a moment after it says its height
              setTimeout(() => (!dead && setLive(2), ok()), 250);
            });
          }
          if (Date.now() - t0 > 6000) ok(); // the next one may start; this one keeps loading
          if (up || Date.now() - t0 > 25000) {
            clearInterval(t);
            if (up) return undefined;
            noteFrame(false);
            setLive(0);
            setNo(true);
            ok();
          }
          return undefined;
        }, 60);
      });
    });
    return () => {
      dead = true;
      stop();
      unhear?.();
      settle?.();
      setLive(0);
      setAsked(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wants, again, post.id]);

  const size = { height: `calc(100% + ${TAIL}px)`, background: there ? "#fff" : "transparent" };
  const title = `A ${film ? "reel" : "post"} from Instagram`;
  return (
    <div ref={box} className="relative overflow-hidden min-w-0">
      <div aria-hidden="true" style={{ paddingTop: `calc(${(shape * 100).toFixed(2)}% + ${HEAD}px)` }} />
      {(!(there || live === 2) || shut) && <Poster post={post} />}
      {pic && live < 2 && <iframe src={instaUrl(post)} sandbox={PICTURE_ONLY} title={title} tabIndex={-1} scrolling="no" onLoad={() => setThere(true)} className="absolute left-0 top-0 w-full border-0 pointer-events-none" style={size} />}
      {live > 0 && (
        <iframe
          ref={play}
          src={instaUrl(post)}
          sandbox={LOCKED}
          title={title}
          scrolling="no"
          allowFullScreen
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          className="absolute left-0 top-0 w-full border-0"
          style={{ ...size, background: live === 2 ? "#fff" : "transparent", opacity: live === 2 ? 1 : 0, pointerEvents: live === 2 ? "auto" : "none" }}
        />
      )}
      {(pic || live === 2) && !shut && (
        <span aria-hidden="true" className="ig-corner absolute top-0 right-0 h-[53px] w-[144px] flex items-center justify-end pr-3" style={there || live === 2 ? undefined : { opacity: 0 }}>
          <InstaMark className="w-6 h-6" />
        </span>
      )}
      {live < 2 && !(active && !film) && (
        <button type="button" onClick={() => (film && !shut ? (setAsked(true), no && setAgain((n) => n + 1)) : phone && no ? setAgain((n) => n + 1) : onOpen?.())} aria-label={film ? "Play this reel" : "See this post bigger"} className="absolute inset-0 grid place-items-center" style={{ cursor: film || onOpen ? "pointer" : "default" }}>
          {film && !shut && (
            <span className="soc-play grid place-items-center w-16 h-16 rounded-full" style={{ marginTop: HEAD }}>
              {asked ? <Loader2 className="w-7 h-7 animate-spin" /> : <Play className="w-7 h-7 ml-1" style={{ fill: "currentColor" }} />}
            </span>
          )}
        </button>
      )}
      {no && (active || asked || phone) && (
        <p className="absolute inset-x-0 bottom-0 p-3 text-center text-[12.5px] pointer-events-none" style={{ background: "rgba(7,4,13,0.86)", color: "#fff" }}>
          Instagram isn&apos;t sending this {film ? "reel" : "post"} right now. Tap to try again.
        </p>
      )}
    </div>
  );
}
