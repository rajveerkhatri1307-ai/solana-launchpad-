"use client";

import React, { useState } from "react";
import { RefreshCw } from "lucide-react";

export default function PullRefreshButton({ onRefresh }) {
  const [spinning, setSpinning] = useState(false);

  const trigger = () => {
    setSpinning(true);
    if (onRefresh) onRefresh();
    setTimeout(() => setSpinning(false), 700);
  };

  return (
    <button
      onClick={trigger}
      className="inline-flex items-center gap-1.5 bg-[#08130e] hover:bg-emerald-950 border border-emerald-800/60 text-emerald-300 text-xs font-bold px-3.5 py-2 rounded-xl active:scale-95 transition"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${spinning ? "animate-spin text-emerald-400" : ""}`} />
      <span>Refresh Feed</span>
    </button>
  );
} 
