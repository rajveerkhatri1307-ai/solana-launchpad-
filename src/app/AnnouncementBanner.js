"use client";

import React, { useState } from "react";
import { Sparkles, X } from "lucide-react";

export default function AnnouncementBanner({ onOpenCreate }) {
  const [show, setShow] = useState(true);
  if (!show) return null;

  return (
    <div className="bg-gradient-to-r from-emerald-950 via-emerald-900/80 to-emerald-950 border-b border-emerald-500/30 px-4 py-1.5 text-[11px] text-emerald-100 flex items-center justify-between">
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 flex-1 text-center">
        <Sparkles className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
        <span>Launch your SPL token with <b>Mint & Freeze Revoked</b> for a flat <b>0.04 SOL</b>!</span>
        <button onClick={onOpenCreate} className="underline font-black text-emerald-300 hover:text-white ml-1">
          Create Now →
        </button>
      </div>
      <button onClick={() => setShow(false)} className="text-emerald-300/70 hover:text-white ml-2">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
} 
