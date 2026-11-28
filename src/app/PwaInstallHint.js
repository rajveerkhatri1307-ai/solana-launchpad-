"use client";

import React, { useState } from "react";
import { Smartphone, X } from "lucide-react";

export default function PwaInstallHint() {
  const [open, setOpen] = useState(true);
  if (!open) return null;

  return (
    <div className="md:hidden mb-5 rounded-2xl bg-[#07150f] border border-emerald-500/40 p-3.5 flex items-center justify-between gap-2.5 text-xs">
      <div className="flex items-center gap-2.5">
        <Smartphone className="w-5 h-5 text-emerald-400 shrink-0" />
        <span className="text-emerald-100/85">
          <b className="text-white">Install App:</b> Tap your browser menu & choose <b>Add to Home Screen</b> for full-screen mobile access.
        </span>
      </div>
      <button onClick={() => setOpen(false)} className="text-emerald-300/70 shrink-0"><X className="w-4 h-4" /></button>
    </div>
  );
} 
