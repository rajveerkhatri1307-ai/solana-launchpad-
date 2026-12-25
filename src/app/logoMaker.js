const PALETTES = [
  { core: "#064e3b", edge: "#020c08", ring: "#10b981", neon: "#34d399", accent: "#fbbf24" },
  { core: "#3b0764", edge: "#090214", ring: "#a855f7", neon: "#14f195", accent: "#38bdf8" },
  { core: "#451a03", edge: "#0c0501", ring: "#f59e0b", neon: "#fde047", accent: "#ffffff" },
  { core: "#4c0519", edge: "#0f0105", ring: "#f43f5e", neon: "#fda4af", accent: "#fbbf24" },
  { core: "#083344", edge: "#020b10", ring: "#06b6d4", neon: "#67e8f9", accent: "#a7f3d0" },
  { core: "#1e1b4b", edge: "#040412", ring: "#6366f1", neon: "#818cf8", accent: "#f472b6" },
];

let paletteCursor = 0;

export function generateTickerLogo(symbol, onReady) {
  const cleanSym = (symbol.trim() || "COIN").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "COIN";
  const p = PALETTES[paletteCursor % PALETTES.length];
  paletteCursor += 1;

  const size = 512;
  const cx = 256;
  const cy = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // 1. Deep dark-room backdrop
  ctx.fillStyle = p.edge;
  ctx.fillRect(0, 0, size, size);

  // 2. Ambient starburst rays
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 24; i++) {
    ctx.rotate(Math.PI / 12);
    ctx.fillStyle = p.neon;
    ctx.globalAlpha = i % 2 === 0 ? 0.06 : 0.02;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-14, -250);
    ctx.lineTo(14, -250);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 3. Outer glowing metallic bezel
  ctx.save();
  ctx.shadowColor = p.neon;
  ctx.shadowBlur = 36;
  ctx.beginPath();
  ctx.arc(cx, cy, 214, 0, Math.PI * 2);
  ctx.strokeStyle = p.ring;
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.restore();

  // 4. Inner 3D radial coin face
  const face = ctx.createRadialGradient(cx - 50, cy - 60, 20, cx, cy, 205);
  face.addColorStop(0, p.ring);
  face.addColorStop(0.35, p.core);
  face.addColorStop(1, p.edge);
  ctx.beginPath();
  ctx.arc(cx, cy, 200, 0, Math.PI * 2);
  ctx.fillStyle = face;
  ctx.fill();

  // 5. Precision inner ring + tick marks
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, Math.PI * 2);
  ctx.strokeStyle = p.neon;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 6. Royal crown insignia
  ctx.save();
  ctx.fillStyle = p.accent;
  ctx.shadowColor = p.accent;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(cx - 38, cy - 58);
  ctx.lineTo(cx - 46, cy - 96);
  ctx.lineTo(cx - 18, cy - 76);
  ctx.lineTo(cx, cy - 106);
  ctx.lineTo(cx + 18, cy - 76);
  ctx.lineTo(cx + 46, cy - 96);
  ctx.lineTo(cx + 38, cy - 58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 7. Crisp bold ticker typography
  const fontSize = cleanSym.length <= 3 ? 108 : cleanSym.length === 4 ? 90 : 72;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = p.neon;
  ctx.shadowBlur = 22;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("$" + cleanSym, cx, cy + 16);
  ctx.restore();

  // 8. Verified Solana badge pill
  ctx.fillStyle = p.neon;
  ctx.font = "800 18px monospace";
  ctx.textAlign = "center";
  ctx.fillText("SOLANA • 1,000,000,000", cx, cy + 92);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const file = new File([blob], `${cleanSym.toLowerCase()}-emblem.png`, { type: "image/png" });
    onReady(file, URL.createObjectURL(file));
  }, "image/png");
}
