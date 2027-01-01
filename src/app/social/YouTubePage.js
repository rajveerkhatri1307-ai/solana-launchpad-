"use client";

// Community → YouTube: crypto, gold and futures videos of the last 48 hours (api/ytLive.js, YouTube's official Data API), from
// Indian and worldwide market channels and a few searches. Each plays right here in YouTube's own player (youtube-nocookie, sandboxed:
// it can't open new windows or leave the site), never a link out. Coins and futures markets a video names get Buy / Long / Short.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flame, Clock, Eye, MessageCircle, Search, Radio, Loader2 } from "lucide-react";
import { MentionStrip, futuresIn, useMentionFinder } from "./mentions";

const NONE = [];
const PAGE = 24;
const SORTS = [
  ["hot", "For you", Flame],
  ["new", "Newest", Clock],
  ["top", "Most watched", Eye],
  ["talk", "Most discussed", MessageCircle],
];
const CATS = [
  ["", "Everything"],
  ["india", "India"],
  ["long", "Videos"],
  ["shorts", "Shorts"],
  ["t:b", "Bitcoin"],
  ["t:e", "Ethereum"],
  ["t:s", "Solana"],
  ["t:m", "Memecoins"],
  ["t:x", "XRP"],
  ["t:g", "Gold"],
  ["t:f", "Futures"],
  ["t:r", "Rules & ETFs"],
];

export function YtMark({ className = "w-6 h-6" }) {
  return (
    <svg viewBox="0 0 28 20" className={className} aria-hidden="true">
      <path d="M27.4 3.1A3.5 3.5 0 0 0 24.9.6C22.8 0 14 0 14 0S5.2 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.2 20 14 20 14 20s8.8 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5c.6-2.2.6-6.9.6-6.9s0-4.7-.6-6.9z" fill="#ff0033" />
      <path d="M11.2 14.3V5.7l7.3 4.3z" fill="#fff" />
    </svg>
  );
}

const short = (n) => (n >= 1e7 ? `${(n / 1e6).toFixed(0)}M` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n || 0));
const ago = (t) => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};
const clock = (d) => {
  if (!d) return "";
  const h = Math.floor(d / 3600);
  const m = Math.floor((d % 3600) / 60);
  const s = String(d % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

function useVideos(on, sort, cat, q) {
  const [st, setSt] = useState({ rows: NONE, more: false, ready: false, sums: null, all: 0 });
  const [n, setN] = useState(PAGE);
  useEffect(() => setN(PAGE), [sort, cat, q]);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      const qs = new URLSearchParams({ videos: "1", sort, cat, q, n: String(n) });
      fetch(`/api/yt-live?${qs}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => live && j && setSt({ rows: j.rows || NONE, more: Boolean(j.more), ready: true, sums: j.sums || null, all: j.all || 0, on: j.on }))
        .catch(() => live && setSt((x) => ({ ...x, ready: true, failed: true })));
    };
    read();
    const id = setInterval(read, 15000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [on, sort, cat, q, n]);
  return { ...st, grow: () => setN((x) => x + PAGE) };
}

const Video = memo(function Video({ v, playing, onPlay, find, onCoin }) {
  const words = `${v.t} ${v.tx || ""}`;
  const named = useMemo(() => (find && onCoin ? find(words, NONE, 3) : NONE), [find, onCoin, words]);
  const futures = useMemo(() => (onCoin ? futuresIn(words, 2) : NONE), [onCoin, words]);
  const isShort = v.d > 0 && v.d <= 60;
  return (
    <article className="soc-card min-w-0 rounded-2xl overflow-hidden border border-purple-500/25 bg-[#0b0614] flex flex-col">
      <div className="relative w-full bg-black" style={{ paddingTop: "56.25%" }}>
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
            title={v.t}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            className="absolute inset-0 w-full h-full border-0"
          />
        ) : (
          <button type="button" onClick={() => onPlay(v.id)} aria-label={`Play: ${v.t}`} className="group absolute inset-0 w-full h-full">
            {v.th ? <img src={v.th} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.visibility = "hidden")} className={`absolute inset-0 w-full h-full ${isShort ? "object-contain" : "object-cover"}`} /> : null}
            <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform group-hover:scale-110">
              <YtMark className="w-14 h-10 drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]" />
            </span>
            {v.live ? (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black text-white" style={{ background: "#ff0033" }}>
                <Radio className="w-3 h-3" /> LIVE{v.w ? ` · ${short(v.w)} watching` : ""}
              </span>
            ) : v.d ? (
              <span className="absolute right-2 bottom-2 px-1.5 py-0.5 rounded text-[11px] font-black font-mono text-white bg-black/80">{isShort ? "Short" : clock(v.d)}</span>
            ) : null}
          </button>
        )}
      </div>
      <div className="px-3 pt-2.5 pb-2 flex-1 min-w-0">
        <h3 className="font-black text-white text-[14px] leading-snug line-clamp-2">{v.t}</h3>
        <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-purple-100/60 min-w-0">
          {v.img ? <img src={v.img} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} className="w-5 h-5 rounded-full shrink-0" /> : null}
          <span className="font-bold text-purple-100/85 truncate">{v.ch}</span>
          {v.in ? <span className="shrink-0 text-[9.5px] font-black text-orange-300 border border-orange-400/40 rounded px-1">India</span> : null}
        </p>
        <p className="mt-1 text-[11px] text-purple-100/45">
          {v.live ? "Streaming now" : `${short(v.v)} views`} · {ago(v.at)}
          {v.cm ? ` · ${short(v.cm)} comments` : ""}
        </p>
      </div>
      <MentionStrip coins={named} futures={futures} onCoin={onCoin} />
    </article>
  );
});

export default function YouTubePage({ on = true, coins = NONE, onOpen }) {
  const [sort, setSort] = useState("hot");
  const [cat, setCat] = useState("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [playing, setPlaying] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 350);
    return () => clearTimeout(t);
  }, [typed]);
  useEffect(() => (on ? undefined : setPlaying("")), [on]);
  const vids = useVideos(on, sort, cat, q);
  const find = useMentionFinder(on ? coins : NONE);
  const onCoin = useCallback((c, side) => onOpen?.(side ? { ...c, tradeSide: side } : c), [onOpen]);
  const more = useRef(null);
  useEffect(() => {
    if (!more.current || !vids.more) return undefined;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && vids.grow(), { rootMargin: "600px" });
    io.observe(more.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vids.more, vids.rows.length]);
  const s = vids.sums;
  const pill = (active) => `shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black whitespace-nowrap border ${active ? "bg-fuchsia-500 border-fuchsia-400 text-black" : "bg-[#120a20]/70 border-purple-900/60 text-purple-100/75 hover:text-white"}`;

  return (
    <div className="space-y-3">
      <section className="comm-aura rounded-2xl">
        <div className="comm-inner relative overflow-hidden rounded-[14px] px-3.5 py-3 sm:px-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="comm-orb comm-orb-a" />
            <span className="comm-orb comm-orb-b" />
            <span className="comm-sweep" />
          </div>
          <div className="relative">
            <h1 className="flex items-center gap-2 font-black text-lg sm:text-xl text-white">
              <YtMark className="w-8 h-6 shrink-0" />
              <span className="comm-title">Crypto on YouTube</span>
            </h1>
            {s && (
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-purple-100/60">
                <span><b className="text-white">{s.videos.toLocaleString("en-IN")}</b> videos from the last 48 hours</span>
                <span><b className="text-white">{s.channels.toLocaleString("en-IN")}</b> channels</span>
                {s.india ? <span className="hidden sm:inline"><b className="text-white">{s.india.toLocaleString("en-IN")}</b> from India</span> : null}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {/* LIVE: only streams running now; a second tap goes back to every video */}
        <button
          type="button"
          onClick={() => setCat(cat === "live" ? "" : "live")}
          aria-pressed={cat === "live"}
          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-black whitespace-nowrap border ${cat === "live" ? "bg-[#ff0033] border-[#ff5470] text-white" : "bg-[#ff0033]/10 border-[#ff0033]/50 text-[#ff8095] hover:bg-[#ff0033]/20 hover:text-white"}`}
        >
          <span className="relative flex w-2 h-2">
            {s?.live ? <span className="absolute inset-0 rounded-full bg-current opacity-75 animate-ping" /> : null}
            <span className="relative w-2 h-2 rounded-full bg-current" />
          </span>
          LIVE{s ? <span className="opacity-80 tabular-nums">{s.live || 0}</span> : null}
        </button>
        {SORTS.map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setSort(id)} className={pill(sort === id)}>
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-purple-900/60 bg-[#0b0614]">
        <Search className="w-4 h-4 text-purple-100/45 shrink-0" />
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search videos, channels or coins" className="w-full bg-transparent outline-none text-[13px] text-white placeholder:text-purple-100/35" />
      </label>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {CATS.map(([id, label]) => (
          <button key={id || "all"} type="button" onClick={() => setCat(id)} className={`shrink-0 px-3 py-1 rounded-full text-[12px] font-bold whitespace-nowrap ${cat === id ? "bg-white text-black" : "text-purple-100/70 hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>

      {vids.rows.length ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {vids.rows.map((v) => (
            <Video key={v.id} v={v} playing={playing === v.id} onPlay={setPlaying} find={find} onCoin={onCoin} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-purple-500/20 bg-[#0b0614] p-8 text-center text-[13px] text-purple-100/60">
          {!vids.ready ? (
            <span className="inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> One moment…</span>
          ) : vids.on === false ? (
            "YouTube videos are being switched on. They appear here as soon as they are."
          ) : cat === "live" && !q ? (
            "No one is live right now. Streams show here the moment they start."
          ) : q ? (
            `Nothing found for "${q}".`
          ) : (
            "No videos here yet. New ones come in every few minutes."
          )}
        </div>
      )}
      {vids.more && (
        <div ref={more} className="py-4 text-center text-[12px] text-purple-100/45">
          <Loader2 className="inline w-4 h-4 animate-spin" />
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-purple-100/40">
        Videos belong to the people who made them and play in YouTube&apos;s own player. CreateCrypto doesn&apos;t make, pick or pay for them and
        isn&apos;t connected with YouTube. A video about a coin is not advice to buy it.
      </p>
    </div>
  );
}
