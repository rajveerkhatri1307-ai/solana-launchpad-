"use client";

// A Bluesky post on the Community page, drawn by the site itself from what Bluesky's open API serves (api/blueskyPosts.js):
// the writer's name, the words, the pictures, a video, the article it shares and the post it quotes. Pictures and videos
// come from Bluesky's own servers (cdn.bsky.app, video.bsky.app), the way every Bluesky app shows them. Nothing on the card
// leads out of the site: a shared article shows its title, never a link.
import React, { memo, useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { ago } from "../WorldFeed";
import { BskyMark } from "./BskyMark";
import { hue, Words } from "./embeds";

const fit = (r) => Math.min(1.25, Math.max(0.45, Number(r) || 0.6));
let hlsOk = null;
const playsHls = () => {
  if (hlsOk == null) {
    try {
      hlsOk = Boolean(document.createElement("video").canPlayType("application/vnd.apple.mpegurl"));
    } catch {
      hlsOk = false;
    }
  }
  return hlsOk;
};

function Pictures({ im, big, onView }) {
  if (!im?.length) return null;
  const one = im.length === 1;
  return (
    <div className={`mt-2.5 grid gap-1 rounded-xl overflow-hidden ${one ? "" : "grid-cols-2"}`}>
      {im.map(([thumb, full, alt, r], i) => (
        <button key={i} type="button" onClick={onView} className="relative block w-full bg-white/[0.05]" style={one ? { aspectRatio: `1 / ${fit(r)}` } : { aspectRatio: im.length === 3 && i === 0 ? "1 / 1.02" : "1 / 1" }} aria-label={alt || "Open the picture"}>
          <img src={(big && full) || thumb} alt={alt || ""} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />
        </button>
      ))}
    </div>
  );
}

function Video({ vd, active }) {
  const [on, setOn] = useState(false);
  const box = useRef(null);
  const can = typeof document !== "undefined" && playsHls();
  // a video that leaves the screen stops
  useEffect(() => {
    if (!on || !box.current || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((e) => e.some((v) => !v.isIntersecting) && box.current?.querySelector("video")?.pause(), { threshold: 0 });
    io.observe(box.current);
    return () => io.disconnect();
  }, [on]);
  useEffect(() => {
    if (active === false) setOn(false);
  }, [active]);
  return (
    <div ref={box} className="relative mt-2.5 rounded-xl overflow-hidden bg-black" style={{ aspectRatio: `1 / ${fit(vd.r)}` }}>
      {on && can ? (
        <video src={vd.p} poster={vd.t || undefined} controls autoPlay playsInline className="absolute inset-0 w-full h-full" aria-label={vd.a || "Video"} />
      ) : (
        <button type="button" onClick={() => setOn(true)} className="absolute inset-0 w-full h-full group" aria-label={can ? "Play the video" : "Video"}>
          {vd.t && <img src={vd.t} alt={vd.a || ""} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />}
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid place-items-center w-14 h-14 rounded-full bg-black/60 text-white group-hover:scale-105 transition-transform">
              <Play className="w-6 h-6 ml-0.5" fill="currentColor" />
            </span>
          </span>
          {on && !can && <span className="absolute bottom-2 inset-x-2 text-center text-[11.5px] font-bold text-white/85 bg-black/70 rounded-lg px-2 py-1">This browser can&apos;t play Bluesky&apos;s videos. They play on phones and in Safari.</span>}
        </button>
      )}
    </div>
  );
}

export const BskyPost = memo(function BskyPost({ post, active, onView }) {
  const h = hue(post.by);
  const [long, setLong] = useState(false);
  const cut = (post.tx || "").length > 520 && !long && !active;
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
        <BskyMark className="w-4 h-4 shrink-0 text-[#1185fe]" />
      </div>
      {post.tx && (
        <p lang={post.lg} dir="auto" className="mt-2 text-[15px] leading-snug text-white/90 whitespace-pre-line break-words">
          <Words text={cut ? `${post.tx.slice(0, 480).trimEnd()}…` : post.tx} />
          {cut && (
            <button type="button" onClick={() => setLong(true)} className="ml-1 text-[13px] font-black text-fuchsia-300 hover:text-white">
              more
            </button>
          )}
        </p>
      )}
      <Pictures im={post.im} big={active} onView={onView} />
      {post.vd && <Video vd={post.vd} active={active} />}
      {post.ex && (
        <div className="mt-2.5 rounded-xl overflow-hidden border border-purple-500/25 bg-white/[0.03]">
          {post.ex.i && <img src={post.ex.i} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-36 object-cover" />}
          <div className="px-3 py-2">
            {post.ex.t && <p className="text-[13px] font-black text-white/90 leading-snug line-clamp-2">{post.ex.t}</p>}
            {post.ex.d && <p className="mt-0.5 text-[12px] text-purple-100/55 leading-snug line-clamp-2">{post.ex.d}</p>}
            {post.ex.h && <p className="mt-1 text-[11px] text-purple-100/40 truncate">{post.ex.h}</p>}
          </div>
        </div>
      )}
      {post.qt && (
        <div className="mt-2.5 rounded-xl border border-purple-500/25 px-3 py-2">
          <p className="text-[12.5px] font-black text-white/85 truncate">
            {post.qt.nm} <span className="font-bold text-purple-100/45">@{post.qt.by}</span>
          </p>
          <p dir="auto" className="mt-0.5 text-[13px] leading-snug text-white/80 whitespace-pre-line break-words line-clamp-6">
            <Words text={post.qt.tx} />
          </p>
        </div>
      )}
      <p className="mt-2 text-[12.5px] text-purple-100/50">{post.at ? new Date(post.at).toLocaleString(undefined, { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }) : ago(post.f)}</p>
    </div>
  );
});
