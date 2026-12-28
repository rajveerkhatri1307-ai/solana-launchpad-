// Builds src/app/lightTheme.css: light-mode replacements for every colour class the site uses.
// Dark mode is the site as designed. In light mode (<html class="light">) black backgrounds become
// white, light text becomes dark, and every green (emerald/green/teal/lime) stays green in shades that read on white
// (the owner's choice: it used to turn cyan).
// Runs before each build (npm "prebuild"), so new classes are covered automatically.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "src/app/lightTheme.css");
const colors = require("tailwindcss/colors");

const GREEN = new Set(["emerald", "green", "teal", "lime"]);
const NEUTRAL = new Set(["gray", "slate", "zinc", "neutral", "stone"]);
const INK = [15, 23, 42]; // slate-900
const HUE = 158; // emerald: the light theme's green

// ---------- colour helpers ----------
const hexRgb = (h) => {
  h = h.replace("#", "");
  if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
};
const rgbHsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
const hslRgb = ([h, s, l]) => {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
};
const rgba = ([r, g, b], a = 1) => (a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`);
const isGreenHue = (h, s) => s > 0.15 && h >= 75 && h <= 175;
const tw = (fam, shade) => colors[fam] && colors[fam][shade] ? hexRgb(colors[fam][shade]) : null;

// ---------- the mapping ----------
// kind: "bg" (fills), "text" (text/icons), "line" (borders, rings)
const BG_DARK = { 700: 200, 800: 100, 900: 50, 950: 50 };
const TEXT_LIGHT = { 50: 900, 100: 900, 200: 800, 300: 700, 400: 700, 500: 600 };
const TEXT_LIGHT_N = { 50: 900, 100: 800, 200: 700, 300: 600, 400: 500, 500: 500 };
const LINE_DARK = { 700: 300, 800: 200, 900: 200, 950: 100 };

function mapNamed(kind, fam, shade, a) {
  if (fam === "black") {
    if (kind === "text") return null;
    if (kind === "line") return rgba(INK, a * 0.25);
    if (a >= 0.85) return rgba([255, 255, 255], a);
    return rgba(INK, a >= 0.4 ? a * 0.55 : a * 0.2);
  }
  if (fam === "white") {
    if (kind === "bg") return a >= 0.95 ? null : rgba(INK, a * 0.6);
    if (kind === "line") return rgba(INK, Math.min(1, a * 1.2));
    return rgba(INK, a);
  }
  if (fam === "transparent" || fam === "current" || fam === "inherit") return null;
  const green = GREEN.has(fam), neutral = NEUTRAL.has(fam);
  const nf = green ? "emerald" : neutral ? "slate" : fam;
  let ns = shade;
  if (kind === "bg") ns = BG_DARK[shade] || shade;
  else if (kind === "line") ns = LINE_DARK[shade] || shade;
  else ns = (neutral ? TEXT_LIGHT_N : TEXT_LIGHT)[shade] || shade;
  if (nf === fam && ns === shade) return null;
  const c = tw(nf, ns);
  return c ? rgba(c, a) : null;
}

function mapRgb(kind, rgb, a) {
  let [h, s, l] = rgbHsl(rgb);
  const green = isGreenHue(h, s);
  if (green) h = HUE;
  if (kind === "bg" && l < 0.3) return rgba(hslRgb([green ? HUE : h, Math.min(s, 0.45), 1 - l * 0.6]), a);
  if (kind === "line" && l < 0.35) return rgba(hslRgb([green ? HUE : h, Math.min(s, 0.5), 0.86]), a);
  if (kind === "text" && l > 0.55) return rgba(hslRgb([h, Math.min(s, 0.8), s < 0.12 ? 0.16 : 0.32]), a);
  if (green) return rgba(hslRgb([h, s, kind === "text" ? Math.min(l, 0.4) : l]), a);
  return null;
}

function parseColor(raw) {
  // returns { fam, shade } or { rgb } plus alpha
  let alpha = 1;
  const m = raw.match(/^(.*?)\/(\d+|\[[\d.]+%?\])$/);
  if (m) {
    raw = m[1];
    const v = m[2].replace(/[[\]]/g, "");
    alpha = v.endsWith("%") ? parseFloat(v) / 100 : parseFloat(v) > 1 ? parseFloat(v) / 100 : parseFloat(v);
  }
  if (/^(black|white|transparent|current|inherit)$/.test(raw)) return { fam: raw, alpha };
  let n = raw.match(/^([a-z]+)-(\d{2,3})$/);
  if (n && colors[n[1]]) return { fam: n[1], shade: +n[2], alpha };
  n = raw.match(/^\[(#[0-9a-fA-F]{3,8})\]$/);
  if (n) { const c = hexRgb(n[1]); return { rgb: c.slice(0, 3), alpha: alpha * c[3] }; }
  n = raw.match(/^\[rgba?\((\d+),_?(\d+),_?(\d+)(?:,_?([\d.]+))?\)\]$/);
  if (n) return { rgb: [+n[1], +n[2], +n[3]], alpha: alpha * (n[4] != null ? +n[4] : 1) };
  return null;
}

// utility prefix -> [kind, css builder]
const decl = (prop) => (c) => `${prop}: ${c}`;
const UTIL = [
  ["bg", "bg", decl("background-color")],
  ["text", "text", decl("color")],
  ["border-x", "line", (c) => `border-left-color: ${c}; border-right-color: ${c}`],
  ["border-y", "line", (c) => `border-top-color: ${c}; border-bottom-color: ${c}`],
  ["border-t", "line", decl("border-top-color")],
  ["border-b", "line", decl("border-bottom-color")],
  ["border-l", "line", decl("border-left-color")],
  ["border-r", "line", decl("border-right-color")],
  ["border", "line", decl("border-color")],
  ["divide", "line", decl("border-color"), " > :not([hidden]) ~ :not([hidden])"],
  ["ring-offset", "bg", (c) => `--tw-ring-offset-color: ${c}`],
  ["ring", "line", (c) => `--tw-ring-color: ${c}`],
  ["outline", "line", decl("outline-color")],
  ["shadow", "bg", (c) => `--tw-shadow-color: ${c}; --tw-shadow: var(--tw-shadow-colored)`],
  ["from", "bg", (c, z) => `--tw-gradient-from: ${c} var(--tw-gradient-from-position); --tw-gradient-to: ${z} var(--tw-gradient-to-position); --tw-gradient-stops: var(--tw-gradient-from), var(--tw-gradient-to)`],
  ["via", "bg", (c, z) => `--tw-gradient-to: ${z} var(--tw-gradient-to-position); --tw-gradient-stops: var(--tw-gradient-from), ${c} var(--tw-gradient-via-position), var(--tw-gradient-to)`],
  ["to", "bg", (c) => `--tw-gradient-to: ${c} var(--tw-gradient-to-position)`],
  ["fill", "text", decl("fill")],
  ["stroke", "text", decl("stroke")],
  ["placeholder", "text", decl("color"), "::placeholder"],
  ["caret", "text", decl("caret-color")],
  ["accent", "text", decl("accent-color")],
  ["decoration", "text", decl("text-decoration-color")],
];

const PSEUDO = {
  hover: ":hover", focus: ":focus", active: ":active", disabled: ":disabled", visited: ":visited", checked: ":checked",
  "focus-visible": ":focus-visible", "focus-within": ":focus-within", first: ":first-child", last: ":last-child",
  odd: ":nth-child(odd)", even: ":nth-child(even)",
};
const SCREENS = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };

function esc(cls) {
  let out = cls.replace(/[^a-zA-Z0-9_-]/g, (c) => "\\" + c);
  if (/^[0-9]/.test(out)) out = "\\3" + out[0] + " " + out.slice(1);
  return out;
}
function splitVariants(tok) {
  const parts = []; let cur = "", depth = 0;
  for (const ch of tok) {
    if (ch === "[") depth++; else if (ch === "]") depth--;
    if (ch === ":" && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

function convertShadow(val) {
  // arbitrary box-shadow: green glows keep the light theme's green
  let changed = false;
  const out = val.replace(/rgba?\((\d+),_?(\d+),_?(\d+)((?:,_?[\d.]+)?)\)/g, (all, r, g, b, rest) => {
    const [h, s] = rgbHsl([+r, +g, +b]);
    if (!isGreenHue(h, s)) return all;
    changed = true;
    const [nr, ng, nb] = hslRgb([HUE, s, rgbHsl([+r, +g, +b])[2]]);
    return `rgba(${nr},${ng},${nb}${rest || ",1"})`;
  });
  return changed ? out.replace(/_/g, " ") : null;
}

function ruleFor(tok) {
  const parts = splitVariants(tok);
  let util = parts.pop();
  let important = "";
  if (util.startsWith("!")) { util = util.slice(1); important = " !important"; }
  let decls = null, suffix = "";
  const sh = util.match(/^shadow-\[(.+)\]$/);
  if (sh && /rgba?\(/.test(sh[1])) {
    const v = convertShadow(sh[1]);
    if (!v) return null;
    decls = `box-shadow: ${v}`;
  } else {
    for (const [pre, kind, build, suf] of UTIL) {
      if (!util.startsWith(pre + "-")) continue;
      const p = parseColor(util.slice(pre.length + 1));
      if (!p) return null;
      const c = p.rgb ? mapRgb(kind, p.rgb, p.alpha) : mapNamed(kind, p.fam, p.shade, p.alpha);
      if (!c) return null;
      const zero = c.replace(/rgba?\(([^,]+), ([^,]+), ([^,)]+)(?:, [\d.]+)?\)/, "rgba($1, $2, $3, 0)");
      decls = build(c, zero);
      suffix = suf || "";
      break;
    }
    if (!decls) return null;
  }
  let pre = "", pseudo = "", media = null, pseudoEl = "";
  for (const v of parts) {
    if (PSEUDO[v]) pseudo += PSEUDO[v];
    else if (v.startsWith("group-") && PSEUDO[v.slice(6)]) pre += `.group${PSEUDO[v.slice(6)]} `;
    else if (SCREENS[v]) media = Math.max(media || 0, SCREENS[v]);
    else if (/^min-\[\d+px\]$/.test(v)) media = Math.max(media || 0, +v.match(/\d+/)[0]);
    else if (v === "placeholder") pseudoEl = "::placeholder";
    else if (v === "before" || v === "after") pseudoEl = "::" + v;
    else return null; // other variants are left as designed
  }
  const sel = `html.light ${pre}.${esc(tok)}${pseudo}${pseudoEl}${suffix}`;
  const body = decls.split("; ").map((d) => d + important).join("; ");
  return { media: media || 0, order: pseudo || pre ? 1 : 0, css: `${sel} { ${body}; }` };
}

// ---------- collect every class token in the source ----------
function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out);
    else if (/\.(js|jsx|ts|tsx)$/.test(f.name)) out.push(p);
  }
  return out;
}
const TOKEN = /(?<![\w-])((?:[a-z0-9-]+(?:-\[[^\]\s]+\])?:)*!?(?:bg|text|border(?:-[xytblr])?|divide|ring(?:-offset)?|outline|shadow|from|via|to|fill|stroke|placeholder|caret|accent|decoration)-(?:\[[^\]\s"'`]+\]|[a-z]+(?:-\d{2,3})?)(?:\/(?:\d+|\[[\d.]+%?\]))?)(?![\w-])/g;
const tokens = new Set();
for (const f of walk(path.join(ROOT, "src"))) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(TOKEN)) tokens.add(m[1]);
}

const rules = []; const skipped = [];
for (const t of [...tokens].sort()) {
  try { const r = ruleFor(t); if (r) rules.push(r); else skipped.push(t); } catch { skipped.push(t); }
}
rules.sort((a, b) => a.media - b.media || a.order - b.order);
let css = "/* Generated by scripts/gen-light-theme.js before each build: do not edit by hand. */\n";
let open = 0;
for (const r of rules) {
  if (r.media !== open) {
    if (open) css += "}\n";
    if (r.media) css += `@media (min-width: ${r.media}px) {\n`;
    open = r.media;
  }
  css += r.css + "\n";
}
if (open) css += "}\n";
fs.writeFileSync(OUT, css);
console.log(`light theme: ${rules.length} rules from ${tokens.size} colour classes`);
if (process.env.LT_DEBUG) console.log(skipped.join(" "));
