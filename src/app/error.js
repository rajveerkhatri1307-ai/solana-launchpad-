"use client";

import React from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";

export default function GlobalError({ reset }) {
  return (
    <div className="min-h-screen bg-[#040a07] text-white flex items-center justify-center p-4">
      <div className="bg-[#08130e] border border-emerald-500/40 rounded-2xl max-w-sm w-full p-6 text-center space-y-3 shadow-2xl">
        <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-5 h-5 text-emerald-400" />
        </div>
        <h2 className="font-black text-base text-white">Connection Interrupted</h2>
        <p className="text-xs text-emerald-100/70 leading-relaxed">
          A temporary network or wallet extension glitch occurred. Tap below to restore your live terminal immediately.
        </p>
        <button
          type="button"
          onClick={() => (reset ? reset() : window.location.reload())}
          className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs py-2.5 rounded-xl transition"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reload Terminal
        </button>
      </div>
    </div>
  );
}
