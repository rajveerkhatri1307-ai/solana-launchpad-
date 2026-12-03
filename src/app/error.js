"use client";

import React from "react";
import { ShieldAlert, RotateCcw } from "lucide-react";

export default function GlobalError({ error, reset }) {
  return (
    <div className="min-h-screen bg-[#040a07] text-white flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-[#08130e] border border-emerald-500/40 rounded-2xl p-6 text-center space-y-3 shadow-2xl">
        <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mx-auto text-emerald-400">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="font-black text-base text-white">Terminal Sync Notice</h2>
        <p className="text-xs text-emerald-200/75">
          {error?.message || "A temporary client render error occurred."}
        </p>
        <button
          type="button"
          onClick={() => (reset ? reset() : window.location.reload())}
          className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs py-2.5 rounded-xl transition"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reload Terminal
        </button>
      </div>
    </div>
  );
}
