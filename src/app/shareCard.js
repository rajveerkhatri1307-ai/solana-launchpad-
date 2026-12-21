"use client";

// A 1200x630 share picture for a coin launched on CreateCrypto (logo, name, ticker, real market cap,
// progress to graduation and the link), drawn in the browser. Returns a PNG File or null.
// The logo goes through /api/logo-proxy so the canvas isn't blocked by other sites.

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), 6000);
  });
}

const money = (v) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(2)}K` : `$${v.toFixed(0)}`);

export async function makeShareCard({ mint, name, symbol, logoUrl, mcapUsd, progress, graduated, link }) {
  try {
    const W = 1200;
    const H = 630;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#03140c");
    bg.addColorStop(1, "#0a2a1b");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(950, 120, 20, 950, 120, 520);
    glow.addColorStop(0, "rgba(16,185,129,0.35)");
    glow.addColorStop(1, "rgba(16,185,129,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // Logo (circle)
    const src = logoUrl ? `/api/logo-proxy?url=${encodeURIComponent(logoUrl)}&mint=${mint}` : `/api/logo-proxy?mint=${mint}`;
    const img = await loadImg(src);
    const R = 120;
    const cx = 80 + R;
    const cy = 215;
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.closePath();
    g.clip();
    if (img) g.drawImage(img, cx - R, cy - R, R * 2, R * 2);
    else {
      g.fillStyle = "#10b981";
      g.fillRect(cx - R, cy - R, R * 2, R * 2);
      g.fillStyle = "#03140c";
      g.font = "900 90px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(symbol || "?").slice(0, 3).toUpperCase(), cx, cy + 4);
    }
    g.restore();
    g.lineWidth = 6;
    g.strokeStyle = "#34d399";
    g.beginPath();
    g.arc(cx, cy, R + 3, 0, Math.PI * 2);
    g.stroke();

    // Name and ticker
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillStyle = "#ffffff";
    g.font = "900 72px system-ui, sans-serif";
    const nm = String(name || symbol || "New coin");
    g.fillText(nm.length > 18 ? `${nm.slice(0, 17)}…` : nm, 360, 195);
    g.fillStyle = "#6ee7b7";
    g.font = "800 46px system-ui, sans-serif";
    g.fillText(`$${String(symbol || "").slice(0, 12)}`, 360, 260);

    // Figures
    g.fillStyle = "rgba(255,255,255,0.65)";
    g.font = "700 30px system-ui, sans-serif";
    g.fillText("Market cap", 80, 420);
    g.fillStyle = "#ffffff";
    g.font = "900 56px system-ui, sans-serif";
    g.fillText(mcapUsd > 0 ? money(mcapUsd) : "Live now", 80, 480);

    g.fillStyle = "rgba(255,255,255,0.65)";
    g.font = "700 30px system-ui, sans-serif";
    g.fillText(graduated ? "Graduated" : "Progress to graduation", 560, 420);
    const pct = graduated ? 1 : Math.max(0, Math.min(1, Number(progress) || 0));
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(560, 445, 560, 34);
    g.fillStyle = "#10b981";
    g.fillRect(560, 445, Math.max(8, 560 * pct), 34);
    g.fillStyle = "#ffffff";
    g.font = "900 30px system-ui, sans-serif";
    g.fillText(`${Math.round(pct * 100)}%`, 1130 - g.measureText(`${Math.round(pct * 100)}%`).width - 10, 472);

    // Footer
    g.fillStyle = "#10b981";
    g.fillRect(0, H - 90, W, 90);
    g.fillStyle = "#03140c";
    g.font = "900 38px system-ui, sans-serif";
    g.fillText("Trade it on CreateCrypto", 80, H - 32);
    g.font = "700 26px system-ui, sans-serif";
    const host = (() => {
      try {
        return new URL(link).host;
      } catch {
        return "";
      }
    })();
    g.fillText(host, W - 80 - g.measureText(host).width, H - 36);

    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    return blob ? new File([blob], `${String(symbol || "coin").replace(/[^a-z0-9]/gi, "")}-createcrypto.png`, { type: "image/png" }) : null;
  } catch {
    return null;
  }
}
