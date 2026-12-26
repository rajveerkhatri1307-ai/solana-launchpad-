"use client";

// The fold-out "Make my X profile with AI" box: the kit (XKit.js) downloads only when it is opened.
import React, { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { lazyPart } from "../lazyPart";

const XKit = lazyPart(() => import("./XKit"), () => <p className="p-3 text-[12px] text-emerald-200/60">Opening the X kit…</p>);

export default function XKitBox({ title = "Make my coin's X profile with AI", sub = "Username ideas, bio, profile picture, banner and first posts, ready in seconds.", startOpen = false, ...props }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="rounded-xl border border-emerald-900/70 bg-[#040a07]">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2.5 p-3 text-left">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-black text-[15px] font-black text-white ring-1 ring-emerald-700/60">𝕏</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[12.5px] font-black text-white">
            {title} <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
          </span>
          <span className="block text-[11px] text-emerald-200/60">{sub}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-emerald-300 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-emerald-900/60 p-3">
          <XKit {...props} />
        </div>
      )}
    </div>
  );
}
