// Colour sums and small SVG helpers for the logo maker.

export const rgbOf = (h) => {
  const s = h.length === 4 ? h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h.slice(1, 7);
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
export const hexOf = (r, g, b) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
export const mix = (a, b, t) => {
  const [p, q] = [rgbOf(a), rgbOf(b)];
  return hexOf(...p.map((v, i) => v + (q[i] - v) * t));
};
export const light = (c, k = 0.3) => mix(c, "#ffffff", k);
export const dark = (c, k = 0.3) => mix(c, "#05060f", k);
export const lum = (c) => {
  const [r, g, b] = rgbOf(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};
export function hsl(c) {
  const [r, g, b] = rgbOf(c).map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, Math.min(1, s), l];
}
export function fromHsl(h, s, l) {
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const f = (n) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return hexOf(f(0) * 255, f(8) * 255, f(4) * 255);
}
export const turn = (c, deg) => {
  const [h, s, l] = hsl(c);
  return fromHsl(h + deg, s, l);
};
export const hueGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** The same number for the same seed, so a design never changes by itself. */
export function rnd(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const n1 = (v) => Math.round(v * 100) / 100;

/** A finished picture with another main colour: its own shades keep their depth, a red tongue or black eyes stay. */
export function repaint(svg, main, to) {
  const [mh, ms, ml] = hsl(main);
  const [th, ts, tl] = hsl(to);
  const plain = ts < 0.14; // black, white or grey wanted
  const greyArt = ms < 0.2;
  const one = (c) => {
    const [h, s, l] = hsl(c);
    if (l < 0.17 || (l > 0.985 && !greyArt)) return c;
    if (greyArt ? s > 0.34 && hueGap(h, mh) > 40 : s > 0.12 && hueGap(h, mh) > 58) return c;
    if (plain) return fromHsl(h, s * 0.12, tl < 0.35 ? 0.1 + l * 0.3 : tl > 0.8 ? 1 - (1 - l) * 0.32 : l);
    const gap = greyArt ? 0 : (((h - mh + 540) % 360) - 180) * 0.35;
    const k = ts * (greyArt ? 0.75 : 0.5 + 0.5 * Math.min(1, s / Math.max(0.2, ms)));
    return fromHsl(th + gap, k, l + (tl - ml) * (l > 0.9 ? 0.12 : 0.42));
  };
  return svg
    .replace(/(fill|stroke|stop-color|flood-color)="(#[0-9a-f]{3}(?:[0-9a-f]{3})?)"/gi, (_, k, c) => `${k}="${one(c)}"`)
    .replace(/values="([^"]+)"/g, (all, v) => {
      const m = v.trim().split(/[\s,]+/).map(Number);
      if (m.length !== 20 || m[0] || m[1] || m[2] || m[5] || m[6] || m[7]) return all;
      const c = rgbOf(one(hexOf(m[4] * 255, m[9] * 255, m[14] * 255)));
      [m[4], m[9], m[14]] = c.map((x) => n1(x / 255));
      return `values="${m.join(" ")}"`;
    });
}

/** The inside of a picture file, with its ids made unique so several can sit in one drawing. */
export function insideOf(svg, id) {
  return svg
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/\bid="([^"]+)"/g, `id="${id}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${id}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${id}$1"`);
}

export const grad = (id, stops, o = {}) => {
  const st = stops.map(([at, c, a]) => `<stop offset="${at}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ""}/>`).join("");
  if (o.r) return `<radialGradient id="${id}" cx="${o.x ?? 50}" cy="${o.y ?? 50}" r="${o.r}" gradientUnits="userSpaceOnUse"${o.t ? ` gradientTransform="${o.t}"` : ""}>${st}</radialGradient>`;
  if (o.box) return `<radialGradient id="${id}" cx="${o.box[0]}" cy="${o.box[1]}" r="${o.box[2]}">${st}</radialGradient>`;
  return `<linearGradient id="${id}" x1="${o.x1 ?? 0}" y1="${o.y1 ?? 0}" x2="${o.x2 ?? 0}" y2="${o.y2 ?? 1}"${o.user ? ' gradientUnits="userSpaceOnUse"' : ""}>${st}</linearGradient>`;
};

/** Soft light from the top left and shade at the bottom right: turns a flat shape into the library's 3D look. */
export const clay = (id, { hi = 0.55, lo = 0.42, d = 0.7, blur = 0.7, tone = "#3a1040" } = {}) => {
  const [r, g, b] = rgbOf(tone).map((v) => n1(v / 255));
  return `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feOffset in="SourceAlpha" dx="${-d}" dy="${-d * 1.2}" result="o1"/><feGaussianBlur in="o1" stdDeviation="${blur}" result="b1"/><feComposite in="SourceAlpha" in2="b1" operator="out" result="s1"/><feColorMatrix in="s1" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${lo} 0" result="c1"/><feOffset in="SourceAlpha" dx="${d * 0.8}" dy="${d}" result="o2"/><feGaussianBlur in="o2" stdDeviation="${blur}" result="b2"/><feComposite in="SourceAlpha" in2="b2" operator="out" result="s2"/><feColorMatrix in="s2" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 ${hi} 0" result="c2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="c1"/><feMergeNode in="c2"/></feMerge></filter>`;
};

export const blurOf = (id, s) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${s}"/></filter>`;

/** A star or flower outline: n points between two distances. */
export const starPath = (cx, cy, R, r, n = 5, rot = -90) => {
  let d = "";
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const q = i % 2 ? r : R;
    d += `${i ? "L" : "M"}${n1(cx + q * Math.cos(a))} ${n1(cy + q * Math.sin(a))}`;
  }
  return d + "Z";
};
/** A four-pointed glint. */
export const glint = (x, y, r, k = 0.13) => `M${n1(x)} ${n1(y - r)}Q${n1(x + r * k)} ${n1(y - r * k)} ${n1(x + r)} ${n1(y)}Q${n1(x + r * k)} ${n1(y + r * k)} ${n1(x)} ${n1(y + r)}Q${n1(x - r * k)} ${n1(y + r * k)} ${n1(x - r)} ${n1(y)}Q${n1(x - r * k)} ${n1(y - r * k)} ${n1(x)} ${n1(y - r)}Z`;
export const heartPath = (x, y, s) => `M${n1(x)} ${n1(y + s * 0.92)}C${n1(x - s * 1.5)} ${n1(y - s * 0.05)} ${n1(x - s * 0.95)} ${n1(y - s * 1.05)} ${n1(x)} ${n1(y - s * 0.38)}C${n1(x + s * 0.95)} ${n1(y - s * 1.05)} ${n1(x + s * 1.5)} ${n1(y - s * 0.05)} ${n1(x)} ${n1(y + s * 0.92)}Z`;
