// Things a character can wear, drawn in the character's own 32 x 32 units and placed by its anchors (anchors.js).
// Each one gives { svg, box } and may set behind (drawn behind the character), over (light that no style recolours)
// or held (drawn only where the character is: a headband that follows the head's outline).
import { blurOf, clay, dark, glint, grad, heartPath, light, n1, starPath } from "./paint";

const GOLD = ["#fff3b0", "#ffd75e", "#f0a81c", "#9a5b08"];

// Library pictures worn as they are: picture, the point that touches the head, its width there, how far down it sits
const HATS = {
  crown: ["crown", 16, 27.6, 25, 1, 1.7],
  "top-hat": ["top-hat", 16, 26.6, 28, 1.12, 1.6],
  cap: ["billed-cap", 19.2, 21.4, 21, 1.16, 2.2],
  "graduation-cap": ["graduation-cap", 16, 21, 28, 1.3, 1.5],
  "santa-hat": ["w-santa", 14.8, 8, 21, 1.12, 1.4],
  "chef-hat": ["w-chef", 15.7, 7.2, 14.5, 1, 1.4],
  turban: ["w-turban", 16, 11.6, 24, 1.42, 3.4],
  "pilot-cap": ["w-pilot", 16, 7.8, 13.3, 1.1, 1.7],
  "detective-hat": ["w-detective", 15, 10, 20, 1.36, 1.6],
  halo: ["w-halo", 16, 5, 27, 0.92, -2.4],
  horns: ["w-horns", 16, 11, 20, 1.02, 1.9],
};
const HAT_PAINT = { halo: "#ffc93c", horns: "#e11d48", turban: "#ff7a1a" };

/** The library pictures these things need. */
export const wearArts = (list) => (list || []).flatMap((w) => (HATS[w] ? [HATS[w][0]] : { shades: ["sunglasses"], "bow-tie": ["ribbon"], wings: ["wing"], muscles: ["flexed-biceps"], "nerd-glasses": ["w-nerd"], disguise: ["w-disguise"], monocle: ["w-monocle"], "hero-mask": ["w-mask"] }[w] || []));

function put(ctx, name, { ax, ay, x, y, k, ky = k, rot = 0, flip = false, paint }) {
  const [x0, y0, x1, y1] = ctx.boxOf(name);
  const s = flip ? -k : k;
  const co = Math.cos((rot * Math.PI) / 180);
  const si = Math.sin((rot * Math.PI) / 180);
  const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([px, py]) => [(px - ax) * s, (py - ay) * ky]).map(([px, py]) => [x + px * co - py * si, y + px * si + py * co]);
  return {
    svg: `<g transform="translate(${n1(x)} ${n1(y)})${rot ? ` rotate(${rot})` : ""} scale(${n1(s * 100) / 100} ${n1(ky * 100) / 100}) translate(${-ax} ${-ay})">${ctx.art(name, paint)}</g>`,
    box: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
  };
}

const eyesOf = (a) => (a.side ? [a.l] : [a.l, a.r]);
const gapOf = (a) => (a.side ? 6 : a.r - a.l);

/** A gold coin with a letter on it: a pendant, a coin in the air, a whole background. */
export function coinDisc(ctx, id, x, y, r, letter, tone = "#ffc21f") {
  const [a, b, c, d] = [light(tone, 0.72), light(tone, 0.25), dark(tone, 0.12), dark(tone, 0.52)];
  const g = letter ? ctx.glyph("titan", letter) : null;
  const k = (r * 0.92) / 100;
  return (
    `<defs>${grad(id + "m", [[0, a], [0.35, b], [0.7, c], [1, d]], { x1: 0.1, y1: 0, x2: 0.9, y2: 1 })}${grad(id + "n", [[0, c], [0.5, b], [1, a]], { x1: 0.1, y1: 0, x2: 0.9, y2: 1 })}</defs>` +
    `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${d}"/><circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r * 0.96)}" fill="url(#${id}m)"/>` +
    `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r * 0.76)}" fill="url(#${id}n)" stroke="${d}" stroke-opacity=".5" stroke-width="${n1(r * 0.05)}"/>` +
    (g ? `<g transform="translate(${n1(x - (g.w * k) / 2)} ${n1(y + 50 * k)}) scale(${n1(k * 1000) / 1000})"><path d="${g.d}" fill="${dark(tone, 0.6)}" transform="translate(5 9)"/><path d="${g.d}" fill="${a}"/></g>` : `<path d="${starPath(x, y, r * 0.46, r * 0.2, 5)}" fill="${a}" stroke="${d}" stroke-width="${n1(r * 0.05)}"/>`) +
    `<path d="M${n1(x - r * 0.72)} ${n1(y - r * 0.34)}A${n1(r * 0.8)} ${n1(r * 0.8)} 0 0 1 ${n1(x - r * 0.1)} ${n1(y - r * 0.8)}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-linecap="round" stroke-width="${n1(r * 0.1)}"/>`
  );
}

const W = {
  shades(a, ctx) {
    if (a.side) {
      const k = Math.max(0.3, a.tw / 26);
      const [w, h] = [9.6 * k, 7.2 * k];
      const x = a.l - w * 0.52;
      const y = a.e - h * 0.46;
      return {
        svg: `<defs>${grad(ctx.id + "sh", [[0, "#6a5a92"], [0.45, "#2a1f46"], [1, "#0d0818"]])}</defs><path d="M${n1(a.l + w * 0.4)} ${n1(y + h * 0.22)}l${n1(a.tw * 0.55)} ${n1(-h * 0.06)}" stroke="#1b1230" stroke-width="${n1(h * 0.2)}" stroke-linecap="round"/><path d="M${n1(x)} ${n1(y + h * 0.14)}q${n1(w * 0.5)} ${n1(-h * 0.28)} ${n1(w)} 0q${n1(w * 0.06)} ${n1(h * 0.86)} ${n1(-w * 0.5)} ${n1(h * 0.88)}q${n1(-w * 0.54)} 0 ${n1(-w * 0.5)} ${n1(-h * 0.88)}Z" fill="url(#${ctx.id}sh)" stroke="#1b1230" stroke-width="${n1(h * 0.12)}"/><path d="M${n1(x + w * 0.2)} ${n1(y + h * 0.3)}l${n1(w * 0.16)} 0l${n1(-w * 0.12)} ${n1(h * 0.4)}l${n1(-w * 0.1)} ${n1(-h * 0.12)}Z" fill="#fff" fill-opacity=".8"/>`,
        box: [x, y, x + w + a.tw * 0.3, y + h],
      };
    }
    const k = Math.max(gapOf(a) / 14.6, (a.tw * 1.22) / 28);
    return put(ctx, "sunglasses", { ax: 16, ay: 15.4, x: (a.l + a.r) / 2, y: a.e, k });
  },
  "pixel-shades"(a, ctx) {
    const rows = a.side ? ["111111111", "012121110", "001212100", "000111000"] : ["111111111111111111", "001212111012121110", "000121210001212100", "000011100000111000"];
    const u = a.side ? a.tw / 10 : Math.max(gapOf(a) / 8, (a.tw * 1.3) / 18);
    const cols = rows[0].length;
    const x = (a.side ? a.l + u * 0.5 : (a.l + a.r) / 2) - (cols * u) / 2;
    const y = a.e - u * 1.7;
    let d = "";
    let w = "";
    rows.forEach((r, j) => [...r].forEach((c, i) => {
      const cell = `M${n1(x + i * u)} ${n1(y + j * u)}h${n1(u + 0.03)}v${n1(u + 0.03)}h${n1(-u - 0.03)}Z`;
      if (c === "1") d += cell;
      if (c === "2") w += cell;
    }));
    return { svg: `<path d="${d}" fill="#0b0b12"/><path d="${w}" fill="#fff"/>`, box: [x, y, x + cols * u, y + 4 * u] };
  },
  "laser-eyes"(a, ctx) {
    const c = ctx.accentOf("laser", "#ff1a1a");
    const r = Math.max(2, Math.min(3, gapOf(a) * 0.28));
    const id = ctx.id + "lz";
    let s = `<defs>${grad(id, [[0, "#fff"], [0.16, "#fff"], [0.3, light(c, 0.55)], [0.5, c, 0.95], [1, c, 0]], { box: [0.5, 0.5, 0.5] })}${grad(id + "s", [[0, c, 0], [0.38, c, 0.9], [0.5, "#ffffff"], [0.62, c, 0.9], [1, c, 0]], { x1: 0, x2: 1, y2: 0 })}${blurOf(id + "b", 0.28)}</defs>`;
    for (const x of eyesOf(a)) {
      const flare = (rot, len, th) => `<ellipse cx="${n1(x)}" cy="${n1(a.e)}" rx="${n1(len)}" ry="${n1(th)}" fill="url(#${id}s)" transform="rotate(${rot} ${n1(x)} ${n1(a.e)})" filter="url(#${id}b)"/>`;
      s += `<circle cx="${n1(x)}" cy="${n1(a.e)}" r="${n1(r * 1.9)}" fill="url(#${id})"/>${flare(-8, r * 6, r * 0.32)}${flare(52, r * 2.2, r * 0.16)}${flare(-68, r * 2.2, r * 0.16)}<circle cx="${n1(x)}" cy="${n1(a.e)}" r="${n1(r * 0.42)}" fill="#fff"/>`;
    }
    return { svg: "", over: s, box: [Math.min(a.l, a.r) - r * 1.6, a.e - r, Math.max(a.l, a.r) + r * 1.6, a.e + r] };
  },
  "heart-eyes"(a, ctx) {
    const r = Math.max(2.5, gapOf(a) * 0.36);
    return { svg: `<defs>${grad(ctx.id + "he", [[0, "#ff7b93"], [0.5, "#ff2350"], [1, "#b4003c"]])}</defs>` + eyesOf(a).map((x) => `<path d="${heartPath(x, a.e, r)}" fill="url(#${ctx.id}he)" stroke="#7a0a2e" stroke-width=".35"/><ellipse cx="${n1(x - r * 0.48)}" cy="${n1(a.e - r * 0.34)}" rx="${n1(r * 0.24)}" ry="${n1(r * 0.17)}" fill="#fff" fill-opacity=".85" transform="rotate(-35 ${n1(x - r * 0.48)} ${n1(a.e - r * 0.34)})"/>`).join(""), box: [a.l - r, a.e - r, a.r + r, a.e + r] };
  },
  "star-eyes"(a, ctx) {
    const r = Math.max(2.8, gapOf(a) * 0.4);
    return { svg: `<defs>${grad(ctx.id + "se", [[0, "#fff6a8"], [0.5, "#ffcf1f"], [1, "#e58a00"]])}</defs>` + eyesOf(a).map((x) => `<path d="${starPath(x, a.e, r, r * 0.46)}" fill="url(#${ctx.id}se)" stroke="#7a3d00" stroke-width=".4" stroke-linejoin="round"/>`).join(""), box: [a.l - r, a.e - r, a.r + r, a.e + r] };
  },
  "diamond-eyes"(a) {
    const r = Math.max(2.6, gapOf(a) * 0.38);
    return {
      svg: eyesOf(a).map((x) => {
        const [y, w, h] = [a.e, r, r * 0.95];
        const p = (px, py) => `${n1(x + px * w)} ${n1(y + py * h)}`;
        return `<path d="M${p(-0.6, -0.8)}L${p(0.6, -0.8)}L${p(1.05, -0.2)}L${p(0, 1.05)}L${p(-1.05, -0.2)}Z" fill="#28b9f5" stroke="#0a3d73" stroke-width=".34" stroke-linejoin="round"/><path d="M${p(-0.6, -0.8)}L${p(-0.38, -0.2)}L${p(-1.05, -0.2)}Z" fill="#8fe3ff"/><path d="M${p(-0.38, -0.2)}L${p(0, -0.8)}L${p(0.38, -0.2)}Z" fill="#e3f9ff"/><path d="M${p(0.6, -0.8)}L${p(0.38, -0.2)}L${p(1.05, -0.2)}Z" fill="#4fcbfa"/><path d="M${p(-0.38, -0.2)}L${p(0.38, -0.2)}L${p(0, 1.05)}Z" fill="#6cd8ff"/><path d="M${p(0.38, -0.2)}L${p(1.05, -0.2)}L${p(0, 1.05)}Z" fill="#1487cf"/>`;
      }).join(""),
      box: [a.l - r, a.e - r, a.r + r, a.e + r],
    };
  },
  "money-eyes"(a, ctx) {
    const r = Math.max(2.6, gapOf(a) * 0.4);
    const g = ctx.glyph("titan", "$");
    const k = (r * 1.7) / 100;
    return { svg: eyesOf(a).map((x) => `<circle cx="${n1(x)}" cy="${n1(a.e)}" r="${n1(r)}" fill="#fff" stroke="#0c3b24" stroke-width=".35"/><g transform="translate(${n1(x - (g.w * k) / 2)} ${n1(a.e + 50 * k)}) scale(${n1(k * 1000) / 1000})"><path d="${g.d}" fill="#0fa958" stroke="#064b28" stroke-width="7" paint-order="stroke"/></g>`).join(""), box: [a.l - r, a.e - r, a.r + r, a.e + r] };
  },
  "nerd-glasses": (a, ctx) => put(ctx, "w-nerd", { ax: a.side ? 9.5 : 16, ay: 13.6, x: a.side ? a.l : (a.l + a.r) / 2, y: a.e, k: a.side ? a.tw / 22 : Math.max(gapOf(a) / 13, a.tw / 30) }),
  disguise: (a, ctx) => put(ctx, "w-disguise", { ax: a.side ? 9.5 : 16, ay: 13.6, x: a.side ? a.l : (a.l + a.r) / 2, y: a.e, k: a.side ? a.tw / 24 : Math.max(gapOf(a) / 13, a.tw / 30) }),
  monocle: (a, ctx) => put(ctx, "w-monocle", { ax: 21, ay: 11.8, x: a.side ? a.l : a.r, y: a.e, k: Math.max(0.42, gapOf(a) / 12), paint: "#e7a917" }),
  "hero-mask"(a, ctx) {
    const c = ctx.accentOf("mask", "#e11d48");
    const g = gapOf(a);
    const [w, h] = [g * 0.95 + 2.2, g * 0.52 + 1.6];
    const x = a.side ? a.l : (a.l + a.r) / 2;
    const eye = eyesOf(a).map((ex) => `<ellipse cx="${n1(ex)}" cy="${n1(a.e)}" rx="${n1(g * 0.2 + 0.7)}" ry="${n1(g * 0.15 + 0.7)}" fill="#fff"/><circle cx="${n1(ex)}" cy="${n1(a.e)}" r="${n1(g * 0.07 + 0.45)}" fill="#1b1230"/>`).join("");
    return { held: `<rect x="-4" y="${n1(a.e - h * 0.3)}" width="40" height="${n1(h * 0.42)}" fill="${dark(c, 0.25)}"/>`, svg: `<defs>${grad(ctx.id + "hm", [[0, light(c, 0.3)], [0.6, c], [1, dark(c, 0.35)]])}</defs><path d="M${n1(x - w)} ${n1(a.e - h * 0.7)}Q${n1(x)} ${n1(a.e - h * 0.25)} ${n1(x + w)} ${n1(a.e - h * 0.7)}Q${n1(x + w * 1.05)} ${n1(a.e + h * 0.9)} ${n1(x + w * 0.4)} ${n1(a.e + h * 0.72)}Q${n1(x)} ${n1(a.e + h * 0.3)} ${n1(x - w * 0.4)} ${n1(a.e + h * 0.72)}Q${n1(x - w * 1.05)} ${n1(a.e + h * 0.9)} ${n1(x - w)} ${n1(a.e - h * 0.7)}Z" fill="url(#${ctx.id}hm)"/>${eye}`, box: [x - w, a.e - h, x + w, a.e + h] };
  },
  "eye-patch"(a) {
    const r = Math.max(2.3, gapOf(a) * 0.38);
    const x = a.l;
    return { held: `<path d="M-6 ${n1(a.e - 7.5)}L${n1(x)} ${n1(a.e - 0.5)}L38 ${n1(a.e - 11)}" fill="none" stroke="#17101f" stroke-width=".9"/>`, svg: `<path d="M${n1(x - r)} ${n1(a.e - r * 0.75)}Q${n1(x)} ${n1(a.e - r * 1.15)} ${n1(x + r)} ${n1(a.e - r * 0.75)}Q${n1(x + r * 1.05)} ${n1(a.e + r * 1.1)} ${n1(x)} ${n1(a.e + r * 1.15)}Q${n1(x - r * 1.05)} ${n1(a.e + r * 1.1)} ${n1(x - r)} ${n1(a.e - r * 0.75)}Z" fill="#1d1428"/><path d="M${n1(x - r * 0.6)} ${n1(a.e - r * 0.55)}Q${n1(x - r * 0.1)} ${n1(a.e - r * 0.8)} ${n1(x + r * 0.4)} ${n1(a.e - r * 0.62)}" stroke="#7a6a92" stroke-width=".4" fill="none" stroke-linecap="round"/>`, box: [x - r, a.e - r, x + r, a.e + r] };
  },
  "party-hat"(a, ctx) {
    const [c, d] = [ctx.accentOf("hat", "#ff3d8b"), ctx.c[2] && ctx.c[2] !== ctx.c[0] ? ctx.c[2] : "#ffd23f"];
    const [w, h] = [a.tw * 0.36, a.tw * 0.98];
    const [x, y] = [a.tx, a.ty + 1.5];
    const id = ctx.id + "ph";
    const cone = `M${n1(x)} ${n1(y - h)}L${n1(x + w)} ${n1(y)}Q${n1(x)} ${n1(y + w * 0.34)} ${n1(x - w)} ${n1(y)}Z`;
    let st = "";
    for (let i = 0; i < 5; i++) st += `<path d="M${n1(x - w * 1.2)} ${n1(y - h + h * (0.28 + i * 0.27))}L${n1(x + w * 1.2)} ${n1(y - h + h * (0.06 + i * 0.27))}" stroke="${d}" stroke-width="${n1(h * 0.09)}"/>`;
    return { svg: `<defs>${clay(id + "f", { d: 0.5, blur: 0.6 })}<clipPath id="${id}"><path d="${cone}"/></clipPath></defs><g transform="rotate(8 ${n1(x)} ${n1(y)})"><g filter="url(#${id}f)"><path d="${cone}" fill="${c}"/><g clip-path="url(#${id})">${st}</g></g><path d="${starPath(x, y - h, a.tw * 0.15, a.tw * 0.08, 9)}" fill="${light(d, 0.25)}" filter="url(#${id}f)"/></g>`, box: [x - w, y - h - a.tw * 0.14, x + w + 1, y + 1] };
  },
  beanie(a, ctx) {
    const c = ctx.accentOf("hat", "#ef4444");
    const id = ctx.id + "bn";
    const [w, h] = [a.tw * 0.54, a.tw * 0.62];
    const [x, y] = [a.tx, a.ty + 1.6];
    let ribs = "";
    for (let i = -5; i <= 5; i++) ribs += `M${n1(x + (i * w) / 5.6)} ${n1(y - 1.5 + Math.abs(i) * 0.05)}v2.6`;
    return { svg: `<defs>${clay(id, { d: 0.6, blur: 0.8 })}</defs><circle cx="${n1(x)}" cy="${n1(y - h - 0.6)}" r="${n1(a.tw * 0.15)}" fill="${light(c, 0.72)}" filter="url(#${id})"/><path d="M${n1(x - w)} ${n1(y)}C${n1(x - w)} ${n1(y - h * 1.34)} ${n1(x + w)} ${n1(y - h * 1.34)} ${n1(x + w)} ${n1(y)}Z" fill="${c}" filter="url(#${id})"/><rect x="${n1(x - w - 0.7)}" y="${n1(y - 2)}" width="${n1(w * 2 + 1.4)}" height="3.5" rx="1.5" fill="${light(c, 0.28)}" filter="url(#${id})"/><path d="${ribs}" stroke="${dark(c, 0.3)}" stroke-opacity=".35" stroke-width=".35"/>`, box: [x - w - 0.7, y - h - a.tw * 0.18, x + w + 0.7, y + 1.5] };
  },
  "viking-helmet"(a, ctx) {
    const id = ctx.id + "vk";
    const [w, h] = [a.tw * 0.5, a.tw * 0.5];
    const [x, y] = [a.tx, a.ty + 1.7];
    const horn = (s) => `<path d="M${n1(x + s * w * 0.86)} ${n1(y - h * 0.5)}C${n1(x + s * w * 1.5)} ${n1(y - h * 0.42)} ${n1(x + s * w * 1.72)} ${n1(y - h * 1.1)} ${n1(x + s * w * 1.52)} ${n1(y - h * 1.85)}C${n1(x + s * w * 2.25)} ${n1(y - h * 1)} ${n1(x + s * w * 1.85)} ${n1(y + h * 0.2)} ${n1(x + s * w * 0.82)} ${n1(y - h * 0.02)}Z" fill="url(#${id}h)" filter="url(#${id})"/>`;
    let riv = "";
    for (let i = -3; i <= 3; i++) riv += `<circle cx="${n1(x + (i * w) / 3.4)}" cy="${n1(y - 0.5)}" r=".42" fill="#fff3b0"/>`;
    return { svg: `<defs>${clay(id, { d: 0.55, blur: 0.7 })}${grad(id + "d", [[0, "#f4f7fb"], [0.5, "#a9b5c6"], [1, "#5d6880"]])}${grad(id + "h", [[0, "#fffaf0"], [0.6, "#ecd6ac"], [1, "#a87945"]])}</defs>${horn(-1)}${horn(1)}<path d="M${n1(x - w)} ${n1(y)}C${n1(x - w)} ${n1(y - h * 1.5)} ${n1(x + w)} ${n1(y - h * 1.5)} ${n1(x + w)} ${n1(y)}Z" fill="url(#${id}d)" filter="url(#${id})"/><path d="M${n1(x - 0.9)} ${n1(y - h * 1.1)}h1.8v${n1(h * 1.1)}h-1.8Z" fill="#f0a81c"/><rect x="${n1(x - w - 0.5)}" y="${n1(y - 1.7)}" width="${n1(w * 2 + 1)}" height="2.5" rx="1" fill="#f0a81c" filter="url(#${id})"/>${riv}`, box: [x - w * 1.95, y - h * 1.85, x + w * 1.95, y + 1] };
  },
  "army-helmet"(a, ctx) {
    const id = ctx.id + "ah";
    const [w, h] = [a.tw * 0.58, a.tw * 0.6];
    const [x, y] = [a.tx, a.ty + 1.9];
    const dome = `M${n1(x - w)} ${n1(y)}C${n1(x - w)} ${n1(y - h * 1.4)} ${n1(x + w)} ${n1(y - h * 1.4)} ${n1(x + w)} ${n1(y)}Z`;
    const blobs = [[-0.6, 0.4, 0.3, "#33491f"], [0.1, 0.8, 0.34, "#7d7a43"], [0.62, 0.36, 0.26, "#33491f"], [-0.1, 0.25, 0.24, "#7d7a43"], [0.35, 0.98, 0.22, "#33491f"], [-0.45, 0.88, 0.2, "#7d7a43"]].map(([bx, by, br, c]) => `<ellipse cx="${n1(x + bx * w)}" cy="${n1(y - by * h)}" rx="${n1(br * w)}" ry="${n1(br * h * 0.75)}" fill="${c}"/>`).join("");
    return { svg: `<defs>${clay(id, { d: 0.7, blur: 1 })}<clipPath id="${id}c"><path d="${dome}"/></clipPath></defs><g filter="url(#${id})"><path d="${dome}" fill="#577034"/><g clip-path="url(#${id}c)">${blobs}</g></g><rect x="${n1(x - w - 1)}" y="${n1(y - 1.1)}" width="${n1(w * 2 + 2)}" height="2.1" rx="1.05" fill="#4a5f2c" filter="url(#${id})"/>`, box: [x - w - 1, y - h * 1.05, x + w + 1, y + 1] };
  },
  headband(a, ctx) {
    const c = ctx.accentOf("band", "#e11d2e");
    const y = a.ty + (a.e - a.ty) * 0.4;
    const h = Math.max(1.8, a.tw * 0.17);
    const [,, x1] = ctx.self;
    if (a.side) {
      // seen from the side: round the head only, knotted at the back
      const [p, q, z] = [a.tx - a.tw * 0.75, a.tx + a.tw * 0.62, Math.max(1.3, a.tw * 0.2)];
      const yy = a.ty + (a.e - a.ty) * 0.42;
      return { held: `<path d="M${n1(p)} ${n1(yy - z * 0.6)}Q${n1(a.tx)} ${n1(yy - z * 0.1)} ${n1(q)} ${n1(yy - z * 0.6)}V${n1(yy + z * 0.5)}Q${n1(a.tx)} ${n1(yy + z)} ${n1(p)} ${n1(yy + z * 0.5)}Z" fill="${c}"/>`, svg: `<defs>${clay(ctx.id + "hb", { d: 0.35, blur: 0.4 })}</defs><g filter="url(#${ctx.id}hb)" fill="${c}"><circle cx="${n1(q)}" cy="${n1(yy)}" r="${n1(z * 0.62)}"/><path d="M${n1(q)} ${n1(yy)}q${n1(z * 1.4)} ${n1(-z * 1.5)} ${n1(z * 2.9)} ${n1(-z * 1.1)}q${n1(-z * 0.5)} ${n1(z * 0.7)} ${n1(-z * 0.2)} ${n1(z * 1.4)}q${n1(-z * 1.6)} ${n1(-z * 0.1)} ${n1(-z * 2.7)} ${n1(z * 0.5)}Z"/><path d="M${n1(q)} ${n1(yy)}q${n1(z * 1.8)} ${n1(z * 0.5)} ${n1(z * 2.4)} ${n1(z * 2.2)}q${n1(-z * 0.9)} 0 ${n1(-z * 1.2)} ${n1(z * 0.6)}q${n1(-z * 0.5)} ${n1(-z * 1.3)} ${n1(-z * 1.4)} ${n1(-z * 1.9)}Z"/></g>`, box: [p, yy - z * 1.8, q + z * 2.9, yy + z * 2.8] };
    }
    return { held: `<path d="M-6 ${n1(y - h)}Q16 ${n1(y + h * 0.5)} 38 ${n1(y - h)}V${n1(y)}Q16 ${n1(y + h * 1.5)} -6 ${n1(y)}Z" fill="${c}"/><path d="M-6 ${n1(y - h)}Q16 ${n1(y + h * 0.5)} 38 ${n1(y - h)}" stroke="#fff" stroke-opacity=".45" stroke-width=".4" fill="none"/>`, svg: "", behind: `<defs>${clay(ctx.id + "hb", { d: 0.4, blur: 0.5 })}</defs><g filter="url(#${ctx.id}hb)" fill="${dark(c, 0.12)}"><path d="M${n1(x1 - 2)} ${n1(y - h * 0.8)}q3.4 -3.4 6.4 -2.4q-1 1.6 -.4 3q-3 .2 -5 2Z"/><path d="M${n1(x1 - 2)} ${n1(y - h * 0.2)}q3.6 .6 5.4 4.4q-1.9 .1 -2.6 1.5q-1.6 -2.6 -4 -3.4Z"/></g>`, box: [2, y - h - 2.6, x1 + 4, y + 4] };
  },
  headphones(a, ctx) {
    const c = ctx.accentOf("phones", "#22d3ee");
    const id = ctx.id + "hp";
    const [x0, , x1] = ctx.self;
    const defs = `<defs>${clay(id, { d: 0.5, blur: 0.6 })}${grad(id + "g", [[0, light(c, 0.45)], [0.5, c], [1, dark(c, 0.35)]], { x1: 0, y1: 0, x2: 1, y2: 1 })}</defs>`;
    if (a.side) {
      const r = a.tw * 0.3;
      const [x, y] = [a.tx + a.tw * 0.18, a.e + 0.4];
      return { svg: `${defs}<path d="M${n1(x)} ${n1(y)}Q${n1(x - r * 0.4)} ${n1(a.ty - 0.4)} ${n1(x - r * 0.2)} ${n1(a.ty - 1)}" fill="none" stroke="#2a2438" stroke-width="1.5" stroke-linecap="round" filter="url(#${id})"/><circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="#2a2438" filter="url(#${id})"/><circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r * 0.62)}" fill="url(#${id}g)" filter="url(#${id})"/>`, box: [x - r, a.ty - 1.8, x + r, y + r] };
    }
    const half = a.ny > 25 ? (x1 - x0) / 2 - 0.6 : a.tw * 0.62;
    const cx = a.ny > 25 ? (x0 + x1) / 2 : a.tx;
    const y = a.e + 1;
    const h = Math.max(4.4, half * 0.62);
    const top = a.ty - 1.7;
    const cup = (sg) => `<rect x="${n1(cx + sg * half - 2)}" y="${n1(y - h / 2)}" width="4" height="${n1(h)}" rx="2" fill="#2a2438" filter="url(#${id})"/><rect x="${n1(cx + sg * (half + 1.7) - 1.35)}" y="${n1(y - h * 0.42)}" width="2.7" height="${n1(h * 0.84)}" rx="1.35" fill="url(#${id}g)" filter="url(#${id})"/>`;
    return { svg: `${defs}<path d="M${n1(cx - half)} ${n1(y - h * 0.3)}C${n1(cx - half * 0.98)} ${n1(top - 1)} ${n1(cx - half * 0.6)} ${n1(top)} ${n1(cx)} ${n1(top)}S${n1(cx + half * 0.98)} ${n1(top - 1)} ${n1(cx + half)} ${n1(y - h * 0.3)}" fill="none" stroke="#2a2438" stroke-width="2" stroke-linecap="round" filter="url(#${id})"/><path d="M${n1(cx - half * 0.55)} ${n1(top + 0.25)}Q${n1(cx)} ${n1(top - 0.5)} ${n1(cx + half * 0.55)} ${n1(top + 0.25)}" fill="none" stroke="url(#${id}g)" stroke-width="1" stroke-linecap="round"/>${cup(-1)}${cup(1)}`, box: [cx - half - 3.1, top - 1.2, cx + half + 3.1, y + h / 2] };
  },
  "cowboy-hat"(a, ctx) {
    const c = ctx.accentOf("hat", "#9a5b2e");
    const id = ctx.id + "cb";
    const [w, h] = [a.tw * 0.98, a.tw * 0.66];
    const [x, y] = [a.tx, a.ty + 1.3];
    const X = (k) => n1(x + w * k);
    const Y = (k) => n1(y + h * k);
    const crown = `M${X(-0.52)} ${Y(0.02)}C${X(-0.5)} ${Y(-0.6)} ${X(-0.44)} ${Y(-1.16)} ${X(-0.24)} ${Y(-1.18)}C${X(-0.1)} ${Y(-1.2)} ${X(-0.08)} ${Y(-1.02)} ${X(0)} ${Y(-1.02)}S${X(0.1)} ${Y(-1.2)} ${X(0.24)} ${Y(-1.18)}C${X(0.44)} ${Y(-1.16)} ${X(0.5)} ${Y(-0.6)} ${X(0.52)} ${Y(0.02)}Q${X(0)} ${Y(0.24)} ${X(-0.52)} ${Y(0.02)}Z`;
    const brim = `M${X(-1.02)} ${Y(-0.36)}C${X(-0.92)} ${Y(0.2)} ${X(-0.5)} ${Y(0.38)} ${X(0)} ${Y(0.38)}S${X(0.92)} ${Y(0.2)} ${X(1.02)} ${Y(-0.36)}C${X(1.04)} ${Y(-0.52)} ${X(0.92)} ${Y(-0.5)} ${X(0.86)} ${Y(-0.36)}C${X(0.72)} ${Y(-0.08)} ${X(0.4)} ${Y(0.04)} ${X(0)} ${Y(0.04)}S${X(-0.72)} ${Y(-0.08)} ${X(-0.86)} ${Y(-0.36)}C${X(-0.92)} ${Y(-0.5)} ${X(-1.04)} ${Y(-0.52)} ${X(-1.02)} ${Y(-0.36)}Z`;
    return { svg: `<defs>${clay(id, { d: 0.6, blur: 0.8, tone: "#3a1400" })}<clipPath id="${id}c"><path d="${crown}"/></clipPath></defs><path d="${crown}" fill="${c}" filter="url(#${id})"/><path d="M${X(0)} ${Y(-1.02)}Q${X(0.03)} ${Y(-0.8)} ${X(0)} ${Y(-0.58)}" fill="none" stroke="${dark(c, 0.45)}" stroke-opacity=".5" stroke-width=".5" stroke-linecap="round"/><g clip-path="url(#${id}c)"><path d="M${X(-0.6)} ${Y(-0.3)}Q${X(0)} ${Y(-0.08)} ${X(0.6)} ${Y(-0.3)}V${Y(0.2)}H${X(-0.6)}Z" fill="${dark(c, 0.62)}"/></g><path d="${brim}" fill="${light(c, 0.08)}" filter="url(#${id})"/><path d="${starPath(x, y - h * 0.1, w * 0.13, w * 0.06)}" fill="#ffd23f" stroke="${dark(c, 0.6)}" stroke-width=".25"/>`, box: [x - w * 1.02, y - h * 1.18, x + w * 1.02, y + h * 0.38] };
  },
  "straw-hat"(a, ctx) {
    const c = ctx.accentOf("hat", "#f2c65a");
    const id = ctx.id + "st";
    const [w, h] = [a.tw * 0.92, a.tw * 0.52];
    const [x, y] = [a.tx, a.ty + 1.2];
    const dome = `M${n1(x - w * 0.55)} ${n1(y)}C${n1(x - w * 0.55)} ${n1(y - h * 1.45)} ${n1(x + w * 0.55)} ${n1(y - h * 1.45)} ${n1(x + w * 0.55)} ${n1(y)}Z`;
    let weave = "";
    for (let i = 1; i < 7; i++) weave += `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(w * (0.55 + i * 0.075))}" ry="${n1(w * 0.2 * (0.55 + i * 0.075))}"/>`;
    return { svg: `<defs>${clay(id, { d: 0.6, blur: 0.8, tone: "#7a3f00" })}<clipPath id="${id}c"><path d="${dome}"/></clipPath></defs><ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(w)}" ry="${n1(w * 0.21)}" fill="${c}" filter="url(#${id})"/><g fill="none" stroke="${dark(c, 0.35)}" stroke-opacity=".4" stroke-width=".22">${weave}</g><path d="${dome}" fill="${light(c, 0.1)}" filter="url(#${id})"/><g clip-path="url(#${id}c)"><path d="M${n1(x - w)} ${n1(y - h * 0.36)}Q${n1(x)} ${n1(y - h * 0.14)} ${n1(x + w)} ${n1(y - h * 0.36)}V${n1(y - h * 0.04)}Q${n1(x)} ${n1(y + h * 0.18)} ${n1(x - w)} ${n1(y - h * 0.04)}Z" fill="#e11d2e"/></g>`, box: [x - w, y - h * 1.1, x + w, y + w * 0.21] };
  },
  "wizard-hat"(a, ctx) {
    const c = ctx.accentOf("hat", "#6d3df0");
    const id = ctx.id + "wz";
    const [w, h] = [a.tw * 0.86, a.tw * 1.12];
    const [x, y] = [a.tx, a.ty + 1.3];
    const cone = `M${n1(x - w * 0.56)} ${n1(y)}C${n1(x - w * 0.34)} ${n1(y - h * 0.45)} ${n1(x - w * 0.2)} ${n1(y - h * 0.8)} ${n1(x + w * 0.02)} ${n1(y - h)}C${n1(x + w * 0.16)} ${n1(y - h * 1.12)} ${n1(x + w * 0.5)} ${n1(y - h * 1.02)} ${n1(x + w * 0.62)} ${n1(y - h * 0.78)}C${n1(x + w * 0.44)} ${n1(y - h * 0.88)} ${n1(x + w * 0.3)} ${n1(y - h * 0.8)} ${n1(x + w * 0.3)} ${n1(y - h * 0.62)}C${n1(x + w * 0.36)} ${n1(y - h * 0.36)} ${n1(x + w * 0.46)} ${n1(y - h * 0.16)} ${n1(x + w * 0.56)} ${n1(y)}Z`;
    const st = [[-0.12, 0.3, 0.12], [0.16, 0.5, 0.085], [-0.02, 0.72, 0.07], [0.3, 0.2, 0.07]].map(([sx, sy, sr]) => `<path d="${starPath(x + sx * w, y - sy * h, sr * w, sr * w * 0.45)}" fill="#ffd84a"/>`).join("");
    return { svg: `<defs>${clay(id, { d: 0.7, blur: 0.9 })}</defs><ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(w)}" ry="${n1(w * 0.2)}" fill="${dark(c, 0.12)}" filter="url(#${id})"/><path d="${cone}" fill="${c}" filter="url(#${id})"/><path d="M${n1(x - w * 0.55)} ${n1(y - 0.3)}Q${n1(x)} ${n1(y + w * 0.17)} ${n1(x + w * 0.55)} ${n1(y - 0.3)}L${n1(x + w * 0.49)} ${n1(y - h * 0.13)}Q${n1(x)} ${n1(y + w * 0.02)} ${n1(x - w * 0.49)} ${n1(y - h * 0.13)}Z" fill="#ffc42e"/>${st}`, box: [x - w, y - h * 1.08, x + w, y + w * 0.2] };
  },
  "space-helmet"(a, ctx) {
    const [x0, y0, x1, y1] = ctx.self;
    const low = a.ny > 25 ? y1 : a.ny;
    const cx = a.side ? a.tx : (x0 + x1) / 2;
    const top = Math.min(y0, a.ty);
    const R = Math.max((low - top) * 0.56, a.side ? a.tw * 0.9 : a.ny > 25 ? (x1 - x0) * 0.56 : a.nw * 0.8) + 0.8;
    const cy = (low + top) / 2 - 0.4;
    const id = ctx.id + "sp";
    return { svg: `<defs>${grad(id, [[0, "#dff4ff", 0.02], [0.7, "#a8dcff", 0.12], [0.93, "#8bc8ff", 0.45], [1, "#e8f6ff", 0.8]], { box: [0.5, 0.5, 0.5] })}${clay(id + "f", { d: 0.5, blur: 0.6 })}</defs><circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(R)}" fill="url(#${id})" stroke="#eef6fb" stroke-width="1.1"/><path d="M${n1(cx - R * 0.72)} ${n1(cy + R * 0.02)}A${n1(R * 0.74)} ${n1(R * 0.74)} 0 0 1 ${n1(cx - R * 0.2)} ${n1(cy - R * 0.7)}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="${n1(R * 0.1)}" stroke-linecap="round"/><circle cx="${n1(cx + R * 0.02)}" cy="${n1(cy - R * 0.76)}" r="${n1(R * 0.055)}" fill="#fff" fill-opacity=".85"/><path d="M${n1(cx - R * 0.74)} ${n1(cy + R * 0.7)}Q${n1(cx)} ${n1(cy + R * 1.2)} ${n1(cx + R * 0.74)} ${n1(cy + R * 0.7)}L${n1(cx + R * 0.86)} ${n1(cy + R * 0.98)}Q${n1(cx)} ${n1(cy + R * 1.5)} ${n1(cx - R * 0.86)} ${n1(cy + R * 0.98)}Z" fill="#e4e9f1" filter="url(#${id}f)"/>`, box: [cx - R - 0.6, cy - R - 0.6, cx + R + 0.6, cy + R * 1.25] };
  },
  mustache(a, ctx) {
    const g = gapOf(a);
    const x = a.side ? a.l - 1 : (a.l + a.r) / 2;
    const y = a.e + g * 0.3 + (a.side ? 2.6 : 3.7);
    const w = Math.max(4.4, g * 0.66);
    const half = (s) => `M${n1(x)} ${n1(y - 0.5)}C${n1(x + s * w * 0.3)} ${n1(y - 1.7)} ${n1(x + s * w * 0.72)} ${n1(y - 0.8)} ${n1(x + s * w * 0.92)} ${n1(y + 0.3)}C${n1(x + s * w * 1.12)} ${n1(y + 0.9)} ${n1(x + s * w * 1.3)} ${n1(y - 0.2)} ${n1(x + s * w * 1.22)} ${n1(y - 1.2)}C${n1(x + s * w * 1.5)} ${n1(y + 0.7)} ${n1(x + s * w * 1.05)} ${n1(y + 2.4)} ${n1(x + s * w * 0.55)} ${n1(y + 1.9)}C${n1(x + s * w * 0.3)} ${n1(y + 1.7)} ${n1(x + s * w * 0.1)} ${n1(y + 1.2)} ${n1(x)} ${n1(y + 0.7)}Z`;
    return { svg: `<defs>${clay(ctx.id + "mu", { d: 0.3, blur: 0.35, hi: 0.35 })}</defs><path d="${half(-1)}${half(1)}" fill="${ctx.accentOf("mustache", "#2b1a16")}" filter="url(#${ctx.id}mu)"/>`, box: [x - w * 1.35, y - 1.7, x + w * 1.35, y + 2.4] };
  },
  "gold-chain"(a, ctx) {
    const head = a.ny > 25; // only a head: the chain hangs from behind the chin
    const w = a.nw * (head ? 0.5 : 0.56);
    const [y0, dip] = head ? [a.ny - 3, a.nw * 0.42 + 2.2] : [a.ny - 0.8, a.nw * 0.34 + 1.6];
    const id = ctx.id + "gc";
    const P = (t) => [a.nx + w * Math.cos(Math.PI * (1 - t)), y0 + dip * Math.sin(Math.PI * t)];
    const n = Math.max(9, Math.round((w * 2 + dip * 1.5) / 1.5));
    let s = `<defs>${grad(id, [[0, GOLD[0]], [0.35, GOLD[1]], [0.7, GOLD[2]], [1, GOLD[3]]], { x1: 0, y1: 0, x2: 0.7, y2: 1 })}</defs>`;
    for (let i = 0; i <= n; i++) {
      const [x, y] = P(i / n);
      const [x2, y2] = P(Math.min(1, i / n + 0.01));
      const ang = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
      s += `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="1.25" ry=".82" transform="rotate(${n1(ang + 32)} ${n1(x)} ${n1(y)})" fill="url(#${id})" stroke="#7a4504" stroke-width=".22"/><ellipse cx="${n1(x)}" cy="${n1(y)}" rx=".42" ry=".16" transform="rotate(${n1(ang + 32)} ${n1(x)} ${n1(y)})" fill="#7a4504"/>`;
    }
    const r = Math.max(2.3, a.nw * 0.19);
    const py = y0 + dip + r * 0.75;
    const coin = coinDisc(ctx, id + "p", a.nx, py, r, ctx.letter);
    const box = [a.nx - w - 1, y0 - 0.5, a.nx + w + 1, py + r];
    return head ? { svg: coin, behind: s, box } : { svg: s + coin, box };
  },
  "bow-tie": (a, ctx) => put(ctx, "ribbon", { ax: 16, ay: 14.5, x: a.nx, y: a.ny + (a.ny > 25 ? 0.6 : 0.2), k: Math.max(0.24, (a.nw * 0.62) / 28), paint: ctx.accentOf("bow", "") || undefined }),
  scarf(a, ctx) {
    const c = ctx.accentOf("scarf", "#ef4444");
    const id = ctx.id + "sc";
    const w = a.nw * 0.56;
    const y = a.ny - (a.ny > 25 ? 1.2 : 0.4);
    const h = Math.max(2.4, a.nw * 0.22);
    const band = `M${n1(a.nx - w)} ${n1(y - h * 0.6)}Q${n1(a.nx)} ${n1(y + h * 1)} ${n1(a.nx + w)} ${n1(y - h * 0.6)}Q${n1(a.nx + w + 1)} ${n1(y + h * 0.2)} ${n1(a.nx + w * 0.92)} ${n1(y + h * 0.55)}Q${n1(a.nx)} ${n1(y + h * 2.1)} ${n1(a.nx - w * 0.92)} ${n1(y + h * 0.55)}Q${n1(a.nx - w - 1)} ${n1(y + h * 0.2)} ${n1(a.nx - w)} ${n1(y - h * 0.6)}Z`;
    const tail = `M${n1(a.nx + w * 0.34)} ${n1(y + h * 0.4)}L${n1(a.nx + w * 0.8)} ${n1(y + h * 0.2)}L${n1(a.nx + w * 0.94)} ${n1(y + h * 2.7)}L${n1(a.nx + w * 0.42)} ${n1(y + h * 2.9)}Z`;
    return { svg: `<defs>${clay(id, { d: 0.5, blur: 0.6 })}<clipPath id="${id}c"><path d="${tail}"/></clipPath></defs><g filter="url(#${id})"><path d="${tail}" fill="${dark(c, 0.14)}"/><g clip-path="url(#${id}c)"><path d="M0 ${n1(y + h * 2)}H40M0 ${n1(y + h * 2.45)}H40" stroke="${light(c, 0.75)}" stroke-width=".55"/></g></g><path d="${band}" fill="${c}" filter="url(#${id})"/>`, box: [a.nx - w - 0.8, y - h * 0.7, a.nx + w + 0.8, y + h * 2.9] };
  },
  cape(a, ctx) {
    const c = ctx.accentOf("cape", "#e11d2e");
    const id = ctx.id + "cp";
    const [x, y] = [a.nx, a.ny - (a.ny > 25 ? 9 : 1)];
    const [w, h] = [a.nw * 0.95 + 4, a.ny > 25 ? 17 : 34 - y - 1];
    return { svg: "", behind: `<defs>${clay(id, { d: 1, blur: 1.4 })}${grad(id + "g", [[0, light(c, 0.12)], [0.22, dark(c, 0.3)], [0.45, light(c, 0.1)], [0.7, dark(c, 0.36)], [1, c]], { x1: 0, x2: 1, y2: 0 })}</defs><path d="M${n1(x - a.nw * 0.34)} ${n1(y)}Q${n1(x)} ${n1(y + 2)} ${n1(x + a.nw * 0.34)} ${n1(y)}Q${n1(x + w * 0.9)} ${n1(y + h * 0.4)} ${n1(x + w)} ${n1(y + h)}Q${n1(x + w * 0.6)} ${n1(y + h * 0.84)} ${n1(x + w * 0.3)} ${n1(y + h * 1)}Q${n1(x)} ${n1(y + h * 0.86)} ${n1(x - w * 0.3)} ${n1(y + h * 1)}Q${n1(x - w * 0.6)} ${n1(y + h * 0.84)} ${n1(x - w)} ${n1(y + h)}Q${n1(x - w * 0.9)} ${n1(y + h * 0.4)} ${n1(x - a.nw * 0.34)} ${n1(y)}Z" fill="url(#${id}g)" filter="url(#${id})"/>`, box: [x - w * 0.9, y, x + w * 0.9, y + h * 0.9] };
  },
  blush(a, ctx) {
    const g = gapOf(a);
    const xs = a.side ? [a.l + 2.2] : [a.l - g * 0.34, a.r + g * 0.34];
    return { svg: `<defs>${grad(ctx.id + "bl", [[0, "#ff4f86", 0.85], [0.6, "#ff5c8f", 0.5], [1, "#ff6f9c", 0]], { box: [0.5, 0.5, 0.5] })}</defs>` + xs.map((x) => `<ellipse cx="${n1(x)}" cy="${n1(a.e + g * 0.36 + 0.8)}" rx="${n1(g * 0.24 + 0.9)}" ry="${n1(g * 0.15 + 0.6)}" fill="url(#${ctx.id}bl)"/>`).join(""), box: [a.l, a.e, a.r, a.e + 3] };
  },
  wings(a, ctx) {
    const [x0, , x1] = ctx.self;
    const k = 0.62;
    const y = a.ny > 25 ? 19 : a.ny + 4;
    const paint = ctx.accentOf("wings", "") || undefined;
    const R = put(ctx, "wing", { ax: 5, ay: 22, x: x1 - 5, y, k, rot: -6, paint });
    const L = put(ctx, "wing", { ax: 5, ay: 22, x: x0 + 5, y, k, rot: 6, flip: true, paint });
    return { svg: "", behind: R.svg + L.svg, box: [L.box[0], R.box[1], R.box[2], R.box[3]] };
  },
  muscles(a, ctx) {
    const [x0, , x1] = ctx.self;
    const k = 0.5;
    const y = a.ny > 25 ? 28.6 : a.ny + 9;
    const L = put(ctx, "flexed-biceps", { ax: 27, ay: 28, x: x0 + 5.4, y, k, rot: 10, paint: ctx.main });
    const R = put(ctx, "flexed-biceps", { ax: 27, ay: 28, x: x1 - 5.4, y, k, rot: -10, flip: true, paint: ctx.main });
    return { svg: "", behind: L.svg + R.svg, box: [L.box[0], L.box[1], R.box[2], Math.max(L.box[3], R.box[3])] };
  },
  aura(a, ctx) {
    const c = ctx.accentOf("aura", "#ffb800");
    const id = ctx.id + "au";
    const [x0, y0, x1, y1] = ctx.self;
    const [cx, cy, R] = [(x0 + x1) / 2, (y0 + y1) / 2 + 1, Math.max(x1 - x0, y1 - y0) * 0.62];
    const flame = (k, n, seed) => {
      const r = ctx.rnd(seed);
      let d = "";
      for (let i = 0; i <= n; i++) {
        const t = -200 + (220 / n) * i;
        const A = (t * Math.PI) / 180;
        const up = 0.6 + 0.4 * Math.max(0, -Math.sin(A));
        const q = R * k * (0.94 + up * (0.2 + r() * 0.28));
        const B = ((t - 110 / n) * Math.PI) / 180;
        const [vx, vy] = [cx + R * k * 0.9 * Math.cos(B), cy + R * k * 0.9 * Math.sin(B)];
        const [px, py] = [cx + q * Math.cos(A) * 0.97, cy + q * Math.sin(A) - R * 0.1 * up];
        d += i ? `Q${n1(vx)} ${n1(vy)} ${n1(px)} ${n1(py)}` : `M${n1(cx - R * k * 0.8)} ${n1(cy + R * k * 0.85)}L${n1(px)} ${n1(py)}`;
      }
      return d + `Q${n1(cx + R * k)} ${n1(cy + R * k * 0.4)} ${n1(cx + R * k * 0.8)} ${n1(cy + R * k * 0.85)}Q${n1(cx)} ${n1(cy + R * k * 1.25)} ${n1(cx - R * k * 0.8)} ${n1(cy + R * k * 0.85)}Z`;
    };
    return { svg: "", back: `<defs>${blurOf(id, 1.6)}${blurOf(id + "s", 0.35)}${grad(id + "g", [[0, light(c, 0.75)], [0.5, c], [1, dark(c, 0.2)]], { y1: 1, y2: 0 })}</defs><path d="${flame(1.16, 11, 3)}" fill="${c}" fill-opacity=".75" filter="url(#${id})"/><path d="${flame(1.05, 13, 5)}" fill="url(#${id}g)" filter="url(#${id}s)"/><path d="${flame(0.9, 9, 9)}" fill="${light(c, 0.75)}" fill-opacity=".5" filter="url(#${id})"/>`, box: [cx - R * 1.15, cy - R * 1.4, cx + R * 1.15, cy + R * 0.9] };
  },
};

/** Draws one thing on a character with these anchors; null when it isn't known. */
export function drawWear(name, a, ctx) {
  const h = HATS[name];
  if (h) {
    const [art, ax, ay, span, size, down] = h;
    const k = (a.tw * size) / span;
    const colour = ctx.accentOf("hat", "");
    return put(ctx, art, { ax, ay, x: a.tx, y: a.ty + down, k, ky: name === "chef-hat" ? k * 1.5 : k, rot: { crown: -5, cap: -4, "santa-hat": -4, "top-hat": 6, "cowboy-hat": -3 }[name] || 0, paint: colour || HAT_PAINT[name] });
  }
  return W[name] ? W[name](a, ctx) : null;
}
export const sparkle = glint;
