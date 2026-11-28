"use client";

import React, { useState } from "react";
import { Palette } from "lucide-react";

const THEMES = [
  { name: "Royal Emerald", dot: "bg-emerald-400", label: "Emerald" },
  { name: "Cyber Gold", dot: "bg-amber-400", label: "Gold" },
  { name: "Matrix Mint", dot: "bg-teal-300", label: "Mint" },
];

export default function ThemeAccentSwitcher() {
  const [active, setActive] = useState(0);

  return (
    <div className="hidden lg:inline-flex items-center gap-1.5 bg-[#08130e] border border-emerald-900/60 px-2.5 py-1.5 rounded-xl text-[11px]">
      <Palette className="w-3.5 h-3.5 text-emerald-400" />
      {THEMES.map((t, i) => (
        <button
          key={t.name}
          onClick={() => setActive(i)}
          title={t.name}
          className={`w-3.5 h-3.5 rounded-full ${t.dot} ${active === i ? "ring-2 ring-white scale-110" : "opacity-50 hover:opacity-100"} transition`}
        />
      ))}
    </div>
  );
} 
