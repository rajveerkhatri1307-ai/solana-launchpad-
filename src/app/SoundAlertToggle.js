"use client";

import React, { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

export default function SoundAlertToggle() {
  const [enabled, setEnabled] = useState(false);

  const toggleSound = () => {
    const next = !enabled;
    setEnabled(next);
    if (next && typeof window !== "undefined") {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, ctx.currentTime);
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
      } catch {}
    }
  };

  return (
    <button
      onClick={toggleSound}
      title="Toggle Live Feed Sound Ping"
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
        enabled
          ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
          : "bg-[#08130e] border-emerald-900/60 text-emerald-200/60 hover:text-white"
      }`}
    >
      {enabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5" />}
      <span className="hidden sm:inline">{enabled ? "Sound On" : "Sound Off"}</span>
    </button>
  );
}
