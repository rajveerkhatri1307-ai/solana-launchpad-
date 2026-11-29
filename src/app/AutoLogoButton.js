"use client";

import React from "react";
import { Wand2 } from "lucide-react";

export default function AutoLogoButton({ symbol, name, onGenerated }) {
  const generateLogo = () => {
    const tag = (symbol || name || "ROYAL").slice(0, 6).toUpperCase();
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, "#10b981");
    grad.addColorStop(1, "#042f2e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 18;
    ctx.strokeRect(24, 24, 464, 464);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 92px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("$" + tag, 256, 260);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], tag.toLowerCase() + ".png", { type: "image/png" });
      onGenerated(file);
    }, "image/png");
  };

  return (
    <button type="button" onClick={generateLogo} className="w-32 h-32 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/50 rounded-2xl flex flex-col items-center justify-center p-2 text-center gap-1.5">
      <Wand2 className="w-6 h-6 text-yellow-400" />
      <span className="font-black text-[11px] text-emerald-300">Auto-Generate Logo</span>
    </button>
  );
}
