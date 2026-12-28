// The looks a coin's free website can have. Every coin gets one by lucky draw: its address picks a number (so the same coin
// always keeps the same look), and that number picks a layout, a lighting, a colour set and a type style.
// 8 layouts × 11 lightings × 13 colour sets × 4 type styles = 4,576 designs. Pure, no React: the server and the browser agree.

export const LAYOUTS = ["Split", "Centre stage", "Mirror", "Poster", "Glass card", "Side panel", "Magazine", "Tilted"];
export const LIGHTS = ["Aurora", "Spotlight", "Neon grid", "Nebula", "Light beams", "Halo rings", "Fireworks", "Waves", "Lasers", "Plasma orb", "Light rain"];
export const TYPES = ["Bold", "Tech", "Luxe", "Round"];
// [name, c1, c2, c3 (a third light), page background]; the first takes the colours of the coin's own logo
export const PALETTES = [
  ["Logo colours", null, null, null, "#07080c"],
  ["Violet storm", [124, 58, 237], [192, 132, 252], [56, 189, 248], "#07040f"],
  ["Emerald", [16, 185, 129], [110, 231, 183], [190, 242, 100], "#030b08"],
  ["Solar", [249, 115, 22], [253, 224, 71], [239, 68, 68], "#0d0703"],
  ["Ocean", [14, 165, 233], [103, 232, 249], [59, 130, 246], "#030a12"],
  ["Rose", [236, 72, 153], [249, 168, 212], [168, 85, 247], "#10040b"],
  ["Crimson", [220, 38, 38], [251, 146, 60], [250, 204, 21], "#0f0404"],
  ["Toxic", [132, 204, 22], [217, 249, 157], [34, 211, 238], "#060b02"],
  ["Ice", [96, 165, 250], [224, 242, 254], [165, 180, 252], "#05080f"],
  ["Gold", [217, 119, 6], [252, 211, 77], [254, 240, 138], "#0c0803"],
  ["Candy", [244, 114, 182], [103, 232, 249], [250, 204, 21], "#0b0510"],
  ["Sunset", [251, 113, 133], [251, 191, 36], [139, 92, 246], "#0e0509"],
  ["Matrix", [34, 197, 94], [134, 239, 172], [20, 184, 166], "#020a05"],
];

export const DESIGN_COUNT = LAYOUTS.length * LIGHTS.length * PALETTES.length * TYPES.length;

// FNV-1a: a coin's address → a well spread number
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The design a coin drew: { n (1-based), layout, light, palette, type, names }. `want` (1…DESIGN_COUNT) picks one instead. */
export function designFor(mint, want) {
  const w = Number(want);
  const i = Number.isInteger(w) && w >= 1 && w <= DESIGN_COUNT ? w - 1 : hash(`cc-site:${mint || ""}`) % DESIGN_COUNT;
  let r = i;
  const layout = r % LAYOUTS.length;
  r = Math.floor(r / LAYOUTS.length);
  const light = r % LIGHTS.length;
  r = Math.floor(r / LIGHTS.length);
  const palette = r % PALETTES.length;
  r = Math.floor(r / PALETTES.length);
  const type = r % TYPES.length;
  return {
    n: i + 1,
    layout,
    light,
    palette,
    type,
    names: { layout: LAYOUTS[layout], light: LIGHTS[light], palette: PALETTES[palette][0], type: TYPES[type] },
  };
}
