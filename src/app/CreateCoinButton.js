"use client";

import React from "react";
import { Plus } from "lucide-react";

// The "create a coin" button in the top bar and the phone bar: a gold coin with a plus, inside a
// slowly turning rainbow ring, a soft breathing glow and a light sweep. Only transform/opacity move.
export default function CreateCoinButton({ onClick, size = 40, label = "Launch a coin", raised = false }) {
  const s = { width: size, height: size };
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`group relative shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${raised ? "-mt-5" : ""}`}
      style={s}
    >
      {/* breathing glow */}
      <span className="absolute -inset-2 rounded-full bg-[radial-gradient(circle,rgba(52,211,153,0.45)_0%,rgba(52,211,153,0.18)_45%,transparent_70%)] motion-safe:animate-[lcGlow_2.6s_ease-in-out_infinite]" />
      {/* turning ring */}
      <span className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,#34d399,#facc15,#22d3ee,#a78bfa,#34d399)] motion-safe:animate-[lcSpin_5s_linear_infinite]" />
      {/* coin face */}
      <span className="absolute inset-[2.5px] rounded-full overflow-hidden bg-gradient-to-br from-yellow-200 via-amber-400 to-yellow-600 shadow-[inset_0_-3px_6px_rgba(0,0,0,0.35),inset_0_2px_4px_rgba(255,255,255,0.55)] flex items-center justify-center">
        <span className="absolute inset-[3px] rounded-full border border-yellow-100/50" />
        <Plus
          className="relative text-[#3a2400] drop-shadow-[0_1px_0_rgba(255,255,255,0.45)] transition-transform duration-300 group-hover:rotate-90 group-active:scale-90"
          style={{ width: size * 0.5, height: size * 0.5 }}
          strokeWidth={3.2}
        />
        {/* light sweep */}
        <span className="absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent motion-safe:animate-[lcShine_3.2s_ease-in-out_infinite]" />
      </span>
      {/* sparkles */}
      <span className="absolute -top-1 right-0 w-1.5 h-1.5 rounded-full bg-yellow-200 motion-safe:animate-[lcSpark_2.4s_ease-out_infinite]" />
      <span className="absolute top-1 -left-1 w-1 h-1 rounded-full bg-emerald-200 motion-safe:animate-[lcSpark_2.4s_ease-out_1.2s_infinite]" />
    </button>
  );
}
