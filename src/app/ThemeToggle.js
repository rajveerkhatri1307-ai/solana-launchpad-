"use client";

import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme, setTheme } from "./theme";

// Sun / moon switch between the dark and light modes
export default function ThemeToggle({ className = "" }) {
  const theme = useTheme();
  const light = theme === "light";
  return (
    <button
      type="button"
      onClick={() => setTheme(light ? "dark" : "light")}
      aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      title={light ? "Dark mode" : "Light mode"}
      className={`relative w-9 h-9 shrink-0 rounded-xl border border-emerald-800 bg-[#08130e] hover:border-emerald-500 flex items-center justify-center overflow-hidden transition-colors ${className}`}
    >
      <Sun className={`absolute w-[18px] h-[18px] text-amber-500 transition-all duration-300 ${light ? "opacity-100 rotate-0 scale-100" : "opacity-0 -rotate-90 scale-50"}`} />
      <Moon className={`absolute w-[17px] h-[17px] text-emerald-300 transition-all duration-300 ${light ? "opacity-0 rotate-90 scale-50" : "opacity-100 rotate-0 scale-100"}`} />
    </button>
  );
}
