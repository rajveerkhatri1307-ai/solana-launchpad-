import React from "react";

export default function Loading() {
  return (
    <div className="min-h-screen bg-[#040a07] text-white flex flex-col items-center justify-center p-4 gap-3">
      <div className="w-9 h-9 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin" />
      <p className="text-xs font-black tracking-wider text-emerald-400 uppercase">Loading CreateCrypto...</p>
    </div>
  );
} 
