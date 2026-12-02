const THEMES = [
  { bg1: "#022c22", bg2: "#064e3b", ring: "#10b981", glow: "#34d399", crown: "#fbbf24" },
  { bg1: "#1e1b4b", bg2: "#311042", ring: "#a855f7", glow: "#14f195", crown: "#14f195" },
  { bg1: "#271705", bg2: "#451a03", ring: "#f59e0b", glow: "#fde047", crown: "#fde047" },
  { bg1: "#2a080d", bg2: "#4c0519", ring: "#f43f5e", glow: "#fda4af", crown: "#fbbf24" },
  { bg1: "#042f2e", bg2: "#0f172a", ring: "#06b6d4", glow: "#67e8f9", crown: "#38bdf8" },
];

let themeIdx = 0;

export function generateTickerLogo(symbol, onReady) {
  const cleanSym = (symbol.trim() || "ROY").toUpperCase().slice(0, 6);
  const t = THEMES[themeIdx % THEMES.length];
  themeIdx += 1;

  const size = 512;
  const cx = 256;
  const cy = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // 1. Deep radial backdrop
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 340);
  bg.addColorStop(0, t.bg2);
  bg.addColorStop(1, "#030706");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // 2. Outer ambient glow
  ctx.save();
  ctx.shadowColor = t.glow;
  ctx.shadowBlur = 32;
  ctx.beginPath();
  ctx.arc(cx, cy, 212, 0, Math.PI * 2);
  ctx.strokeStyle = t.ring;
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.restore();

  // 3. Inner coin face gradient
  const coinFill = ctx.createLinearGradient(70, 70, 440, 440);
  coinFill.addColorStop(0, t.bg2);
  coinFill.addColorStop(0.5, t.bg1);
  coinFill.addColorStop(1, "#020605");
  ctx.beginPath();
  ctx.arc(cx, cy, 198, 0, Math.PI * 2);
  ctx.fillStyle = coinFill;
  ctx.fill();

  // 4. Precision rim tick marks
  ctx.save();
  for (let i = 0; i < 36; i++) {
    const angle = (i * Math.PI) / 18;
    const r1 = i % 3 === 0 ? 174 : 180;
    const r2 = 190;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
    ctx.strokeStyle = t.glow;
    ctx.globalAlpha = i % 3 === 0 ? 0.75 : 0.3;
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // 5. Crown emblem above ticker
  ctx.save();
  ctx.fillStyle = t.crown;
  ctx.shadowColor = t.crown;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy - 58);
  ctx.lineTo(cx - 42, cy - 92);
  ctx.lineTo(cx - 16, cy - 74);
  ctx.lineTo(cx, cy - 102);
  ctx.lineTo(cx + 16, cy - 74);
  ctx.lineTo(cx + 42, cy - 92);
  ctx.lineTo(cx + 34, cy - 58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 6. Bold metallic ticker text
  const fontSize = cleanSym.length <= 3 ? 104 : cleanSym.length === 4 ? 88 : 72;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = t.glow;
  ctx.shadowBlur = 18;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("$" + cleanSym, cx, cy + 16);
  ctx.restore();

  // 7. Bottom micro-badge
  ctx.fillStyle = t.glow;
  ctx.globalAlpha = 0.85;
  ctx.font = "800 18px monospace";
  ctx.textAlign = "center";
  ctx.fillText("SOLANA SPL • 1B", cx, cy + 92);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const file = new File([blob], `${cleanSym.toLowerCase()}-royal.png`, { type: "image/png" });
    onReady(file, URL.createObjectURL(file));
  }, "image/png");
}
