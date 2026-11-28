"use client";

import React, { useState } from "react";
import { Info, X } from "lucide-react";

export default function QuickGuideBanner() {
  const [visible, setVisible] = useState(true);
  if (!visible) return null;

  return (
    <div className="mb-6 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-200">
      <span className="flex items-center gap-2">
        <Info className="w-4 h-4 text-emerald-400 shrink-0" />
        <span><b className="text-white">Pro Tip:</b> Switch between <b>Cards</b> and <b>Terminal</b> view below, or click <b>Start a New Coin</b> to mint your SPL token in 10 seconds.</span>
      </span>
      <button onClick={() => setVisible(false)} className="text-emerald-300/70 hover:text-white shrink-0">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
} 
