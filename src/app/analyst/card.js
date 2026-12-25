"use client";

// The outlook as a picture to share (1080 x 1350, sized for WhatsApp, Instagram and X): the coin, its real past price,
// the tested range and how often such ranges held. Drawn in the browser from the same figures as the report.
import { SPAN, signed } from "./common";

const load = (src) =>
  new Promise((ok) => {
    if (!src) return ok(null);
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = src;
    setTimeout(() => ok(null), 5000);
  });

export async function outlookPicture({ o, fmt, days = 30, bias }) {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  const font = (w, px) => `${w} ${px}px Inter, system-ui, "Segoe UI", Roboto, sans-serif`;
  const text = (t, x, y, { w = 700, px = 34, color = "#fff", align = "left", max } = {}) => {
    g.textAlign = align;
    g.fillStyle = color;
    let size = px;
    g.font = font(w, size);
    while (max && size > 16 && g.measureText(t).width > max) g.font = font(w, (size -= 2));
    g.fillText(t, x, y);
  };
  g.textBaseline = "alphabetic";
  g.fillStyle = "#050d09";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#0c1f16";
  g.fillRect(0, 0, W, 8);

  const logo = await load(o.img ? `/api/logo-proxy?url=${encodeURIComponent(o.img)}` : "");
  g.save();
  g.beginPath();
  g.arc(116, 142, 52, 0, 7);
  g.closePath();
  g.clip();
  if (logo) g.drawImage(logo, 64, 90, 104, 104);
  else {
    g.fillStyle = "#0ea271";
    g.fillRect(64, 90, 104, 104);
    text(o.sym.slice(0, 3), 116, 156, { w: 900, px: 36, align: "center", color: "#04120c" });
  }
  g.restore();
  text(o.name, 196, 134, { w: 900, px: 50, max: 540 });
  text(`${o.sym} outlook, ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, 196, 180, { w: 500, px: 28, color: "#9fc3b1", max: 560 });
  text(fmt(o.price || o.close), W - 64, 134, { w: 900, px: 46, align: "right", max: 300 });
  if (bias) text(bias, W - 64, 180, { w: 700, px: 28, align: "right", color: /bull/i.test(bias) ? "#3ddc97" : /bear/i.test(bias) ? "#ff7b86" : "#f5d565" });

  const h = o.horizons.find((x) => x.h === days);
  const at = (hz, j) => o.close * (1 + hz.q[j] / 100);
  text(`In 8 of 10 past cases like today, ${SPAN[days]} later`, 64, 282, { w: 500, px: 34, color: "#cfe7db", max: W - 128 });
  text(`${fmt(at(h, 0))} to ${fmt(at(h, 4))}`, 64, 354, { w: 900, px: 64, color: "#3ddc97", max: W - 128 });

  // the chart: 90 real closes, then the fan
  const box = { x: 64, y: 410, w: W - 128, h: 470 };
  const past = o.past.slice(-90).map(([d, v]) => ({ d, v }));
  const now = o.day;
  const hs = [{ h: 0, q: [0, 0, 0, 0, 0] }, ...o.horizons.filter((x) => x.h <= Math.max(90, days))];
  const lastD = now + hs.at(-1).h;
  const vals = [...past.map((p) => p.v), ...hs.flatMap((x) => [at(x, 0), at(x, 4)])];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const X = (d) => box.x + ((d - past[0].d) / (lastD - past[0].d)) * box.w;
  const Y = (v) => box.y + (1 - (v - lo) / (hi - lo || 1)) * box.h;
  g.strokeStyle = "rgba(167,201,184,0.16)";
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const y = box.y + (box.h * i) / 4;
    g.beginPath();
    g.moveTo(box.x, y);
    g.lineTo(box.x + box.w, y);
    g.stroke();
    text(fmt(hi - ((hi - lo) * i) / 4), box.x + 4, y - 8, { w: 500, px: 21, color: "#7ea592" });
  }
  const band = (a, b, color) => {
    g.beginPath();
    hs.forEach((x, i) => g[i ? "lineTo" : "moveTo"](X(now + x.h), Y(at(x, a))));
    [...hs].reverse().forEach((x) => g.lineTo(X(now + x.h), Y(at(x, b))));
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  band(0, 4, "rgba(91,141,239,0.20)");
  band(1, 3, "rgba(91,141,239,0.28)");
  g.lineWidth = 6;
  g.lineJoin = "round";
  g.strokeStyle = "#0ea271";
  g.beginPath();
  past.forEach((p, i) => g[i ? "lineTo" : "moveTo"](X(p.d), Y(p.v)));
  g.stroke();
  g.setLineDash([12, 10]);
  g.strokeStyle = "#5b8def";
  g.lineWidth = 5;
  g.beginPath();
  hs.forEach((x, i) => g[i ? "lineTo" : "moveTo"](X(now + x.h), Y(at(x, 2))));
  g.stroke();
  g.setLineDash([]);
  text("last 90 days", X(past[0].d), box.y + box.h + 40, { w: 500, px: 24, color: "#9fc3b1" });
  text("today", X(now), box.y + box.h + 40, { w: 700, px: 24, align: "center" });
  text(`next ${SPAN[hs.at(-1).h]}`, box.x + box.w, box.y + box.h + 40, { w: 500, px: 24, color: "#9fc3b1", align: "right" });

  // the ranges as three figures
  const rec = Object.fromEntries((o.record?.h || []).map((x) => [x.h, x]));
  [7, 90, 365].forEach((d, i) => {
    const x = o.horizons.find((y) => y.h === d);
    const left = 64 + i * 324;
    text(SPAN[d], left, 1006, { w: 500, px: 27, color: "#9fc3b1" });
    text(`${signed(x.q[0], 0)} to ${signed(x.q[4], 0)}`, left, 1052, { w: 900, px: 37, max: 300 });
    text(`${fmt(at(x, 0))} to ${fmt(at(x, 4))}`, left, 1090, { w: 500, px: 23, color: "#9fc3b1", max: 300 });
  });
  text(`Learned from ${o.record.coins} coins' full price history. On past dates, ranges like these held`, 64, 1168, { w: 500, px: 26, color: "#cfe7db", max: W - 128 });
  text(`${rec[days]?.in8}% of the time. Past results, not a promise and not financial advice.`, 64, 1204, { w: 500, px: 26, color: "#cfe7db", max: W - 128 });
  text("createcrypto.in", 64, 1290, { w: 900, px: 38, color: "#3ddc97" });
  text("free AI analyst for 250+ coins", W - 64, 1290, { w: 500, px: 28, color: "#9fc3b1", align: "right" });
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  return blob && new File([blob], `${o.sym.toLowerCase()}-outlook-createcrypto.png`, { type: "image/png" });
}
