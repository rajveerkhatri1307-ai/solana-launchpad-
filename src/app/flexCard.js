"use client";

// Profit card ("flex card"): a dark picture of a real win, drawn in the browser, for X, Instagram Stories, Telegram
// and WhatsApp. Only figures the site really has: the gain of a sale against the visitor's own average buy price
// (pnlLedger.js), a holding's open profit, or a callout's move since the call. The QR code opens the coin on
// CreateCrypto (the visitor's referral link when a wallet is connected). Returns a PNG File, or null.
import { fmtPct } from "./pctFormat";
import { money } from "./currency";

export const FLEX_FORMATS = {
  x: { w: 1200, h: 675, name: "X / Telegram", file: "post" },
  story: { w: 1080, h: 1920, name: "Instagram Story", file: "story" },
  square: { w: 1080, h: 1080, name: "Square", file: "square" },
};

function loadImg(src, ms = 6000) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), ms);
  });
}

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const font = (w, px) => `${w} ${Math.round(px)}px ${FONT}`;

/** Shrinks a font until the text fits `max` pixels; returns the size used. */
function fitText(g, text, weight, start, max, min = 12) {
  let px = start;
  g.font = font(weight, px);
  while (px > min && g.measureText(text).width > max) {
    px -= 2;
    g.font = font(weight, px);
  }
  return px;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const shortPrice = (usd) => money(usd, { price: true });

/**
 * d = { symbol, name, mint, logo, pct, profitUsd?, fromUsd?, toUsd?, fromLabel, toLabel, label, link, at }
 * pct is the real % change (e.g. 152.3); profitUsd is a real profit in dollars (written in the visitor's currency).
 */
export async function drawFlexCard(d, format = "x") {
  try {
    const F = FLEX_FORMATS[format] || FLEX_FORMATS.x;
    const W = F.w;
    const H = F.h;
    const tall = H > W * 1.3;
    const wide = W > H * 1.3;
    const u = Math.min(W, H) / 1080; // one unit at the size of a 1080 px square
    const up = !(d.pct < 0);
    const tone = up ? "#22e39a" : "#ff5a6e";
    const toneSoft = up ? "rgba(34,227,154," : "rgba(255,90,110,";

    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");

    // background: near black, a glow of the result's colour, a fine grid
    g.fillStyle = "#04070a";
    g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * 0.78, H * 0.22, 10, W * 0.78, H * 0.22, Math.max(W, H) * 0.75);
    glow.addColorStop(0, `${toneSoft}0.30)`);
    glow.addColorStop(0.45, `${toneSoft}0.08)`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    const glow2 = g.createRadialGradient(W * 0.1, H * 0.95, 10, W * 0.1, H * 0.95, Math.max(W, H) * 0.55);
    glow2.addColorStop(0, "rgba(124,58,237,0.16)");
    glow2.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = glow2;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,255,255,0.035)";
    g.lineWidth = 1;
    const step = Math.round(54 * u);
    for (let x = step; x < W; x += step) {
      g.beginPath();
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, H);
      g.stroke();
    }
    for (let y = step; y < H; y += step) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(W, y + 0.5);
      g.stroke();
    }

    const pad = Math.round((wide ? 64 : 76) * u);

    // brand, top left; the card's kind, top right
    const brand = await loadImg("/logo.png", 3000);
    const bs = Math.round(58 * u);
    if (brand) {
      g.save();
      roundRect(g, pad, pad, bs, bs, bs * 0.24);
      g.clip();
      g.drawImage(brand, pad, pad, bs, bs);
      g.restore();
    }
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillStyle = "#ffffff";
    g.font = font(900, 38 * u);
    g.fillText("CreateCrypto", pad + (brand ? bs + 16 * u : 0), pad + bs / 2);
    if (d.label) {
      g.textAlign = "right";
      const lx = W - pad;
      g.font = font(800, 25 * u);
      const tw = g.measureText(d.label).width;
      const ph = 46 * u;
      roundRect(g, lx - tw - 36 * u, pad + bs / 2 - ph / 2, tw + 36 * u, ph, ph / 2);
      g.fillStyle = "rgba(255,255,255,0.07)";
      g.fill();
      g.strokeStyle = "rgba(255,255,255,0.14)";
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.82)";
      g.fillText(d.label, lx - 18 * u, pad + bs / 2 + 1);
    }

    // the coin
    const logoSrc = d.mint ? `/api/logo-proxy?mint=${encodeURIComponent(d.mint)}${d.logo ? `&url=${encodeURIComponent(d.logo)}` : ""}` : d.logo ? `/api/logo-proxy?url=${encodeURIComponent(d.logo)}` : "";
    const logo = await loadImg(logoSrc);
    const R = Math.round((wide ? 58 : tall ? 92 : 70) * u);
    const coinY = wide ? pad + bs + 110 * u : tall ? H * 0.2 : pad + bs + 130 * u;
    const coinX = tall ? W / 2 : pad + R;
    g.save();
    g.beginPath();
    g.arc(coinX, coinY, R, 0, Math.PI * 2);
    g.clip();
    if (logo) g.drawImage(logo, coinX - R, coinY - R, R * 2, R * 2);
    else {
      g.fillStyle = "#163a2b";
      g.fillRect(coinX - R, coinY - R, R * 2, R * 2);
      g.fillStyle = "#ffffff";
      g.textAlign = "center";
      g.font = font(900, R * 0.7);
      g.fillText(String(d.symbol || "?").slice(0, 3).toUpperCase(), coinX, coinY + 2);
    }
    g.restore();
    g.lineWidth = Math.max(3, 5 * u);
    g.strokeStyle = tone;
    g.beginPath();
    g.arc(coinX, coinY, R + 4 * u, 0, Math.PI * 2);
    g.stroke();

    const sym = `$${String(d.symbol || "").replace(/^\$/, "").slice(0, 14).toUpperCase()}`;
    const nm = String(d.name || "").slice(0, 32);
    if (tall) {
      g.textAlign = "center";
      g.fillStyle = "#ffffff";
      fitText(g, sym, 900, 72 * u, W - pad * 2);
      g.fillText(sym, W / 2, coinY + R + 70 * u);
      if (nm && nm.toUpperCase() !== sym.slice(1)) {
        g.fillStyle = "rgba(255,255,255,0.55)";
        fitText(g, nm, 700, 36 * u, W - pad * 2);
        g.fillText(nm, W / 2, coinY + R + 130 * u);
      }
    } else {
      g.textAlign = "left";
      const tx = coinX + R + 28 * u;
      g.fillStyle = "#ffffff";
      fitText(g, sym, 900, (wide ? 58 : 64) * u, W - tx - pad);
      g.fillText(sym, tx, coinY - (nm ? 18 * u : 0));
      if (nm && nm.toUpperCase() !== sym.slice(1)) {
        g.fillStyle = "rgba(255,255,255,0.55)";
        fitText(g, nm, 700, 30 * u, W - tx - pad);
        g.fillText(nm, tx, coinY + 34 * u);
      }
    }

    // the result: one big real figure
    const big = fmtPct(d.pct);
    const bigY = wide ? coinY + R + 150 * u : tall ? H * 0.47 : coinY + R + 175 * u;
    const bigMax = wide ? W * 0.6 : W - pad * 2;
    g.textAlign = tall ? "center" : "left";
    const bx = tall ? W / 2 : pad;
    const bpx = fitText(g, big, 900, (tall ? 210 : wide ? 170 : 190) * u, bigMax, 40);
    g.save();
    g.shadowColor = `${toneSoft}0.55)`;
    g.shadowBlur = 40 * u;
    g.fillStyle = tone;
    g.font = font(900, bpx);
    g.fillText(big, bx, bigY);
    g.restore();

    let y = bigY + bpx * 0.62;
    if (d.profitUsd != null && Number.isFinite(d.profitUsd) && Math.abs(d.profitUsd) >= 0.01) {
      const p = `${money(d.profitUsd, { sign: true })} ${d.profitUsd >= 0 ? "profit" : "loss"}`;
      g.fillStyle = "#ffffff";
      fitText(g, p, 900, (tall ? 64 : 50) * u, bigMax);
      g.fillText(p, bx, y + 10 * u);
      y += (tall ? 80 : 64) * u;
    } else y += 16 * u;

    // from → to
    if (d.fromUsd > 0 && d.toUsd > 0) {
      const a = `${d.fromLabel || "Bought at"} ${shortPrice(d.fromUsd)}`;
      const b = `${d.toLabel || "Now"} ${shortPrice(d.toUsd)}`;
      g.fillStyle = "rgba(255,255,255,0.62)";
      if (tall) {
        fitText(g, a, 700, 38 * u, W - pad * 2);
        g.fillText(a, bx, y + 30 * u);
        fitText(g, b, 700, 38 * u, W - pad * 2);
        g.fillText(b, bx, y + 84 * u);
      } else {
        const line = `${a}   →   ${b}`;
        fitText(g, line, 700, 32 * u, wide ? bigMax : W - pad * 2 - (210 + 60) * u);
        g.fillText(line, bx, y + 24 * u);
      }
    }

    // QR to the coin on CreateCrypto, bottom right (bottom centre on a story)
    const qs = Math.round((wide ? 190 : tall ? 250 : 210) * u);
    const qx = tall ? (W - qs) / 2 : W - pad - qs;
    const qy = tall ? H - pad - qs - 120 * u : H - pad - qs - (wide ? 0 : 70 * u);
    if (d.link) {
      try {
        const QR = (await import("qrcode")).default;
        const url = await QR.toDataURL(d.link, { width: qs * 2, margin: 1, errorCorrectionLevel: "M", color: { dark: "#04070aff", light: "#ffffffff" } });
        const qi = await loadImg(url, 3000);
        if (qi) {
          roundRect(g, qx - 12 * u, qy - 12 * u, qs + 24 * u, qs + 24 * u, 22 * u);
          g.fillStyle = "#ffffff";
          g.fill();
          g.drawImage(qi, qx, qy, qs, qs);
        }
      } catch {}
      g.textAlign = tall ? "center" : "right";
      g.fillStyle = "rgba(255,255,255,0.7)";
      g.font = font(800, 24 * u);
      g.fillText("Scan to trade it", tall ? W / 2 : qx + qs, qy - 34 * u);
    }

    // footer: the address and the time of the result
    g.textAlign = tall ? "center" : "left";
    g.fillStyle = "#ffffff";
    g.font = font(900, (tall ? 44 : 34) * u);
    const fy = H - pad - (tall ? 40 * u : 34 * u);
    g.fillText("createcrypto.in", tall ? W / 2 : pad, fy);
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.font = font(700, (tall ? 26 : 22) * u);
    const when = new Date(d.at || Date.now()).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    g.fillText(`${when} · real figures · not advice`, tall ? W / 2 : pad, fy + (tall ? 50 : 40) * u);

    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const safe = String(d.symbol || "coin").replace(/[^a-z0-9]/gi, "").slice(0, 16) || "coin";
    return blob ? new File([blob], `${safe}-${F.file}-createcrypto.png`, { type: "image/png" }) : null;
  } catch {
    return null;
  }
}

/** Opens the share window anywhere on the site (page.js listens). */
export function openFlex(d) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pr:flex", { detail: d }));
}

/** The coin's link on CreateCrypto for a card's QR code: Solana coins through /c/ (preview card), others by ?coin=. */
export function flexLink(addr, chain, wallet) {
  if (typeof window === "undefined" || !addr) return "https://createcrypto.in";
  const o = window.location.origin;
  const ref = wallet ? `ref=${encodeURIComponent(wallet)}` : "";
  const sol = (!chain || chain === "solana") && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  if (sol) return `${o}/c/${encodeURIComponent(addr)}${ref ? `?${ref}` : ""}`;
  const q = new URLSearchParams({ coin: addr });
  if (chain && chain !== "solana" && addr.length >= 32) q.set("chain", chain);
  return `${o}/?${q.toString()}${ref ? `&${ref}` : ""}`;
}
