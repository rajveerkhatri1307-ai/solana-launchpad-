"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";

export default function CopyToast({ message }) {
  if (!message) return null;

  return (
    <div className="fixed top-20 right-5 z-50 flex items-center gap-2 bg-emerald-500 text-black font-black text-xs px-4 py-2.5 rounded-xl shadow-2xl shadow-emerald-500/40 animate-bounce">
      <CheckCircle2 className="w-4 h-4" />
      <span>{message}</span>
    </div>
  );
} 
