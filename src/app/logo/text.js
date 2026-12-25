// Lettering for the logo maker: letters are drawn from outlines (fonts.json, open-licensed fonts), so a logo looks the
// same on every device and needs no web font.
import { blurOf, dark, grad, light, lum, n1 } from "./paint";

let FONTS = {};
export const setFonts = (f) => (FONTS = f || {});
/** One letter's outline: capitals are 100 units high, standing on y = 0. */
export function glyph(font, ch) {
  const g = FONTS[font]?.[ch] || FONTS.guy?.[ch] || FONTS.guy?.["?"];
  if (ch === " ") return { w: Math.max(56, g?.[0] || 0), d: "" }; // thick outlines eat a font's own thin space
  return g ? { w: g[0], d: g[1] } : { w: 60, d: "" };
}
const widthOf = (gs, track) => gs.reduce((s, g) => s + g.w, 0) + track * Math.max(0, gs.length - 1);

/** Letters on a straight line, centred on x, standing on y, at most `max` wide. */
export function line(t, font, { x, y, h, max = 90, track = 5 }) {
  const gs = [...t].map((c) => glyph(font, c));
  const w = widthOf(gs, track) || 1;
  const k = Math.min(h / 100, max / w);
  let px = x - (w * k) / 2;
  let svg = "";
  for (const g of gs) {
    if (g.d) svg += `<path transform="translate(${n1(px)} ${n1(y)}) scale(${(k).toFixed(4)})" d="${g.d}"/>`;
    px += (g.w + track) * k;
  }
  return { svg, w: w * k, h: 100 * k, k };
}
/** Letters along a circle: over the top, or along the bottom reading left to right. r = the line they stand on. */
export function arc(t, font, { cx = 50, cy = 50, r, h, top = false, maxDeg = 150, track = 7 }) {
  const gs = [...t].map((c) => glyph(font, c));
  const w = widthOf(gs, track) || 1;
  let k = h / 100;
  const mid = () => (top ? r + k * 50 : r - k * 50);
  const deg = () => ((w * k) / mid()) * (180 / Math.PI);
  while (deg() > maxDeg && k > 0.012) k *= 0.97;
  let a = top ? -90 - deg() / 2 : 90 + deg() / 2;
  let svg = "";
  for (const g of gs) {
    const half = ((g.w * k) / 2 / mid()) * (180 / Math.PI);
    const at = top ? a + half : a - half;
    const rad = (at * Math.PI) / 180;
    if (g.d) svg += `<path transform="translate(${n1(cx + r * Math.cos(rad))} ${n1(cy + r * Math.sin(rad))}) rotate(${n1(top ? at + 90 : at - 90)}) scale(${k.toFixed(4)}) translate(${n1(-g.w / 2)} 0)" d="${g.d}"/>`;
    const step = (((g.w + track) * k) / mid()) * (180 / Math.PI);
    a += top ? step : -step;
  }
  return { svg, deg: deg(), h: 100 * k, k };
}

const METAL = {
  gold: ["#fffbe0", "#ffd75e", "#a8640a", "#ffe890", "#f0a81c", "#6b3a02"],
  silver: ["#ffffff", "#cfd9e6", "#66758c", "#f4f8fc", "#a9b7c9", "#39455a"],
  emerald: ["#eafff6", "#4be3a1", "#04603f", "#a8f7d4", "#17b877", "#03402a"],
  ruby: ["#fff0f2", "#ff6d86", "#7a0520", "#ffc2cc", "#e11d48", "#4f0315"],
  ice: ["#ffffff", "#a6ecff", "#1c79b8", "#e8fbff", "#4fc3f0", "#0b3c66"],
};
const use = (id, a) => `<use href="#${id}" ${a}/>`;

/** Paints letters: look = pop | sticker | neon | gold | silver | emerald | ruby | ice | flat. */
export function dress(id, shape, look, { main = "#ffd23f", deep = "#1a0f24", glow, soft = 1 } = {}) {
  const u = shape.h / 10; // sizes follow the letters'
  let s = `<defs><g id="${id}">${shape.svg}</g>`;
  if (look === "neon") {
    const g = glow || main;
    return `${s}${blurOf(id + "b", 1.5 * soft * u)}${blurOf(id + "c", 0.55 * u)}</defs>${use(id, `fill="none" stroke="${g}" stroke-width="22" stroke-linejoin="round" filter="url(#${id}b)"`)}${use(id, `fill="${dark(g, 0.75)}" fill-opacity=".55" stroke="${g}" stroke-width="11" stroke-linejoin="round" filter="url(#${id}c)"`)}${use(id, `fill="none" stroke="${light(g, 0.8)}" stroke-width="5" stroke-linejoin="round"`)}`;
  }
  if (look === "flat") return `${s}</defs>${use(id, `fill="${main}"`)}`;
  const m = METAL[look];
  s += m ? grad(id + "g", [[0, m[0]], [0.3, m[1]], [0.5, m[2]], [0.52, m[3]], [0.78, m[4]], [1, m[5]]]) : grad(id + "g", [[0, light(main, 0.62)], [0.46, light(main, 0.1)], [0.5, main], [1, dark(main, 0.22)]]);
  s += `${blurOf(id + "b", 0.9 * u)}${grad(id + "h", [[0, "#fff", 0.8], [0.44, "#fff", 0.1], [0.45, "#fff", 0], [1, "#fff", 0]])}</defs>`;
  const ink = m ? m[5] : deep;
  s += use(id, `fill="#000" fill-opacity=".5" stroke="#000" stroke-opacity=".5" stroke-width="24" stroke-linejoin="round" transform="translate(0 ${n1(1.7 * u)})" filter="url(#${id}b)"`);
  if (look === "sticker") s += use(id, `fill="#fff" stroke="#fff" stroke-width="46" stroke-linejoin="round"`);
  for (let i = 5; i >= 1; i--) s += use(id, `fill="${ink}" stroke="${ink}" stroke-width="23" stroke-linejoin="round" transform="translate(0 ${n1(i * 0.24 * u)})"`);
  s += use(id, `fill="${ink}" stroke="${ink}" stroke-width="23" stroke-linejoin="round"`);
  if (!m && lum(main) < 0.86 && look !== "sticker") s += use(id, `fill="#fff" stroke="#fff" stroke-width="7" stroke-linejoin="round"`);
  return s + use(id, `fill="url(#${id}g)"`) + use(id, `fill="url(#${id}h)"`);
}

/** A round letter sign (one to five letters) as a picture of its own, 32 units wide, with real depth. */
export function monogram(id, letters, look, { main, deep }) {
  const shape = line(letters, letters.length > 3 ? "anton" : "titan", { x: 16, y: 24.5, h: letters.length === 1 ? 22 : 17, max: 28, track: 6 });
  const lift = letters.length === 1 ? 0 : (shape.h - 17) / 2;
  let side = "";
  for (let i = 7; i >= 1; i--) side += `<use href="#${id}" fill="${dark(main, 0.5 + i * 0.02)}" stroke="${dark(main, 0.5 + i * 0.02)}" stroke-width="9" stroke-linejoin="round" transform="translate(${n1(i * 0.17)} ${n1(i * 0.24)})"/>`;
  const m = METAL[look];
  return {
    svg: `<g transform="translate(0 ${n1(lift)})"><defs><g id="${id}">${shape.svg}</g>${m ? grad(id + "g", [[0, m[0]], [0.3, m[1]], [0.5, m[2]], [0.52, m[3]], [0.78, m[4]], [1, m[5]]]) : grad(id + "g", [[0, light(main, 0.66)], [0.5, main], [1, dark(main, 0.18)]])}${grad(id + "h", [[0, "#fff", 0.75], [0.42, "#fff", 0.08], [0.43, "#fff", 0], [1, "#fff", 0]])}</defs>${side}<use href="#${id}" fill="${deep}" stroke="${light(main, 0.75)}" stroke-width="9" stroke-linejoin="round"/><use href="#${id}" fill="url(#${id}g)"/><use href="#${id}" fill="url(#${id}h)"/></g>`,
    box: [16 - shape.w / 2 - 0.8, 24.5 - shape.h - 0.8 + lift, 16 + shape.w / 2 + 2, 26.4 + lift],
  };
}
