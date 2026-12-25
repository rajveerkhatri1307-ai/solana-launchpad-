// The logo maker's words: everything a logo "recipe" may hold. Shared by the drawing engine (engine.js), the instant
// designer in the browser (drafts.js) and the AI route on the server (api/logo-ai), which accepts nothing outside it.

export const BACKS = ["burst", "coin", "space", "neon", "sunset", "pop", "waves", "splash", "aurora", "mandala", "city", "chart", "flat", "circuit", "flames", "underwater", "spotlight", "snow", "money", "stripes", "kawaii", "matrix", "jungle", "royal", "mountains", "luxury"];
export const STYLES = ["3d", "sticker", "comic", "neon", "gold", "silver", "emerald", "ruby", "ice", "mono", "pixel"];
export const WEAR = ["shades", "pixel-shades", "laser-eyes", "heart-eyes", "diamond-eyes", "money-eyes", "star-eyes", "monocle", "nerd-glasses", "disguise", "hero-mask", "eye-patch", "crown", "top-hat", "cap", "cowboy-hat", "party-hat", "santa-hat", "beanie", "turban", "wizard-hat", "chef-hat", "viking-helmet", "graduation-cap", "army-helmet", "pilot-cap", "detective-hat", "straw-hat", "halo", "horns", "headband", "headphones", "space-helmet", "mustache", "gold-chain", "bow-tie", "scarf", "blush", "wings", "cape", "muscles", "aura"];
export const FX = ["sparkles", "coins", "stars", "hearts", "confetti", "bolts", "bubbles", "snowflakes", "notes", "petals", "embers", "cash", "gems"];
export const FRAMES = ["none", "ring", "gold", "neon", "dots", "hex"];
export const FONTS = ["guy", "bangers", "titan", "pixel", "orbit", "royal", "anton", "ops"];
export const TEXT_AT = ["none", "arc", "rim", "bottom", "ribbon"];

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (v) => HEX.test(String(v || ""));
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.min(hi, Math.max(lo, Number(v))) : d);
const one = (v, list, d) => (list.includes(v) ? v : d);

// A shape the AI drew itself: only paths, circles, ellipses, rectangles and polygons, only numbers and plain colours
const NUMS = /^[-\d\s.,eE]+$/;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz\d\s.,eE+-]{3,1500}$/;
export function cleanShape(x) {
  const fill = x?.fill === "none" ? "none" : isHex(x?.fill) ? x.fill : null;
  const stroke = isHex(x?.stroke) ? x.stroke : null;
  if (!fill && !stroke) return null;
  const paint = { fill: fill || "none", ...(stroke ? { stroke, w: num(x.w, 0.2, 14, 2) } : {}), ...(x.o != null ? { o: num(x.o, 0.05, 1, 1) } : {}) };
  if (typeof x.d === "string" && PATH.test(x.d.trim())) return { d: x.d.trim(), ...paint };
  if (x.r != null || x.rx != null) return { cx: num(x.cx, -20, 120, 50), cy: num(x.cy, -20, 120, 50), rx: num(x.rx ?? x.r, 0.3, 90, 10), ry: num(x.ry ?? x.r ?? x.rx, 0.3, 90, 10), ...paint };
  if (x.width != null) return { x: num(x.x, -20, 120, 0), y: num(x.y, -20, 120, 0), width: num(x.width, 0.3, 130, 10), height: num(x.height, 0.3, 130, 10), round: num(x.round, 0, 60, 0), ...paint };
  if (typeof x.points === "string" && NUMS.test(x.points) && x.points.length < 600) return { points: x.points.trim(), ...paint };
  return null;
}

// Where an AI-drawn character has its eyes [left x, right x, y] and the top of its head [x, y, width], for glasses and hats
const spots = (it) => {
  const nums = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(Number(x)) && x >= -10 && x <= 110) && v.map(Number);
  const [eyes, top] = [nums(it.eyes, 3), nums(it.top, 3)];
  return { ...(eyes && eyes[1] >= eyes[0] ? { eyes } : {}), ...(top && top[2] > 4 ? { top } : {}) };
};

/** How much room a list of shapes takes on its 100 x 100 sheet: [left, top, right, bottom]. */
export function boundsOf(shapes) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const put = (x, y, r = 0) => {
    b[0] = Math.min(b[0], x - r);
    b[1] = Math.min(b[1], y - r);
    b[2] = Math.max(b[2], x + r);
    b[3] = Math.max(b[3], y + r);
  };
  for (const s of shapes) {
    const w = s.stroke ? s.w / 2 : 0;
    if (s.rx != null) (put(s.cx - s.rx, s.cy - s.ry, w), put(s.cx + s.rx, s.cy + s.ry, w));
    else if (s.width != null) (put(s.x, s.y, w), put(s.x + s.width, s.y + s.height, w));
    else if (s.points) {
      const n = s.points.match(/-?[\d.]+/g)?.map(Number) || [];
      for (let i = 0; i + 1 < n.length; i += 2) put(n[i], n[i + 1], w);
    } else if (s.d) {
      let [x, y, sx, sy] = [0, 0, 0, 0];
      for (const [, c, rest] of s.d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
        const n = rest.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi)?.map(Number) || [];
        const C = c.toUpperCase();
        const rel = c !== C;
        const size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[C];
        if (C === "Z") [x, y] = [sx, sy];
        for (let i = 0; size && i + size <= n.length; i += size) {
          const [ox, oy] = rel ? [x, y] : [0, 0];
          if (C === "H") x = ox + n[i];
          else if (C === "V") y = oy + n[i];
          else {
            // the curve's pull points count half: a curve never reaches them
            if (C === "C" || C === "S" || C === "Q") for (let k = 0; k < size - 2; k += 2) put((ox + n[i + k] + x) / 2, (oy + n[i + k + 1] + y) / 2, w);
            [x, y] = [ox + n[i + size - 2], oy + n[i + size - 1]];
          }
          if (C === "M" && i === 0) [sx, sy] = [x, y];
          put(x, y, w);
        }
      }
    }
  }
  return b.every(Number.isFinite) && b[2] - b[0] > 1 && b[3] - b[1] > 1 ? b : [6, 6, 94, 94];
}

/** What the character wears: names from WEAR, each with its own colour if one was asked for ("cap#ff0000"). */
export function cleanWear(list) {
  const out = [];
  for (const w of Array.isArray(list) ? list : []) {
    const [name, hex] = String(w || "").split("#");
    if (!WEAR.includes(name) || out.some((o) => o.split("#")[0] === name)) continue;
    out.push(isHex("#" + hex) ? `${name}#${hex.toLowerCase()}` : name);
  }
  return out.slice(0, 6);
}

/** A recipe with only allowed values in it, or null when there is nothing to draw. `arts` = the picture names. */
export function cleanRecipe(r, arts) {
  if (!r || typeof r !== "object") return null;
  const has = (n) => (arts instanceof Set ? arts.has(n) : Boolean(arts?.[n]));
  const items = [];
  for (const it of Array.isArray(r.items) ? r.items.slice(0, 7) : []) {
    const shapes = Array.isArray(it?.draw) ? it.draw.slice(0, 40).map(cleanShape).filter(Boolean) : null;
    const art = String(it?.art || "");
    const letters = String(it?.letters || "").toUpperCase().replace(/[^A-Z0-9$.!?&+-]/g, "").slice(0, 5);
    if (!shapes?.length && !has(art) && !letters && !it?.photo) continue;
    items.push({
      ...(shapes?.length ? { draw: shapes, ...spots(it) } : it?.photo ? { photo: true, ...(it.full ? { full: true } : {}) } : has(art) ? { art } : { letters }),
      x: num(it.x, -10, 110, 50),
      y: num(it.y, -10, 110, 50),
      s: num(it.s, 6, 130, 72),
      rot: num(it.rot, -180, 180, 0),
      ...(it.flip ? { flip: true } : {}),
      ...(it.behind ? { behind: true } : {}),
      ...(isHex(it.paint) ? { paint: it.paint } : {}),
    });
  }
  if (!items.length) return null;
  const t = r.text || {};
  return {
    v: 1,
    back: one(r.back, BACKS, "burst"),
    colors: (Array.isArray(r.colors) ? r.colors : []).filter(isHex).slice(0, 4),
    style: one(r.style, STYLES, "3d"),
    items,
    wear: cleanWear(r.wear),
    fx: [...new Set((Array.isArray(r.fx) ? r.fx : []).filter((w) => FX.includes(w)))].slice(0, 3),
    frame: one(r.frame, FRAMES, "none"),
    text: { t: String(t.t || "").toUpperCase().replace(/[^A-Z0-9$.!?&'+# -]/g, "").slice(0, 16), at: one(t.at, TEXT_AT, "none"), font: one(t.font, FONTS, "guy"), ...(isHex(t.color) ? { color: t.color } : {}), ...(t.top ? { top: String(t.top).toUpperCase().replace(/[^A-Z0-9$.!?&'+# -]/g, "").slice(0, 20) } : {}) },
    ...(isHex(r.glow) ? { glow: r.glow } : {}),
    seed: Math.floor(num(r.seed, 0, 1e9, 1)),
    ...(r.name ? { name: String(r.name).slice(0, 40) } : {}),
  };
}

// Colours people name, English and Hindi written in English letters
export const COLORS = {
  red: "#ef4444", laal: "#ef4444", lal: "#ef4444", crimson: "#dc143c", maroon: "#8f1d2c", orange: "#f97316", saffron: "#ff9933", kesariya: "#ff9933", bhagwa: "#ff7a1a", narangi: "#f97316", amber: "#f59e0b", gold: "#f5b301", golden: "#f5b301", sona: "#f5b301", sunehra: "#f5b301", yellow: "#facc15", peela: "#facc15", pila: "#facc15", lime: "#a3e635", green: "#22c55e", hara: "#22c55e", emerald: "#10b981", mint: "#6ee7b7", teal: "#14b8a6", cyan: "#22d3ee", turquoise: "#2dd4bf", sky: "#38bdf8", blue: "#3b82f6", neela: "#3b82f6", nila: "#3b82f6", navy: "#1e3a8a", indigo: "#6366f1", violet: "#8b5cf6", purple: "#a855f7", baingani: "#a855f7", jamuni: "#7e22ce", magenta: "#d946ef", pink: "#ec4899", gulabi: "#ec4899", rose: "#f43f5e", brown: "#8b5a2b", bhura: "#8b5a2b", beige: "#e7d3ae", white: "#ffffff", safed: "#ffffff", silver: "#cbd5e1", chandi: "#cbd5e1", grey: "#94a3b8", gray: "#94a3b8", black: "#111827", kaala: "#111827", kala: "#111827", peach: "#ffb48a", coral: "#ff7f6e", bronze: "#b8763a",
};
