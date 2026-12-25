"use client";

// Posts and reels one at a time over the whole screen, like the apps themselves: swipe, scroll, arrow keys or the
// buttons. Only the one on screen and its neighbours are loaded.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { restDecor } from "../speedWatch";
import { PostCard, AccountCard } from "./PostCard";

export default function SwipeView({ items, start = 0, onClose, onMore, onOpen, onHide, title }) {
  const box = useRef(null);
  const [i, setI] = useState(start);
  const go = useCallback((n) => {
    const el = box.current;
    if (el) el.scrollTo({ top: Math.max(0, n) * el.clientHeight, behavior: "smooth" });
  }, []);
  useEffect(() => restDecor(), []);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = start * el.clientHeight;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = was;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === " ") e.preventDefault(), go(i + 1);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") e.preventDefault(), go(i - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [i, go, onClose]);
  useEffect(() => {
    if (i > items.length - 5) onMore?.();
  }, [i, items.length, onMore]);
  const scroll = () => {
    const el = box.current;
    if (el) setI(Math.round(el.scrollTop / (el.clientHeight || 1)));
  };
  return createPortal(
    <div className="fixed inset-0 z-[90] bg-[#07040d]" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={box} onScroll={scroll} className="h-[100dvh] overflow-y-auto overscroll-contain no-scrollbar" style={{ scrollSnapType: "y mandatory" }}>
        {items.map((it, k) => (
          <section key={it.key} className="h-[100dvh] flex items-center justify-center px-2 sm:px-4 pt-12 pb-3" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
            {Math.abs(k - i) <= 1 && (
              <div className="w-full max-h-full overflow-y-auto no-scrollbar rounded-2xl" style={{ maxWidth: it.post?.k === "i" ? "min(480px, calc((100dvh - 300px) / 1.25))" : 480 }}>
                {it.acc ? <AccountCard acc={it.acc} active plain /> : <PostCard post={it.post} active plain onOpen={(c, s) => (onClose(), onOpen(c, s))} onHide={onHide} />}
              </div>
            )}
          </section>
        ))}
      </div>
      <div className="absolute top-0 inset-x-0 h-12 px-3 flex items-center gap-2 bg-[#07040d]">
        <p className="font-black text-white text-sm truncate">{title}</p>
        <span className="hidden sm:inline text-[11.5px] text-purple-100/50">swipe or use the arrow keys</span>
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto p-2 rounded-lg bg-white/10 text-white">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="hidden sm:flex flex-col gap-2 absolute right-6 top-1/2 -translate-y-1/2">
        <button type="button" disabled={i <= 0} onClick={() => go(i - 1)} aria-label="Previous" className="p-3 rounded-full bg-fuchsia-500 text-black disabled:opacity-30">
          <ChevronUp className="w-5 h-5" />
        </button>
        <button type="button" disabled={i >= items.length - 1} onClick={() => go(i + 1)} aria-label="Next" className="p-3 rounded-full bg-fuchsia-500 text-black disabled:opacity-30">
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>
    </div>,
    document.body
  );
}
