"use client";
// The small "LIVE" button at the bottom left: shown only while a big Indian crypto YouTuber is streaming (api/ytLive.js robot).
// A tap opens the stream in our own player (YouTube's privacy-enhanced embed) with the other live streams beside it; nothing leads out
// of the site. Asks /api/yt-live every 60 s while the tab is visible; hidden while a coin page is open (its Buy / Sell bar is there).
import { useEffect, useState } from "react";
import { X } from "lucide-react";

const ago = (t) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const viewers = (n) => (n >= 1e5 ? `${(n / 1e5).toFixed(1).replace(/\.0$/, "")}L` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n || 0));
const cleanId = (id) => (/^[A-Za-z0-9_-]{11}$/.test(String(id || "")) ? id : null);

export default function LiveButton({ hidden }) {
  const [live, setLive] = useState([]);
  const [open, setOpen] = useState(null); // video id
  useEffect(() => {
    let stop = false;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/yt-live", { cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        if (!stop && j) setLive((j.live || []).filter((x) => cleanId(x.id)));
      } catch {}
    };
    ask();
    const t = setInterval(ask, 60000);
    document.addEventListener("visibilitychange", ask);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);

  if (!live.length) return null;
  const top = live[0];
  const cur = live.find((x) => x.id === open);
  return (
    <>
      {!hidden && !open && (
        <button
          type="button"
          onClick={() => setOpen(top.id)}
          className="yt-live-btn fixed z-40 left-3 bottom-[calc(var(--mnav-h,64px)+12px)] md:bottom-4 md:left-4 inline-flex items-center gap-1.5 rounded-full border border-red-500/60 bg-[#1a0607]/95 pl-1 pr-3 py-1 text-[11px] font-bold text-red-100 shadow-lg hover:border-red-400 max-w-[60vw]"
          title={`${top.ch} is live: ${top.t}`}
        >
          {top.img ? <img src={top.img} alt="" width={22} height={22} className="h-[22px] w-[22px] rounded-full object-cover" referrerPolicy="no-referrer" /> : null}
          <span className="relative inline-flex h-2 w-2 shrink-0">
            <span className="yt-live-dot absolute inset-0 rounded-full bg-red-500" />
            <span className="relative h-2 w-2 rounded-full bg-red-500" />
          </span>
          <span className="tracking-wide">LIVE</span>
          <span className="truncate font-semibold text-red-200/80">{top.ch}</span>
          {live.length > 1 && <span className="shrink-0 rounded-full bg-red-500/25 px-1.5 text-[10px]">+{live.length - 1}</span>}
        </button>
      )}
      {cur && (
        <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4" onClick={() => setOpen(null)} role="dialog" aria-modal="true" aria-label="Live stream">
          <div className="w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl border border-red-500/40 bg-[#0b0b0d] overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-3 py-2 border-b border-white/10">
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-black text-white">LIVE</span>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-100">{cur.ch} · {cur.t}</span>
              <button type="button" onClick={() => setOpen(null)} className="p-1 text-gray-400 hover:text-white" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="relative w-full bg-black" style={{ paddingTop: "56.25%" }}>
              <iframe
                key={cur.id}
                title={cur.t}
                src={`https://www.youtube-nocookie.com/embed/${cur.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
                className="absolute inset-0 h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation"
              />
            </div>
            <div className="px-3 py-2 text-[11px] text-gray-400">
              {viewers(cur.w)} watching{cur.since ? ` · live for ${ago(cur.since)}` : ""} · views are the streamer's own, not advice
            </div>
            {live.length > 1 && (
              <div className="flex gap-2 overflow-x-auto px-3 pb-3">
                {live.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => setOpen(x.id)}
                    className={`shrink-0 w-40 text-left rounded-lg border p-1.5 ${x.id === cur.id ? "border-red-500/70 bg-red-500/10" : "border-white/10 hover:border-white/25"}`}
                  >
                    {x.th ? <img src={x.th} alt="" className="h-20 w-full rounded object-cover" referrerPolicy="no-referrer" /> : <div className="h-20 w-full rounded bg-white/5" />}
                    <div className="mt-1 truncate text-[11px] font-semibold text-gray-100">{x.ch}</div>
                    <div className="text-[10px] text-gray-500">{viewers(x.w)} watching</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
