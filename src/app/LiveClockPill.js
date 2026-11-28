"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";

export default function LiveClockPill() {
  const [timeStr, setTimeStr] = useState("");

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setTimeStr(now.toUTCString().slice(17, 25) + " UTC");
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  if (!timeStr) return null;

  return (
    <div className="hidden 2xl:inline-flex items-center gap-1.5 bg-[#08130e] border border-emerald-900/60 px-3 py-1.5 rounded-xl text-[11px] font-bold text-emerald-200/80">
      <Clock className="w-3.5 h-3.5 text-emerald-400" />
      <span>{timeStr}</span>
    </div>
  );
} 
