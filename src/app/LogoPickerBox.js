"use client";

import React, { useEffect, useRef, useState } from "react";
import { Upload, Sparkles, RefreshCw, CheckCircle2, Download } from "lucide-react";

const THEMES = [
  { name: "Royal Emerald", bg1: "#10b981", bg2: "#022c22", rim: "#6ee7b7", text: "#ffffff" },
  { name: "Solana Neon", bg1: "#9945ff", bg2: "#14f195", rim: "#ffffff", text: "#050d0a" },
  { name: "Cyber Gold", bg1: "#facc15", bg2: "#713f12", rim: "#fef08a", text: "#ffffff" },
  { name: "Inferno Red", bg1: "#ef4444", bg2: "#450a0a", rim: "#fca5a5", text: "#ffffff" },
  { name: "Electric Cyan", bg1: "#06b6d4", bg2: "#083344", rim: "#67e8f9", text: "#ffffff" },
  { name: "Obsidian Violet", bg1: "#8b5cf6", bg2: "#1e1b4b", rim: "#c4b5fd", text: "#ffffff" },
];

const BADGE_ICONS = [
  { id: "TEXT", label: "Ticker", emoji: "" },
  { id: "CROWN", label: "Crown", emoji: "👑" },
  { id: "ROCKET", label: "Rocket", emoji: "🚀" },
  { id: "FLAME", label: "Fire", emoji: "🔥" },
  { id: "BOLT", label: "Bolt", emoji: "⚡" },
  { id: "GEM", label: "Gem", emoji: "💎" },
];

export default function LogoPickerBox({ symbol = "", previewUrl = "", onSelectFile }) {
  const fileInputRef = useRef(null);
  const [themeIdx, setThemeIdx] = useState(0);
  const [iconIdx, setIconIdx] = useState(0);
  const [isCustomUpload, setIsCustomUpload] = useState(false);

  const renderEmblem = (tIdx, iIdx) => {
    try {
      const size = 512;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      const theme = THEMES[tIdx % THEMES.length];
      const badge = BADGE_ICONS[iIdx % BADGE_ICONS.length];
      const ticker = (symbol || "COIN").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "COIN";

      // 1. Metallic radial gradient background
      const grad = ctx.createRadialGradient(size * 0.3, size * 0.25, 20, size * 0.5, size * 0.5, size * 0.52);
      grad.addColorStop(0, theme.bg1);
      grad.addColorStop(1, theme.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // 2. Precision inner orbital rings & tick marks
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.4, 0, Math.PI * 2);
      ctx.stroke();

      // 3. Outer glowing metallic coin bezel
      ctx.strokeStyle = theme.rim;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
      ctx.stroke();

      // 4. Top specular 3D glass shine
      const gloss = ctx.createLinearGradient(0, 0, 0, size * 0.48);
      gloss.addColorStop(0, "rgba(255, 255, 255, 0.28)");
      gloss.addColorStop(1, "rgba(255, 255, 255, 0.0)");
      ctx.fillStyle = gloss;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.44, Math.PI, 0);
      ctx.fill();

      // 5. Center artwork (Icon + Ticker or Large Ticker)
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;

      if (badge.emoji) {
        ctx.font = "146px system-ui, Apple Color Emoji, Segoe UI Emoji, sans-serif";
        ctx.fillText(badge.emoji, size / 2, size * 0.41);

        ctx.fillStyle = theme.text;
        ctx.font = "900 62px system-ui, -apple-system, sans-serif";
        ctx.fillText(`$${ticker}`, size / 2, size * 0.67);
      } else {
        ctx.fillStyle = theme.text;
        const fontSize = ticker.length <= 3 ? 138 : ticker.length === 4 ? 112 : 88;
        ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(ticker, size / 2, size * 0.48);

        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.font = "800 22px system-ui, sans-serif";
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.fillText("SOLANA SPL", size / 2, size * 0.74);
      }

      canvas.toBlob((blob) => {
        if (!blob) return;
        const file = new File([blob], `${ticker.toLowerCase()}-logo.png`, { type: "image/png" });
        const url = URL.createObjectURL(file);
        if (onSelectFile) onSelectFile(file, url);
      }, "image/png");
    } catch {}
  };

  // Live-update the generated emblem automatically when ticker changes (unless user uploaded custom image)
  useEffect(() => {
    if (!isCustomUpload && symbol.trim().length > 0) {
      renderEmblem(themeIdx, iconIdx);
    }
  }, [symbol, themeIdx, iconIdx, isCustomUpload]);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCustomUpload(true);
    const url = URL.createObjectURL(file);
    if (onSelectFile) onSelectFile(file, url);
  };

  return (
    <div className="bg-[#040a07] border border-emerald-900/70 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-emerald-200/80">Coin Logo Studio (512x512 PNG) *</span>
        <div className="flex items-center gap-2">
          {previewUrl && (
            <a
              href={previewUrl}
              download={`${(symbol || "coin").toLowerCase()}-logo.png`}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 hover:underline"
            >
              <Download className="w-3 h-3" /> Save PNG
            </a>
          )}
          {previewUrl && (
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-400">
              <CheckCircle2 className="w-3 h-3" /> Ready
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="w-16 h-16 rounded-2xl bg-[#08130e] border border-emerald-500/40 flex items-center justify-center overflow-hidden shrink-0 shadow-lg">
          {previewUrl ? (
            <img src={previewUrl} alt="Token Logo Preview" className="w-full h-full object-cover" />
          ) : (
            <span className="font-black text-xs text-emerald-400/70">
              {(symbol || "LOGO").slice(0, 4).toUpperCase()}
            </span>
          )}
        </div>

        <div className="flex-1 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setIsCustomUpload(false);
              renderEmblem(themeIdx, iconIdx);
            }}
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-500/50 text-emerald-300 hover:text-black font-black text-[11px] py-2 px-2.5 rounded-xl transition"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Auto 3D Logo</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 bg-[#08130e] hover:bg-emerald-950/50 border border-emerald-900/80 text-white font-bold text-[11px] py-2 px-2.5 rounded-xl transition"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Upload Image</span>
          </button>
        </div>
      </div>

      {/* Icon & Color Theme Selector Bar */}
      <div className="pt-1.5 border-t border-emerald-950/80 space-y-1.5">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 overflow-x-auto">
            {BADGE_ICONS.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setIsCustomUpload(false);
                  setIconIdx(idx);
                }}
                className={`px-2 py-0.5 rounded text-[10px] font-black border transition ${
                  !isCustomUpload && iconIdx === idx
                    ? "bg-emerald-500 text-black border-emerald-400"
                    : "bg-[#08130e] border-emerald-900/70 text-emerald-200/75 hover:text-white"
                }`}
              >
                {b.emoji ? `${b.emoji} ${b.label}` : b.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setIsCustomUpload(false);
              setThemeIdx((t) => (t + 1) % THEMES.length);
            }}
            className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:text-emerald-300 font-black shrink-0"
          >
            <RefreshCw className="w-3 h-3" /> {THEMES[themeIdx].name}
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleFileUpload}
        className="hidden"
      />
    </div>
  );
}
