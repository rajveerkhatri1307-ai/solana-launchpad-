"use client";

import React, { useSyncExternalStore } from "react";
import { useTheme } from "./theme";

// Site-wide illumination ("unreal" mode), two palettes: night = emerald, mint, gold and a touch of violet on
// black; day = emerald, green, amber and soft violet on white. Every moving layer animates only transform or
// opacity (the compositor moves pre-painted layers; nothing is repainted per frame):
//  - aurora ribbons drifting and bending across the top and bottom
//  - edge flames painted once (still)
//  - a halo: a ring of light behind the top of the page, turning slowly
//  - corner flares that brighten in turn, fire plumes flickering along the bottom edge, comets crossing the top
//  - embers rising from the bottom, drifting as they go
//  - on the Home page ("home"): stronger fire, more embers and shockwaves bursting from the top
// Phones and "reduce motion" get the still picture (globals.css); the halo, plumes, comets, waves and embers are hidden there.
// The Community page turns the whole site purple (violet, fuchsia, magenta and indigo; page.js sets
// <html data-glow="community"> and fires "pr-glow"); the new palette fades in (opacity only).

const PAL = {
  dark: {
    a: "16,185,129", // emerald
    b: "110,231,183", // mint
    c: "45,212,191", // teal
    g: "251,191,36", // gold
    v: "139,92,246", // violet accent
    hot: "236,253,245",
    rim: "inset 0 0 140px rgba(16,185,129,0.42), inset 0 0 44px rgba(251,191,36,0.22), inset 0 0 6px rgba(110,231,183,0.5)",
  },
  // Community: purple night and day
  comm: {
    a: "168,85,247", // purple
    b: "217,70,239", // fuchsia
    c: "139,92,246", // violet
    g: "244,114,182", // pink
    v: "99,102,241", // indigo
    hot: "250,245,255",
    rim: "inset 0 0 170px rgba(168,85,247,0.55), inset 0 0 54px rgba(236,72,153,0.3), inset 0 0 7px rgba(232,121,249,0.6)",
  },
  commLight: {
    a: "168,85,247",
    b: "217,70,239",
    c: "139,92,246",
    g: "236,72,153",
    v: "99,102,241",
    hot: "255,255,255",
    rim: "inset 0 0 150px rgba(168,85,247,0.32), inset 0 0 46px rgba(236,72,153,0.18), inset 0 0 6px rgba(192,132,252,0.5)",
  },
  light: {
    a: "16,185,129", // emerald
    b: "74,222,128", // green
    c: "52,211,153", // bright emerald
    g: "245,158,11", // amber
    v: "167,139,250", // soft violet
    hot: "255,255,255",
    rim: "inset 0 0 140px rgba(16,185,129,0.30), inset 0 0 44px rgba(245,158,11,0.16), inset 0 0 6px rgba(52,211,153,0.45)",
  },
};

const rgba = (rgb, a) => `rgba(${rgb},${a})`;

function ribbons(p, k) {
  // [style, animation]; k scales alpha (day uses a little less so text stays crisp on white)
  return [
    [
      { top: "-170px", left: "-15%", width: "80%", height: "380px", background: `radial-gradient(50% 50% at 30% 50%, ${rgba(p.a, 0.55 * k)}, transparent 70%), radial-gradient(40% 45% at 70% 55%, ${rgba(p.c, 0.42 * k)}, transparent 72%)` },
      "ambRibbonA 19s ease-in-out infinite",
    ],
    [
      { top: "-190px", right: "-15%", width: "75%", height: "400px", background: `radial-gradient(50% 50% at 60% 50%, ${rgba(p.g, 0.38 * k)}, transparent 70%), radial-gradient(42% 46% at 30% 45%, ${rgba(p.v, 0.3 * k)}, transparent 72%)` },
      "ambRibbonB 23s ease-in-out infinite",
    ],
    [
      { bottom: "-200px", left: "5%", width: "90%", height: "400px", background: `radial-gradient(48% 50% at 35% 50%, ${rgba(p.b, 0.46 * k)}, transparent 70%), radial-gradient(40% 46% at 75% 50%, ${rgba(p.g, 0.3 * k)}, transparent 72%)` },
      "ambRibbonC 21s ease-in-out infinite",
    ],
  ];
}

function flames(p, k) {
  const f = (at, c1, c2, a1, a2) => `radial-gradient(ellipse at ${at}, ${rgba(c1, a1 * k)} 0%, ${rgba(c2, a2 * k)} 42%, transparent 74%)`;
  return {
    top: [
      ["-top-24 left-[6%] w-[480px] h-[280px]", f("top", p.a, p.g, 0.7, 0.32)],
      ["-top-28 left-1/2 -ml-[330px] w-[660px] h-[320px]", f("top", p.b, p.a, 0.78, 0.38)],
      ["-top-24 right-[6%] w-[480px] h-[280px]", f("top", p.c, p.v, 0.68, 0.3)],
      ["top-[12%] -left-32 w-[320px] h-[480px]", f("left", p.a, p.g, 0.66, 0.3)],
      ["top-[12%] -right-32 w-[320px] h-[480px]", f("right", p.b, p.v, 0.64, 0.28)],
    ],
    bottom: [
      ["-bottom-24 left-[8%] w-[520px] h-[290px]", f("bottom", p.a, p.g, 0.72, 0.34)],
      ["-bottom-28 left-1/2 -ml-[350px] w-[700px] h-[330px]", f("bottom", p.b, p.c, 0.8, 0.4)],
      ["-bottom-24 right-[8%] w-[520px] h-[290px]", f("bottom", p.c, p.g, 0.7, 0.34)],
      ["bottom-[12%] -left-32 w-[320px] h-[480px]", f("left", p.b, p.c, 0.64, 0.3)],
      ["bottom-[12%] -right-32 w-[320px] h-[480px]", f("right", p.a, p.v, 0.64, 0.3)],
    ],
  };
}

// fixed positions/timings so the server and browser draw the same embers: [left %, size px, seconds, delay, drift px]
const EMBERS = [
  [6, 3, 9.5, 0, 30], [14, 2, 12, 3.1, -20], [22, 4, 10.5, 6.2, 40], [31, 2, 13, 1.4, -35], [39, 3, 11, 8.3, 25], [47, 2, 14, 4.6, -15],
  [55, 4, 10, 2.2, 35], [63, 2, 12.5, 7.4, -30], [71, 3, 11.5, 0.8, 20], [79, 2, 13.5, 5.3, -40], [87, 4, 10.8, 9.1, 30], [94, 2, 12.2, 3.7, -25],
];
// Home's blast adds more sparks
const EMBERS_MORE = [
  [3, 3, 7.5, 1.1, 45], [10, 4, 8.2, 4.4, -30], [18, 2, 7.9, 2.6, 25], [27, 3, 8.8, 5.8, -45], [35, 4, 7.2, 0.4, 35], [43, 2, 9.1, 3.3, -25],
  [51, 3, 7.7, 6.6, 40], [59, 4, 8.4, 1.9, -35], [67, 2, 7.4, 4.9, 30], [75, 3, 8.9, 2.4, -40], [83, 4, 7.6, 5.5, 25], [91, 3, 8.1, 0.9, -30],
];
// fire plumes along the bottom edge: [left %, width vw, height vh, seconds, delay]
const PLUMES = [
  [-4, 18, 30, 3.4, 0], [11, 14, 24, 2.8, 0.9], [24, 16, 34, 3.9, 0.3], [40, 15, 27, 3.1, 1.6], [55, 17, 33, 3.6, 0.6], [71, 14, 25, 2.9, 1.2], [86, 18, 31, 3.3, 0.2],
];
// comets crossing the top of the screen: [top %, seconds, delay, length vw]
const COMETS = [
  [7, 11, 1.5, 22], [19, 14, 7, 16], [31, 17, 12, 26],
];

const GLOW_EVENT = "pr-glow";
const subscribeGlow = (cb) => {
  window.addEventListener(GLOW_EVENT, cb);
  return () => window.removeEventListener(GLOW_EVENT, cb);
};
const getGlow = () => (typeof document === "undefined" ? "" : document.documentElement.dataset.glow || "");

// Pages pick the site's lighting: "community" (purple), "home" (the standard palette with a fire blast), "none" (a coin's own
// website, which has its own look: nothing drawn) or "" (standard)
export function setGlow(name) {
  const el = document.documentElement;
  if ((el.dataset.glow || "") === (name || "")) return;
  if (name) el.dataset.glow = name;
  else delete el.dataset.glow;
  window.dispatchEvent(new Event(GLOW_EVENT));
}

export default function AmbientGlow() {
  const light = useTheme() === "light";
  const glow = useSyncExternalStore(subscribeGlow, getGlow, () => "");
  const comm = glow === "community";
  const home = glow === "home"; // the Home page: the same colours with a fire blast
  const p = comm ? (light ? PAL.commLight : PAL.comm) : light ? PAL.light : PAL.dark;
  const k = light ? 0.75 : 1;
  const fl = flames(p, k);
  const heat = home ? 1.35 : 1;
  const embers = home ? [...EMBERS, ...EMBERS_MORE] : EMBERS;
  if (glow === "none") return null;

  return (
    <div key={comm ? "comm" : home ? "home" : "std"} aria-hidden="true" className={`amb-root amb-in pointer-events-none fixed inset-0 z-[1] overflow-hidden ${comm ? "amb-comm" : ""}`}>
      {/* aurora ribbons */}
      {ribbons(p, k).map(([style, anim], i) => (
        <div key={"r" + i} className="amb-move absolute rounded-full" style={{ ...style, animation: anim }} />
      ))}

      {/* edge flames: painted once (still: two full-screen fading layers cost too much on weaker computers) */}
      <div className="absolute inset-0">
        {fl.top.map(([cls, bg], i) => (
          <div key={"t" + i} className={`absolute ${cls} rounded-full`} style={{ background: bg }} />
        ))}
      </div>
      <div className="absolute inset-0">
        {fl.bottom.map(([cls, bg], i) => (
          <div key={"b" + i} className={`absolute ${cls} rounded-full`} style={{ background: bg }} />
        ))}
      </div>

      {/* halo: a ring of light behind the top of the page, turning slowly (painted once, only rotated) */}
      <div
        className="amb-move amb-desk absolute left-1/2 rounded-full"
        style={{
          top: "-62vmax",
          width: "110vmax",
          height: "110vmax",
          marginLeft: "-55vmax",
          background: `conic-gradient(from 0deg, transparent 0 6%, ${rgba(p.a, 0.34 * k)} 12%, transparent 20% 34%, ${rgba(p.g, 0.26 * k)} 42%, transparent 50% 64%, ${rgba(p.b, 0.3 * k)} 72%, transparent 80% 90%, ${rgba(p.v, 0.22 * k)} 95%, transparent)`,
          WebkitMaskImage: "radial-gradient(circle, transparent 60%, #000 64%, #000 69%, transparent 73%)",
          maskImage: "radial-gradient(circle, transparent 60%, #000 64%, #000 69%, transparent 73%)",
          animation: "ambSpin 70s linear infinite",
        }}
      />

      {/* corner flares: four bursts that brighten in turn */}
      {[
        ["-top-40 -left-40", p.a, "0s"],
        ["-top-40 -right-40", p.g, "2.2s"],
        ["-bottom-40 -right-40", p.b, "4.4s"],
        ["-bottom-40 -left-40", p.c, "6.6s"],
      ].map(([pos, c, delay], i) => (
        <div
          key={"f" + i}
          className={`amb-move absolute ${pos} w-[440px] h-[440px] rounded-full`}
          style={{ background: `radial-gradient(circle, ${rgba(p.hot, 0.35 * k)} 0%, ${rgba(c, 0.55 * k * heat)} 22%, ${rgba(c, 0.16 * k)} 48%, transparent 70%)`, animation: `ambFlare 8.8s ease-in-out infinite ${delay}` }}
        />
      ))}

      {/* fire plumes rising from the bottom edge, each flickering on its own beat */}
      {PLUMES.map(([left, w, h, dur, delay], i) => {
        const c1 = i % 2 ? p.g : p.a;
        const c2 = i % 2 ? p.a : p.b;
        return (
          <div
            key={"p" + i}
            className="amb-move amb-desk absolute bottom-[-6vh] rounded-[50%]"
            style={{
              left: `${left}%`,
              width: `${w}vw`,
              height: `${h * heat}vh`,
              transformOrigin: "50% 100%",
              background: `radial-gradient(ellipse 50% 62% at 50% 100%, ${rgba(p.hot, (light ? 0.35 : 0.5) * k)} 0%, ${rgba(c1, 0.55 * k * heat)} 26%, ${rgba(c2, 0.22 * k)} 52%, transparent 74%)`,
              animation: `ambFlick ${dur}s ease-in-out infinite alternate ${delay}s`,
            }}
          />
        );
      })}

      {/* comets: thin streaks of light crossing the top now and then */}
      {COMETS.map(([top, dur, delay, len], i) => (
        <span
          key={"c" + i}
          className="amb-move amb-desk absolute left-0 h-[2px] rounded-full"
          style={{
            top: `${top}%`,
            width: `${len}vw`,
            background: `linear-gradient(90deg, transparent, ${rgba(p.a, 0.7)} 55%, ${rgba(p.hot, 0.95)} 92%, transparent)`,
            boxShadow: `0 0 12px 2px ${rgba(p.b, light ? 0.3 : 0.5)}`,
            animation: `ambComet ${dur}s linear infinite ${delay}s`,
          }}
        />
      ))}

      {/* Home: shockwaves bursting from the top of the page */}
      {home &&
        [0, 1].map((i) => (
          <span
            key={"w" + i}
            className="amb-move amb-desk absolute left-1/2 top-[-160px] w-[520px] h-[520px] -ml-[260px] rounded-full"
            style={{
              border: `2px solid ${rgba(p.b, 0.55)}`,
              boxShadow: `0 0 40px 8px ${rgba(p.a, 0.35)}, inset 0 0 40px 6px ${rgba(p.g, 0.25)}`,
              animation: `ambWave 6s ease-out infinite ${i * 3}s`,
            }}
          />
        ))}

      {/* embers rising from the bottom, drifting as they go */}
      {embers.map(([left, size, dur, delay, drift], i) => {
        const c = i % 3 === 0 ? p.g : i % 3 === 1 ? p.b : p.a;
        return (
          <span
            key={"e" + i}
            className="amb-move amb-desk absolute bottom-[-12px] rounded-full"
            style={{
              left: `${left}%`,
              width: size,
              height: size,
              background: rgba(c, 0.95),
              boxShadow: `0 0 ${size * 3}px ${size}px ${rgba(c, light ? 0.45 : 0.6)}`,
              "--amb-drift": `${drift}px`,
              animation: `ambEmber ${dur}s linear infinite ${delay}s`,
            }}
          />
        );
      })}

      {/* glowing rim around the whole screen */}
      <div className="absolute inset-0" style={{ boxShadow: p.rim }} />
    </div>
  );
}
