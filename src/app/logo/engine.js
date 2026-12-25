// Turns a logo recipe (vocab.js) into one SVG drawing: background, effects, the characters with what they wear, a
// frame and lettering. Pure text in, text out: no browser needed. Pictures come from public/logo-art (Microsoft's
// Fluent Emoji, MIT licence), own.js, letters, the visitor's photo or shapes the AI drew.
import { anchorOf } from "./anchors";
import { backArts, drawBack, isDark, palette } from "./backs";
import { OWN, ownArt } from "./own";
import { blurOf, clay, dark, glint, grad, hsl, hueGap, insideOf, light, lum, mix, n1, repaint, rgbOf, rnd, starPath } from "./paint";
import { arc, dress, glyph, line, monogram } from "./text";
import { boundsOf } from "./vocab";
import { coinDisc, drawWear, wearArts } from "./wear";

const FX_ART = { stars: "star", hearts: "red-heart", bolts: "high-voltage", notes: "musical-note", petals: "cherry-blossom", snowflakes: "snowflake", cash: "dollar-banknote", gems: "gem-stone" };
const METALS = {
  gold: ["#3a1a04", "#a25a0a", "#eda71f", "#ffdc6e", "#fff8d8"], silver: ["#141a26", "#4c5a70", "#9fb0c6", "#dbe5f0", "#ffffff"], emerald: ["#01190f", "#046b44", "#18c985", "#8bf3c6", "#f0fff9"], ruby: ["#2a0209", "#8f0a2a", "#ee2450", "#ff8fa3", "#fff0f3"], ice: ["#0a2c52", "#2f86c8", "#7ed3f7", "#d3f4ff", "#ffffff"],
};

/** The library pictures a recipe needs before it can be drawn. */
export function needs(r) {
  const list = [...r.items.map((i) => i.art).filter((a) => a && !OWN[a]), ...wearArts((r.wear || []).map((w) => w.split("#")[0])), ...backArts(r.back), ...(r.fx || []).map((f) => FX_ART[f]).filter(Boolean)];
  return [...new Set(list)];
}

const REGION = 'filterUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140" color-interpolation-filters="sRGB"';
const table = (stops) => ["R", "G", "B"].map((ch, i) => `<feFunc${ch} type="table" tableValues="${stops.map((h) => n1(rgbOf(h)[i] / 255)).join(" ")}"/>`).join("");
// flat areas with a thin soft step between them (a hard step leaves jagged edges)
const soft = (list, k = 5) => list.flatMap((v) => Array(k).fill(v)).join(" ");
const steps = (stops) => ["R", "G", "B"].map((ch, i) => `<feFunc${ch} type="table" tableValues="${soft(stops.map((h) => n1(rgbOf(h)[i] / 255)))}"/>`).join("");
const toGrey = (lo, hi, mid) => {
  const k = 1 / Math.max(0.25, hi - lo);
  const row = `${n1(0.3 * k)} ${n1(0.59 * k)} ${n1(0.11 * k)} 0 ${n1(-lo * k)}`;
  return `<feColorMatrix in="SourceGraphic" type="matrix" values="${row} ${row} ${row} 0 0 0 1 0" result="grey${mid ? "0" : ""}"/>${mid ? lift((mid - lo) / Math.max(0.25, hi - lo)) : ""}`;
};
// a dark picture is brightened (a bright one toned down) until its middle tone sits in the middle of the metal
const lift = (m) => {
  const e = n1(Math.max(0.42, Math.min(1.5, Math.log(0.56) / Math.log(Math.max(0.06, Math.min(0.94, m))))));
  return `<feComponentTransfer in="grey0" result="grey">${["R", "G", "B"].map((ch) => `<feFunc${ch} type="gamma" exponent="${e}"/>`).join("")}</feComponentTransfer>`;
};
const edge = (sigma, res, src = "SourceAlpha") => `<feGaussianBlur in="${src}" stdDeviation="${sigma}" result="${res}0"/><feComponentTransfer in="${res}0" result="${res}"><feFuncA type="linear" slope="16" intercept="-0.9"/></feComponentTransfer>`;
const flood = (c, a, shape, res) => `<feFlood flood-color="${c}" flood-opacity="${a}"/><feComposite in2="${shape}" operator="in" result="${res}"/>`;
const merge = (...l) => `<feMerge>${l.map((x) => `<feMergeNode in="${x}"/>`).join("")}</feMerge>`;
const RIM = `<feOffset in="SourceAlpha" dx=".5" dy=".7" result="r0"/><feComposite in="SourceAlpha" in2="r0" operator="out" result="r1"/><feGaussianBlur in="r1" stdDeviation=".22" result="r2"/>${flood("#fff", 0.6, "r2", "r3")}<feComposite in="r3" in2="SourceAlpha" operator="in" result="rim"/>`;

/** How a style treats a picture, as an SVG filter. */
function styleFilter(id, style, { c, lo, hi, mid, night, main }) {
  if (style === "mono" && hi - lo < 0.24) style = "sticker"; // one even tone (a plain coin, a cloud) would come out as a blank shape
  const shade = night ? "#000000" : dark(c[1], 0.45);
  const drop = (src, dy, blur, a) => `<feGaussianBlur in="${src}" stdDeviation="${blur}" result="d0"/><feOffset in="d0" dy="${dy}" result="d1"/>${flood(shade, a, "d1", "drop")}`;
  let f;
  if (METALS[style]) {
    f = `${toGrey(lo, hi, mid)}<feComponentTransfer in="grey" result="metal">${table(METALS[style])}</feComponentTransfer><feColorMatrix in="grey" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0 0 .45 0" result="h0"/><feComposite in="h0" in2="SourceAlpha" operator="in" result="h1"/><feGaussianBlur in="h1" stdDeviation=".55" result="h2"/><feSpecularLighting in="h2" surfaceScale="3.2" specularConstant=".85" specularExponent="20" lighting-color="#fff" result="sp"><fePointLight x="22" y="-24" z="70"/></feSpecularLighting><feComposite in="sp" in2="SourceAlpha" operator="in" result="shine"/>${edge(0.42, "ln")}${flood(METALS[style][0], 1, "ln", "line")}${drop("SourceAlpha", 2, 1.8, 0.6)}${merge("drop", "line", "metal", "shine")}`;
  } else if (style === "sticker") {
    f = `${edge(1.6, "e")}${flood("#ffffff", 1, "e", "white")}${drop("e", 1.7, 1.5, 0.5)}${merge("drop", "white", "SourceGraphic")}`;
  } else if (style === "comic") {
    f = `${edge(0.85, "e")}${flood("#14101f", 1, "e", "ink")}<feOffset in="e" dx="1.7" dy="1.9" result="e2"/>${flood("#14101f", 0.92, "e2", "hard")}<feComponentTransfer in="SourceGraphic" result="flat">${["R", "G", "B"].map((ch) => `<feFunc${ch} type="table" tableValues="${soft([0, 0.16, 0.34, 0.52, 0.7, 0.86, 1], 4)}"/>`).join("")}</feComponentTransfer>${merge("hard", "ink", "flat")}`;
  } else if (style === "neon") {
    const g = lum(c[0]) < 0.25 ? light(c[0], 0.4) : c[0];
    f = `${toGrey(lo, hi, mid)}<feComponentTransfer in="grey" result="duo">${table([dark(g, 0.9), dark(g, 0.62), g, light(c[2], 0.25), "#ffffff"])}</feComponentTransfer>${edge(0.5, "e")}${flood(light(c[2], 0.55), 1, "e", "line")}${flood(c[2], 1, "e", "col")}<feGaussianBlur in="col" stdDeviation="2.6" result="g1"/><feGaussianBlur in="col" stdDeviation=".9" result="g2"/>${merge("g1", "g1", "g2", "line", "duo")}`;
  } else if (style === "mono") {
    const inks = night ? [dark(c[0], 0.82), dark(c[0], 0.25), c[2], "#ffffff"] : [dark(c[1], 0.7), c[1], light(c[0], 0.55), "#ffffff"];
    f = `<feGaussianBlur in="SourceGraphic" stdDeviation=".45" result="soft"/>${toGrey(lo, hi, mid).replace('in="SourceGraphic"', 'in="soft"')}<feComponentTransfer in="grey" result="duo">${steps(inks)}</feComponentTransfer>${edge(0.9, "e")}${flood(night ? "#ffffff" : inks[0], 1, "e", "line")}${merge("line", "duo")}`;
  } else {
    // a character close to its background in tone gets a thin light outline, so it stays readable at 24 px
    const bg = mix(c[0], c[1], 0.45);
    const lost = main && Math.abs(lum(main) - lum(bg)) < 0.16 && (hueGap(hsl(main)[0], hsl(bg)[0]) < 60 || Math.min(hsl(main)[1], hsl(bg)[1]) < 0.22);
    f = lost ? `${edge(0.62, "e")}${flood(mix(c[2], "#ffffff", 0.45), 0.95, "e", "line")}${drop("e", 2, 1.7, 0.5)}${RIM}${merge("drop", "line", "SourceGraphic", "rim")}` : `${drop("SourceAlpha", 2, 1.7, 0.55)}${RIM}${merge("drop", "SourceGraphic", "rim")}`;
  }
  return `<filter id="${id}" ${REGION}>${f}</filter>`;
}

const shapeOf = (s) => {
  const paint = `fill="${s.fill}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"` : ""}${s.o != null ? ` opacity="${s.o}"` : ""}`;
  if (s.d) return `<path d="${s.d}" ${paint}/>`;
  if (s.points) return `<polygon points="${s.points}" ${paint}/>`;
  if (s.rx != null) return `<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" ${paint}/>`;
  return `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="${s.round}" ${paint}/>`;
};

const EYES = ["shades", "pixel-shades", "laser-eyes", "heart-eyes", "diamond-eyes", "money-eyes", "star-eyes", "monocle", "nerd-glasses", "disguise", "hero-mask", "eye-patch"];
const ORDER = ["blush", "headband", ...EYES, "mustache", "scarf", "bow-tie", "gold-chain", "headphones", "space-helmet"];
const LOOSE = ["wings", "cape", "muscles", "aura"]; // things that may stick out of the picture's own space

/** One picture with everything it wears, at its place. */
function drawItem(it, i, first, R) {
  const id = `${R.id}i${i}`;
  const { lib, c, recipe } = R;
  const metal = METALS[recipe.style] ? recipe.style : null;
  let inner = "";
  let box = [2, 2, 30, 30];
  let main = c[0];
  let [lo, hi, mid] = [0.08, 0.96, 0];
  let plain = false;
  if (it.draw) {
    inner = `<defs>${clay(id + "k", { d: 2.2, blur: 2.6, lo: 0.34, hi: 0.4 })}</defs><g transform="scale(.32)" filter="url(#${id}k)">${it.draw.map(shapeOf).join("")}</g>`;
    const b = boundsOf(it.draw).map((v, k) => Math.max(-8, Math.min(108, v)) * 0.32 + (k < 2 ? -0.2 : 0.2));
    box = b;
    main = it.draw.reduce((m, s) => (s.fill === "none" || lum(s.fill) > 0.93 || lum(s.fill) < 0.04 ? m : m || s.fill), "") || main;
  } else if (it.photo) {
    if (!R.photo) return "";
    if (it.full) return `<image href="${R.photo}" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice"/>`;
    inner = `<defs><clipPath id="${id}p"><circle cx="16" cy="16" r="14"/></clipPath></defs><circle cx="16" cy="16" r="14.9" fill="#fff"/><image href="${R.photo}" x="2" y="2" width="28" height="28" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id}p)"/>`;
    box = [1, 1, 31, 31];
  } else if (it.letters) {
    const tone = it.paint || (lum(c[2]) > 0.55 ? c[2] : "#ffd23f");
    const m = monogram(id + "m", it.letters, metal, { main: tone, deep: dark(tone, 0.72) });
    [inner, box, main] = [m.svg, m.box, tone];
    plain = Boolean(metal) || recipe.style === "3d";
  } else {
    const info = OWN[it.art] ? { b: OWN[it.art].box, c: OWN[it.art].c, r: [0.15, 0.95, 0.6] } : lib.info[it.art];
    if (recipe.style === "mono") it = { ...it, paint: "" }; // two-tone has its own two colours; a white-painted picture would be a blank
    let raw = OWN[it.art] ? ownArt(it.art, id + "o", R.wearCtx(id + "o", {})) : lib.art[it.art];
    if (!info || !raw) return "";
    if (it.paint) raw = repaint(raw, info.c, it.paint);
    inner = OWN[it.art] ? raw : insideOf(raw, id + "a");
    box = info.b;
    main = it.paint || info.c;
    if (info.r && !it.paint) [lo, hi, mid] = info.r;
  }
  const a = anchorOf(it.art || "", box);
  if (it.eyes) Object.assign(a, { l: it.eyes[0] * 0.32, r: it.eyes[1] * 0.32, e: it.eyes[2] * 0.32, side: it.eyes[1] - it.eyes[0] < 4, face: true });
  if (it.top) Object.assign(a, { tx: it.top[0] * 0.32, ty: it.top[1] * 0.32, tw: Math.min(18, Math.max(5, it.top[2] * 0.32)) });
  const all = [...box];
  const grow = (b, k = 1) => {
    all[0] = Math.min(all[0], box[0] + (Math.min(b[0], box[0]) - box[0]) * k);
    all[1] = Math.min(all[1], box[1] + (Math.min(b[1], box[1]) - box[1]) * k);
    all[2] = Math.max(all[2], box[2] + (Math.max(b[2], box[2]) - box[2]) * k);
    all[3] = Math.max(all[3], box[3] + (Math.max(b[3], box[3]) - box[3]) * k);
  };
  let [back, behind, held, front, over] = ["", "", "", "", ""];
  if (first && !it.letters) {
    const wear = [...recipe.wear].sort((p, q) => {
      const at = (w) => (ORDER.indexOf(w.split("#")[0]) + 1 || 99);
      return at(p) - at(q);
    });
    wear.forEach((w, j) => {
      const [name, hex] = w.split("#");
      const wid = `${id}w${j}`;
      const g = drawWear(name, a, R.wearCtx(wid, { self: box, main, tint: hex ? "#" + hex : "" }));
      if (!g) return;
      grow(g.box, name === "aura" ? 0.6 : LOOSE.includes(name) ? 0.7 : 0.78);
      if (g.back) back += g.back;
      if (g.behind) behind += g.behind;
      if (g.held) held += g.held;
      if (g.svg) front += g.svg;
      if (g.over) over += g.over;
    });
  }
  const [w, h] = [all[2] - all[0], all[3] - all[1]];
  const k = it.s / Math.max(w, h);
  const tf = `translate(${n1(it.x)} ${n1(it.y)})${it.rot ? ` rotate(${it.rot})` : ""} scale(${it.flip ? -n1(k * 100) / 100 : n1(k * 100) / 100} ${n1(k * 100) / 100}) translate(${n1(-(all[0] + all[2]) / 2)} ${n1(-(all[1] + all[3]) / 2)})`;
  if (first) {
    // where the face is on the logo: the small things in front keep away from it
    const [ex, ey] = [((a.l + a.r) / 2 - (all[0] + all[2]) / 2) * k * (it.flip ? -1 : 1), (a.e - (all[1] + all[3]) / 2) * k];
    const q = (it.rot * Math.PI) / 180;
    R.face = [it.x + ex * Math.cos(q) - ey * Math.sin(q), it.y + ex * Math.sin(q) + ey * Math.cos(q), it.s * 0.3];
  }
  const mask = held ? `<mask id="${id}q" mask-type="alpha" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="-10" y="-10" width="52" height="52"><use href="#${id}"/></mask>` : "";
  if (front) R.defs += `<filter id="${id}s" filterUnits="userSpaceOnUse" x="-14" y="-20" width="60" height="64" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation=".45" result="b"/><feOffset in="b" dx=".12" dy=".42" result="o"/><feFlood flood-color="#1a0a24" flood-opacity=".5"/><feComposite in2="o" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  R.defs += styleFilter(id + "f", plain ? "3d" : recipe.style, { c, lo, hi, mid, night: R.night, main: it.letters ? "" : main });
  return (
    (back ? `<g transform="${tf}">${back}</g>` : "") +
    `<g filter="url(#${id}f)"><g transform="${tf}">${mask}${behind}<g id="${id}">${inner}</g>${held ? `<g mask="url(#${id}q)">${held}</g>` : ""}${front ? `<g filter="url(#${id}s)">${front}</g>` : ""}</g></g>` +
    (over ? `<g transform="${tf}">${over}</g>` : "")
  );
}

const FX_N = { sparkles: [13, 3], coins: [8, 3], stars: [9, 2], hearts: [9, 3], confetti: [34, 0], bolts: [7, 2], bubbles: [14, 3], snowflakes: [11, 2], notes: [8, 2], petals: [10, 3], embers: [40, 4], cash: [7, 2], gems: [8, 2] };
/** Small things in the air: many small sharp ones behind the character, a few big blurred ones in front (like a lens). */
function drawFx(kind, front, R) {
  const [nBack, nFront] = FX_N[kind];
  const n = front ? nFront : nBack;
  if (!n) return "";
  const { c } = R;
  const r = rnd(R.seed * 7 + kind.length * 131 + kind.charCodeAt(1) * 17 + (front ? 5 : 0));
  const id = `${R.id}x${kind}${front ? "f" : "b"}`;
  const low = R.textLow; // letters at the bottom: keep the air there free
  const art = FX_ART[kind];
  let unit = "";
  if (art) unit = `<g transform="translate(-16 -16)">${insideOf(kind === "gems" || (kind === "stars" && lum(c[0]) > 0.6 && !R.night) ? repaint(R.lib.art[art] || "", R.lib.info[art]?.c || "#28b9f5", kind === "gems" ? c[2] : "#ffffff") : R.lib.art[art] || "", id + "u")}</g>`;
  if (kind === "coins") unit = coinDisc(R.wearCtx(id, {}), id + "c", 0, 0, 13, R.letter);
  const scale = { cash: 0.36, coins: 0.36, petals: 0.34, bolts: 0.4, notes: 0.36, stars: 0.32, hearts: 0.3, snowflakes: 0.32, gems: 0.33 }[kind] || 0.35;
  let s = "";
  for (let i = 0; i < n; i++) {
    let ang = (360 / n) * i + r() * (260 / n) + (front ? 40 : 0);
    if (low && Math.sin((ang * Math.PI) / 180) > 0.42) ang = -ang;
    const rad = front ? 43 + r() * 4 : 35 + r() * 10;
    let [x, y] = [50 + rad * Math.cos((ang * Math.PI) / 180), 50 + rad * Math.sin((ang * Math.PI) / 180)];
    if (front && R.face && Math.hypot(x - R.face[0], y - R.face[1]) < R.face[2]) x = 100 - x;
    const z = (front ? 1.5 : 0.6) + r() * 0.5;
    const turnBy = n1(r() * 70 - 35);
    if (unit) s += `<use href="#${id}" transform="translate(${n1(x)} ${n1(y)}) rotate(${turnBy}) scale(${n1(scale * z * (kind === "coins" ? 0.45 + r() * 0.55 : 1))} ${n1(scale * z)})"/>`;
    else if (kind === "sparkles") s += `<path d="${glint(x, y, (front ? 4.2 : 1.7) + r() * (front ? 2 : 2.2))}" fill="#fff" fill-opacity="${n1(0.75 + r() * 0.25)}"/>`;
    else if (kind === "confetti") {
      const [px, py] = [50 + (28 + r() * 22) * Math.cos((ang * Math.PI) / 180), 50 + (28 + r() * 22) * Math.sin((ang * Math.PI) / 180)];
      const f = ["#ff3d8b", "#ffd23f", "#2be4c8", "#5b8dff", "#ffffff", c[2]][i % 6];
      s += i % 4 === 0 ? `<circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(0.7 + r() * 0.6)}" fill="${f}"/>` : `<rect x="-1" y="-.55" width="${n1(1.7 + r() * 1.3)}" height="1.1" rx=".2" fill="${f}" transform="translate(${n1(px)} ${n1(py)}) rotate(${n1(r() * 180)}) skewX(${n1(r() * 30 - 15)})"/>`;
    } else if (kind === "bubbles") {
      const q = (front ? 4 : 1.2) + r() * 2.2;
      s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(q)}" fill="#fff" fill-opacity=".16" stroke="#fff" stroke-opacity=".75" stroke-width=".35"/><ellipse cx="${n1(x - q * 0.38)}" cy="${n1(y - q * 0.42)}" rx="${n1(q * 0.26)}" ry="${n1(q * 0.17)}" fill="#fff" fill-opacity=".9" transform="rotate(-35 ${n1(x - q * 0.38)} ${n1(y - q * 0.42)})"/>`;
    } else if (kind === "embers") {
      const [px, py] = [6 + r() * 88, 10 + r() * 86];
      const q = (front ? 0.9 : 0.28) + r() * 0.6;
      s += `<circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(q * 2.4)}" fill="#ff7a00" fill-opacity=".28"/><circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(q)}" fill="#ffd77a"/>`;
    }
  }
  const soft = front && !["embers"].includes(kind) ? ` filter="url(#${id}z)"` : "";
  return `<defs>${unit ? `<g id="${id}">${unit}</g>` : ""}${soft ? blurOf(id + "z", kind === "sparkles" ? 0.25 : 0.55) : ""}</defs><g${soft}>${s}</g>`;
}

/** The frame: its whole ring behind the character, its lower half again in front, so the character steps out of it. */
function frameOf(kind, R) {
  const { c, id } = R;
  if (kind === "none") return null;
  const outside = `<path d="M-2 -2H102V102H-2ZM50 1.4A48.6 48.6 0 1 0 50 98.6A48.6 48.6 0 1 0 50 1.4Z" fill="${dark(c[1], 0.62)}" fill-rule="evenodd"/>`;
  const G = METALS.gold;
  if (kind === "gold" || kind === "ring") {
    const [a, b, d] = kind === "gold" ? [G[4], G[2], G[1]] : [light(c[2], 0.55), c[2], dark(c[0], 0.45)];
    R.defs += grad(id + "fr", [[0, a], [0.22, b], [0.42, d], [0.58, b], [0.72, a], [0.88, b], [1, d]], { x1: 0, y1: 0, x2: 1, y2: 1 }) + grad(id + "fs", [[0, d], [0.5, b], [1, a]], { x1: 0, y1: 0, x2: 1, y2: 1 });
    return { out: outside, ring: `<circle cx="50" cy="50" r="46" fill="none" stroke="${dark(d, 0.55)}" stroke-width="6.4"/><circle cx="50" cy="50" r="46.3" fill="none" stroke="url(#${id}fr)" stroke-width="4.6"/><circle cx="50" cy="50" r="43.8" fill="none" stroke="url(#${id}fs)" stroke-width="1.1"/><circle cx="50" cy="50" r="48.4" fill="none" stroke="${a}" stroke-opacity=".8" stroke-width=".4"/>` };
  }
  if (kind === "neon") {
    R.defs += blurOf(id + "fb", 1.8);
    const n = lum(c[2]) > 0.92 ? c[0] : c[2];
    return { out: outside, ring: `<circle cx="50" cy="50" r="45.6" fill="none" stroke="${n}" stroke-width="4.6" stroke-opacity=".75" filter="url(#${id}fb)"/><circle cx="50" cy="50" r="45.6" fill="none" stroke="${n}" stroke-width="1.7"/><circle cx="50" cy="50" r="45.6" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".6"/>` };
  }
  if (kind === "dots") return { out: outside, ring: `<circle cx="50" cy="50" r="46" fill="none" stroke="${dark(c[1], 0.35)}" stroke-width="5.4"/><circle cx="50" cy="50" r="46" fill="none" stroke="${light(c[2], 0.3)}" stroke-width="2.2" stroke-dasharray="0 5.78" stroke-linecap="round"/>` };
  const pts = Array.from({ length: 6 }, (_, i) => `${n1(50 + 47 * Math.cos(((i * 60 - 90) * Math.PI) / 180))} ${n1(50 + 47 * Math.sin(((i * 60 - 90) * Math.PI) / 180))}`).join("L");
  R.defs += grad(id + "fr", [[0, light(c[2], 0.6)], [0.4, c[2]], [0.6, dark(c[2], 0.35)], [1, light(c[2], 0.2)]], { x1: 0, y1: 0, x2: 1, y2: 1 });
  return { hex: `M${pts}Z`, out: `<path d="M-2 -2H102V102H-2ZM${pts}Z" fill="${dark(c[1], 0.62)}" fill-rule="evenodd"/>`, ring: `<path d="M${pts}Z" fill="none" stroke="${dark(c[1], 0.7)}" stroke-width="5.4" stroke-linejoin="round"/><path d="M${pts}Z" fill="none" stroke="url(#${id}fr)" stroke-width="3.4" stroke-linejoin="round"/>` };
}

const LOOK = { "3d": "pop", sticker: "sticker", comic: "pop", neon: "neon", gold: "gold", silver: "silver", emerald: "emerald", ruby: "ruby", ice: "ice", mono: "sticker", pixel: "pop" };
/** Where the pictures go when letters need room: [move down, size]. */
const ROOM = { none: [0, 1], arc: [-6, 0.86], rim: [0, 0.76], bottom: [-9, 0.82], ribbon: [-7.5, 0.84] };

function drawText(R) {
  const { recipe, c, id } = R;
  const { t, at, font, top } = recipe.text;
  if (at === "none" || !t) return "";
  const look = LOOK[recipe.style] || "pop";
  const pick = recipe.text.color || (lum(c[2]) > 0.5 && !(hsl(c[2])[1] < 0.1 && lum(c[1]) > 0.7) ? c[2] : lum(c[0]) > 0.5 ? c[0] : "#ffffff");
  const paint = { main: pick, deep: R.night ? dark(c[1], 0.55) : dark(c[1], 0.62), glow: recipe.text.color || c[2] };
  if (at === "bottom") return dress(id + "t", line(t, font, { x: 50, y: 88, h: t.length < 5 ? 21 : 18, max: 68 }), look, paint);
  if (at === "arc") return dress(id + "t", arc(t, font, { r: 44.8, h: t.length < 6 ? 15.5 : 13, maxDeg: 128 }), look, paint);
  if (at === "rim") {
    R.defs += grad(id + "bd", [[0, light(c[1], 0.12)], [0.5, dark(c[1], 0.25)], [1, dark(c[1], 0.55)]]) + grad(id + "bl", [[0, light(c[2], 0.5)], [0.5, c[2]], [1, dark(c[2], 0.3)]], { x1: 0, y1: 0, x2: 1, y2: 1 });
    const small = { ...paint, main: recipe.text.color || light(c[2], 0.25) };
    const l2 = look === "neon" ? "neon" : METALS[recipe.style] ? look : "flat";
    const upper = top || t;
    let s = dress(id + "u", arc(upper, font, { r: 39.2, h: 7.2, top: true, maxDeg: 168, track: 12 }), l2, small);
    if (top) s += dress(id + "t", arc(t, font, { r: 46.8, h: 7.6, maxDeg: 110, track: 12 }), l2, small);
    else s += [70, 90, 110].map((g, i) => `<path d="${starPath(50 + 43 * Math.cos((g * Math.PI) / 180), 50 + 43 * Math.sin((g * Math.PI) / 180), i === 1 ? 3.4 : 2.4, i === 1 ? 1.5 : 1.05, 5, g + 180)}" fill="${small.main}"/>`).join("");
    if (top) s += [176, 4].map((g) => `<path d="${starPath(50 + 43 * Math.cos((g * Math.PI) / 180), 50 + 43 * Math.sin((g * Math.PI) / 180), 2.3, 1, 5, g - 90)}" fill="${small.main}"/>`).join("");
    return s;
  }
  // ribbon: a banner with folded ends
  const b = METALS[recipe.style] ? METALS[recipe.style][2] : recipe.text.color ? c[1] : lum(c[0]) > 0.75 ? c[1] : mix(c[0], c[1], 0.35);
  R.defs += clay(id + "rk", { d: 0.7, blur: 0.8, tone: dark(b, 0.7) }) + grad(id + "rb", [[0, light(b, 0.28)], [0.5, b], [1, dark(b, 0.25)]]) + blurOf(id + "rs", 1.4);
  const band = "M13 72.5Q50 81.5 87 72.5V87.5Q50 96.5 13 87.5Z";
  const shape = arc(t, font, { cx: 50, cy: 88.6 - 175, r: 175, h: 10.6, maxDeg: 21.5 });
  return `<path d="${band}" fill="#000" fill-opacity=".45" transform="translate(0 2)" filter="url(#${id}rs)"/><g filter="url(#${id}rk)"><path d="M3 79L16 76.5V91.5L3 94L8 86.4Z" fill="${dark(b, 0.3)}"/><path d="M97 79L84 76.5V91.5L97 94L92 86.4Z" fill="${dark(b, 0.3)}"/><path d="M13 87.5L20 89.6V93.4Z" fill="${dark(b, 0.6)}"/><path d="M87 87.5L80 89.6V93.4Z" fill="${dark(b, 0.6)}"/><path d="${band}" fill="url(#${id}rb)"/></g><path d="M14.6 74.6Q50 83.2 85.4 74.6M14.6 85.6Q50 94.2 85.4 85.6" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".5" stroke-dasharray="1.6 1.2"/>${dress(id + "t", shape, look === "neon" ? "neon" : METALS[recipe.style] ? "flat" : "pop", { ...paint, main: METALS[recipe.style] ? METALS[recipe.style][0] : recipe.text.color || "#ffffff", deep: dark(b, 0.68), soft: 0.6 })}`;
}

/** The whole logo as SVG text. part: "all", "picture" (no letters) or "text" (only the letters). */
export function buildLogo(recipe, lib, { size = 512, photo = null, part = "all", id = "L" } = {}) {
  const c = palette(recipe.back, recipe.colors);
  const letter = (recipe.text.t.replace(/[^A-Z0-9]/g, "") || recipe.name?.toUpperCase().replace(/[^A-Z0-9]/g, "") || "").slice(0, 1);
  const night = isDark(recipe.back, c);
  const R = { id, recipe, lib, c, photo, defs: "", night, letter, seed: recipe.seed || 1, textLow: ["arc", "bottom", "ribbon"].includes(recipe.text.at) && Boolean(recipe.text.t) };
  let uses = 0;
  R.wearCtx = (wid, o) => ({
    id: wid, c, letter, glyph, rnd, self: o.self, main: o.main,
    accentOf: (_, d) => o.tint || d,
    boxOf: (n) => lib.info[n]?.b || [2, 2, 30, 30],
    art: (n, paint) => insideOf(paint ? repaint(lib.art[n] || "", lib.info[n]?.c || "#888888", paint) : lib.art[n] || "", `${wid}z${uses++}`),
  });
  const xml = "http://" + ["www", "w3", "org"].join(".") + "/2000/svg";
  const open = `<svg xmlns="${xml}" viewBox="0 0 100 100" width="${size}" height="${size}">`;
  if (part === "text") {
    const tx = drawText(R);
    return `${open}<defs>${R.defs}</defs>${tx}</svg>`;
  }
  const at = recipe.text.t ? recipe.text.at : "none";
  const [dy, room] = ROOM[at] || ROOM.none;
  const fr = at === "rim" ? null : frameOf(recipe.frame, R);
  const k = room * (fr ? 0.93 : 1);
  const placed = recipe.items.map((it, i) => ({ ...it, x: 50 + (it.x - 50) * k, y: 50 + (it.y - 50) * k + dy, s: it.s * k, i }));
  const lead = placed.reduce((b, it) => (it.behind || it.photo ? b : !b || it.s > b.s ? it : b), null) || placed[0];
  const back = drawBack(recipe.back, c, rnd(R.seed), id + "b", R.wearCtx(id + "bk", {}));
  const halo = recipe.glow || (night ? light(c[2], 0.2) : "#ffffff");
  R.defs += grad(id + "h", [[0, halo, night ? 0.55 : 0.6], [0.55, halo, night ? 0.22 : 0.26], [1, halo, 0]], { box: [0.5, 0.5, 0.5] });
  const glow = recipe.style === "mono" ? "" : `<circle cx="${n1(lead.x)}" cy="${n1(lead.y)}" r="${n1(lead.s * 0.72)}" fill="url(#${id}h)"/>`;
  const items = [...placed].sort((p, q) => (q.behind ? 1 : 0) - (p.behind ? 1 : 0)).map((it) => drawItem(it, it.i, it.i === lead.i, R)).join("");
  const fxBack = recipe.fx.map((f) => drawFx(f, false, R)).join("");
  const fxFront = recipe.fx.map((f) => drawFx(f, true, R)).join("");
  const whole = recipe.items.find((it) => it.full && photo); // an AI picture or photo that fills the logo
  let body = whole ? fxBack : back + glow + fxBack;
  if (at === "rim") {
    const band = `<circle cx="50" cy="50" r="43.6" fill="none" stroke="url(#${id}bd)" stroke-width="13.2"/><circle cx="50" cy="50" r="37" fill="none" stroke="url(#${id}bl)" stroke-width=".9"/><circle cx="50" cy="50" r="49.4" fill="none" stroke="url(#${id}bl)" stroke-width="1.2"/>`;
    const corner = `<path d="M-2 -2H102V102H-2ZM50 0A50 50 0 1 0 50 100A50 50 0 1 0 50 0Z" fill="${dark(c[1], 0.62)}" fill-rule="evenodd"/>`;
    const letters = drawText(R);
    R.defs += `<clipPath id="${id}in"><path d="M-20 -20H120V50H86.6A36.6 36.6 0 0 1 13.4 50H-20Z"/></clipPath>`;
    body += `${corner}${band}${part === "picture" ? "" : letters}<g clip-path="url(#${id}in)">${items}</g>${fxFront}`;
  } else if (fr) {
    R.defs += `<clipPath id="${id}in">${fr.hex ? `<path d="M-20 -20H120V52H-20Z"/><path d="${fr.hex}"/>` : `<path d="M-20 -20H120V50H93.6A43.6 43.6 0 0 1 6.4 50H-20Z"/>`}</clipPath>${grad(id + "lg", [[0, "#000"], [0.5, "#000"], [0.68, "#fff"], [1, "#fff"]])}<mask id="${id}lo" maskUnits="userSpaceOnUse" x="-2" y="-2" width="104" height="104"><rect x="-2" y="-2" width="104" height="104" fill="url(#${id}lg)"/></mask>`;
    body += `${fr.out}${fr.ring}<g clip-path="url(#${id}in)">${items}</g><g mask="url(#${id}lo)">${fr.ring}</g>${fxFront}${part === "picture" ? "" : drawText(R)}`;
  } else body += `${items}${fxFront}${part === "picture" ? "" : drawText(R)}`;
  return `${open}<defs>${R.defs}</defs>${body}</svg>`;
}
