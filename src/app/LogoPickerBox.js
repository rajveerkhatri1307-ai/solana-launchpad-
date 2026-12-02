"use client";

import React from "react";
import { Upload, Sparkles } from "lucide-react";
import { generateTickerLogo } from "./logoMaker";

export default function LogoPickerBox({ symbol, previewUrl, onSelectLogo }) {
  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onSelectLogo(file, URL.createObjectURL(file));
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/60 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black text-white">Coin Logo *</span>
        <span className="text-[10px] text-emerald-300/70">Upload or cycle 6 3D themes</span>
      </div>

      <div className="flex items-center gap-3">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Coin Logo"
            className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-400 shrink-0 shadow-lg"
          />
        ) : (
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-dashed border-emerald-500/40 flex items-center justify-center text-[10px] text-emerald-300/60 font-bold text-center px-1 shrink-0">
            No Logo
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 flex-1">
          <label className="cursor-pointer flex flex-col items-center justify-center gap-1 bg-[#08130e] hover:bg-emerald-950 border border-emerald-700/70 text-emerald-300 font-black py-2.5 px-2 rounded-xl text-center transition">
            <Upload className="w-4 h-4" />
            <span>Add Photo</span>
            <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
          </label>

          <button
            type="button"
            onClick={() => generateTickerLogo(symbol, onSelectLogo)}
            className="flex flex-col items-center justify-center gap-1 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 font-black py-2.5 px-2 rounded-xl text-center transition"
          >
            <Sparkles className="w-4 h-4 text-yellow-400" />
            <span>Auto-Generate</span>
          </button>
        </div>
      </div>
    </div>
  );
}
