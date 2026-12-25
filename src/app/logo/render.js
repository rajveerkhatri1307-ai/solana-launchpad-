"use client";
// Loads the pictures and letters a logo needs and turns its drawing into a PNG in the visitor's own browser.
import { buildLogo, needs } from "./engine";
import { setFonts } from "./text";
import INDEX from "./artIndex.json";

const INFO = Object.fromEntries(Object.entries(INDEX).map(([n, x]) => [n, { b: x.slice(0, 4), c: x[4], r: x.slice(5, 8) }]));
const ART = {}; // name → drawing
const asked = {}; // name → promise
let fonts = null;

export { INDEX };
export const loadFonts = () => (fonts ||= import("./fonts.json").then((m) => setFonts(m.default || m)).catch((e) => ((fonts = null), Promise.reject(e))));
const load = (n) =>
  ART[n]
    ? Promise.resolve()
    : (asked[n] ||= fetch(`/logo-art/${n}.svg`)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((t) => (t.includes("<svg") ? void (ART[n] = t) : Promise.reject(new Error("not a picture"))))
        .catch((e) => {
          delete asked[n];
          throw e;
        }));

let nth = 0;
/** The logo as SVG text (pictures it needs are fetched once and kept). */
export async function svgOf(recipe, o = {}) {
  await Promise.all([loadFonts(), ...needs(recipe).map((n) => load(n).catch(() => {}))]);
  return buildLogo(recipe, { info: INFO, art: ART }, { ...o, id: `g${nth++}` });
}

const toImage = (svg) =>
  new Promise((ok, no) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const im = new Image();
    im.decoding = "async";
    im.onload = () => ok([im, () => URL.revokeObjectURL(url)]);
    im.onerror = () => (URL.revokeObjectURL(url), no(new Error("This logo couldn't be drawn. Try another change.")));
    im.src = url;
  });
const paper = (size) => {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
};

/** Draws the logo on a canvas. The pixel style shrinks the picture to 48 dots and blows it up again, letters stay sharp. */
export async function canvasOf(recipe, size = 512, photo = null) {
  const c = paper(size);
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  if (recipe.style !== "pixel") {
    const [im, free] = await toImage(await svgOf(recipe, { size, photo }));
    g.drawImage(im, 0, 0, size, size);
    free();
    return c;
  }
  const [im, free] = await toImage(await svgOf(recipe, { size: 384, photo, part: "picture" }));
  const dots = paper(48);
  const d = dots.getContext("2d");
  d.imageSmoothingQuality = "high";
  // in halves, so no thin line gets lost on the way down to 48 dots
  let step = im;
  for (const s of [192, 96]) {
    const half = paper(s);
    const h = half.getContext("2d");
    h.imageSmoothingQuality = "high";
    h.drawImage(step, 0, 0, s, s);
    step = half;
  }
  d.drawImage(step, 0, 0, 48, 48);
  free();
  // fewer, cleaner colours, like an old game
  const px = d.getImageData(0, 0, 48, 48);
  for (let i = 0; i < px.data.length; i += 4) for (let k = 0; k < 3; k++) px.data[i + k] = Math.min(255, Math.round((px.data[i + k] * 1.06 - 6) / 20) * 20);
  d.putImageData(px, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(dots, 0, 0, size, size);
  if (recipe.text.t && recipe.text.at !== "none") {
    const [tx, done] = await toImage(await svgOf(recipe, { size, part: "text" }));
    g.imageSmoothingEnabled = true;
    g.drawImage(tx, 0, 0, size, size);
    done();
  }
  return c;
}

const blobOf = (c, type = "image/png", q) => new Promise((ok) => c.toBlob(ok, type, q));
/** A small picture address for showing on the page. Give it back with URL.revokeObjectURL when done. */
export const previewOf = async (recipe, size = 360, photo = null) => URL.createObjectURL(await blobOf(await canvasOf(recipe, size, photo)));

/** The finished logo: a 1024 px PNG as a data link (smaller when it would be too heavy to upload). */
export async function finalPng(recipe, photo = null) {
  for (const size of [1024, 768, 512]) {
    const url = (await canvasOf(recipe, size, photo)).toDataURL("image/png");
    if (url.length < 3_400_000 || size === 512) return url; // the coin's upload takes up to 3 MB
  }
}

/** A photo the visitor picked: cropped square, at most 640 px, as a data link. */
export async function readPhoto(file) {
  if (!file || !/^image\/(png|jpe?g|webp|gif|avif)$/i.test(file.type)) throw new Error("Please choose a photo (PNG, JPG or WebP).");
  if (file.size > 15e6) throw new Error("This photo is too big. Please choose one under 15 MB.");
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error("This photo couldn't be opened."));
      i.src = url;
    });
    const s = Math.min(im.naturalWidth, im.naturalHeight);
    const size = Math.min(640, s);
    const c = paper(size);
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    const px = g.getImageData(0, 0, size, size).data;
    let clear = false;
    for (let i = 3; i < px.length; i += 4 * 97) if (px[i] < 250) clear = true;
    return clear ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}
