// The logo maker's backgrounds, each drawn over the whole 100 x 100 square (logos are cropped to a circle in some
// apps and a square in others). c = [main, deep, accent]; r = the design's own random numbers.
import { blurOf, dark, glint, grad, heartPath, light, lum, mix, n1, starPath, turn } from "./paint";

export const BACK_COLORS = {
  burst: ["#ffb800", "#f04e00", "#fff1a8"], coin: ["#ffc21f", "#8a4b00", "#fff1a8"], space: ["#5a2be0", "#070818", "#22d3ee"], neon: ["#ff2bd6", "#0b0618", "#22e3ff"], sunset: ["#ff3f86", "#2b0b4f", "#ffd23f"], pop: ["#ffd400", "#ff3d3d", "#ffffff"], waves: ["#1ea7ff", "#063a7a", "#c4f3ff"], splash: ["#ff3d8b", "#ffe14a", "#2be4c8"], aurora: ["#7c5cff", "#10123a", "#2be4c8"], mandala: ["#ff7a1a", "#8a1030", "#ffd45e"], city: ["#3b4bff", "#070b26", "#ffd23f"], chart: ["#16d67a", "#04140e", "#9bffcf"], flat: ["#ffcf3f", "#f0a500", "#ffffff"], circuit: ["#12d6a3", "#03150f", "#7cffdf"], flames: ["#ff6a00", "#2a0505", "#ffd23f"], underwater: ["#19b5e8", "#03245c", "#c8f7ff"], spotlight: ["#5b3df5", "#0a0818", "#ffffff"], snow: ["#9fd6ff", "#3f7fd6", "#ffffff"], money: ["#18b968", "#04331d", "#ffd75e"], stripes: ["#ff5fa2", "#ffd0e3", "#ffffff"], kawaii: ["#ffb3dc", "#c8b6ff", "#fff6b8"], matrix: ["#18ff6d", "#020a05", "#c9ffd9"], jungle: ["#3cc45e", "#08331c", "#e2ff7a"], royal: ["#7b2cff", "#1c0540", "#ffd45e"], mountains: ["#6fc2ff", "#2c4a9a", "#ffe39a"], luxury: ["#26262f", "#050507", "#e8bf5a"],
};

/** Three colours for a background from what was asked for (none, one, two or three). */
export function palette(kind, colors) {
  const base = BACK_COLORS[kind] || BACK_COLORS.burst;
  const [a, b, c] = colors || [];
  if (!a) return base;
  const night = lum(base[1]) < 0.16; // a background that is dark by nature keeps a deep second colour
  const second = b || (night ? mix(a, "#04050c", 0.88) : kind === "stripes" ? light(a, 0.72) : dark(turn(a, 14), 0.42));
  return [a, night && b && lum(b) > 0.3 ? mix(b, "#04050c", 0.82) : second, c || (night && b ? b : lum(a) > 0.72 ? turn(a, 40) : light(a, 0.62))];
}

const rect = (f, a) => `<rect x="-2" y="-2" width="104" height="104" fill="${f}"${a != null ? ` fill-opacity="${a}"` : ""}/>`;
const P = (cx, cy, r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
const rays = (n, cx, cy, R, fill, a, share = 0.5, off = 0) => {
  let d = "";
  for (let i = 0; i < n; i++) {
    const [x1, y1] = P(cx, cy, R, off + (360 / n) * i);
    const [x2, y2] = P(cx, cy, R, off + (360 / n) * (i + share));
    d += `M${cx} ${cy}L${n1(x1)} ${n1(y1)}L${n1(x2)} ${n1(y2)}Z`;
  }
  return `<path d="${d}" fill="${fill}" fill-opacity="${a}"/>`;
};
const stars = (r, n, c = "#fff", maxY = 100) => {
  let s = "";
  for (let i = 0; i < n; i++) s += `<circle cx="${n1(r() * 100)}" cy="${n1(r() * maxY)}" r="${n1(0.16 + r() * r() * 0.6)}" fill="${c}" fill-opacity="${n1(0.35 + r() * 0.6)}"/>`;
  return s;
};
const wavy = (y, amp, len, ph, down = 104) => {
  let d = `M-4 ${n1(y)}`;
  for (let x = -4; x < 104; x += len) d += `C${n1(x + len * 0.25)} ${n1(y - amp * (1 + ph))} ${n1(x + len * 0.55)} ${n1(y - amp)} ${n1(x + len * 0.6)} ${n1(y + amp * 0.2)}S${n1(x + len * 0.85)} ${n1(y + amp)} ${n1(x + len)} ${n1(y)}`;
  return `${d}V${down}H-4Z`;
};
const cloud = (x, y, s, a = 0.9, c = "#fff") => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}" fill-opacity="${a}"><circle cx="0" cy="0" r="5"/><circle cx="6" cy="-3" r="6.4"/><circle cx="13" cy="-0.5" r="5"/><rect x="-4" y="0" width="21" height="5" rx="2.5"/></g>`;

const B = {
  burst(c, r, id) {
    return `<defs>${grad(id, [[0, light(c[0], 0.5)], [0.4, c[0]], [1, c[1]]], { r: 62, y: 50 })}${grad(id + "r", [[0, c[2], 0.75], [0.55, c[2], 0.32], [1, c[2], 0.05]], { r: 70, y: 50 })}${grad(id + "g", [[0, "#fff", 0.75], [1, "#fff", 0]], { r: 38, y: 50 })}</defs>${rect(`url(#${id})`)}${rays(16, 50, 50, 78, `url(#${id}r)`, 1, 0.5, r() * 20)}${rect(`url(#${id}g)`)}`;
  },
  coin(c, r, id) {
    let ticks = "";
    for (let i = 0; i < 90; i++) {
      const [x1, y1] = P(50, 50, 49.6, i * 4);
      const [x2, y2] = P(50, 50, 46.6, i * 4);
      ticks += `M${n1(x1)} ${n1(y1)}L${n1(x2)} ${n1(y2)}`;
    }
    const [l, m, d] = [light(c[0], 0.68), c[0], dark(c[0], 0.42)];
    return `<defs>${grad(id, [[0, l], [0.32, m], [0.52, light(c[0], 0.4)], [0.74, dark(c[0], 0.16)], [1, d]], { x1: 0, y1: 0, x2: 1, y2: 1 })}${grad(id + "i", [[0, dark(c[0], 0.22)], [0.45, m], [1, light(c[0], 0.5)]], { x1: 0, y1: 0, x2: 1, y2: 1 })}${grad(id + "g", [[0, "#fff", 0.55], [1, "#fff", 0]], { r: 34, x: 38, y: 34 })}</defs>${rect(dark(c[0], 0.6))}<circle cx="50" cy="50" r="50" fill="url(#${id})"/><path d="${ticks}" stroke="${d}" stroke-width=".9" stroke-opacity=".7"/><circle cx="50" cy="50" r="45.4" fill="none" stroke="${l}" stroke-width=".8"/><circle cx="50" cy="50" r="40.6" fill="${d}"/><circle cx="50" cy="50.5" r="40" fill="url(#${id}i)"/><g clip-path="circle(40px at 50px 50px)">${rays(4, 50, 50, 60, "#fff", 0.1, 0.16, 28)}${rays(36, 50, 50, 60, d, 0.07, 0.5)}</g><circle cx="50" cy="50" r="37" fill="none" stroke="${l}" stroke-opacity=".55" stroke-width=".5" stroke-dasharray=".5 2.4" stroke-linecap="round"/>${rect(`url(#${id}g)`)}`;
  },
  space(c, r, id) {
    const side = r() > 0.5;
    const [px, py] = [side ? 14 : 86, 20 + r() * 8];
    let gl = "";
    for (let i = 0; i < 6; i++) gl += `<path d="${glint(6 + r() * 88, 6 + r() * 88, 1.4 + r() * 1.8)}" fill="#fff" fill-opacity=".9"/>`;
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.25)], [0.55, mix(c[0], c[1], 0.72)], [1, c[1]]], { r: 70, x: 50, y: 46 })}${blurOf(id + "b", 9)}${blurOf(id + "s", 0.9)}${grad(id + "p", [[0, light(c[2], 0.45)], [0.55, c[2]], [1, dark(c[2], 0.7)]], { box: [0.34, 0.3, 0.8] })}</defs>${rect(`url(#${id})`)}<g filter="url(#${id}b)"><ellipse cx="22" cy="72" rx="26" ry="15" fill="${turn(c[0], 40)}" fill-opacity=".55" transform="rotate(-30 22 72)"/><ellipse cx="78" cy="30" rx="26" ry="13" fill="${c[2]}" fill-opacity=".36" transform="rotate(-35 78 30)"/><ellipse cx="56" cy="86" rx="30" ry="10" fill="${turn(c[0], 70)}" fill-opacity=".4"/></g>${stars(r, 90)}${gl}<g transform="rotate(${side ? -20 : 20} ${px} ${n1(py)})"><path d="M${px - 17} ${n1(py)}A17 4.6 0 0 1 ${px + 17} ${n1(py)}" fill="none" stroke="${light(c[2], 0.5)}" stroke-width="1.5" stroke-opacity=".7"/><circle cx="${px}" cy="${n1(py)}" r="9.6" fill="url(#${id}p)"/><path d="M${px - 17} ${n1(py)}A17 4.6 0 0 0 ${px + 17} ${n1(py)}" fill="none" stroke="${light(c[2], 0.6)}" stroke-width="1.9"/></g>`;
  },
  neon(c, r, id) {
    const ring = (R, col, w) => `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${col}" stroke-width="${w * 3.4}" stroke-opacity=".55" filter="url(#${id}b)"/><circle cx="50" cy="50" r="${R}" fill="none" stroke="${col}" stroke-width="${w}"/><circle cx="50" cy="50" r="${R}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="${w * 0.36}"/>`;
    let lines = "";
    for (let i = 0; i < 7; i++) lines += `<path d="M${n1(-10 + i * 18 + r() * 6)} 104L${n1(24 + i * 18 + r() * 6)} -4" stroke="${i % 2 ? c[0] : c[2]}" stroke-width="${n1(0.4 + r() * 1.6)}" stroke-opacity=".2"/>`;
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.62)], [0.6, mix(c[0], c[1], 0.88)], [1, c[1]]], { r: 66 })}${blurOf(id + "b", 2.2)}</defs>${rect(`url(#${id})`)}${lines}${ring(41, c[0], 1.5)}<g stroke-dasharray="70 300" transform="rotate(${n1(r() * 360)} 50 50)">${ring(45.4, c[2], 0.9)}</g>`;
  },
  sunset(c, r, id) {
    const H = 66;
    let slits = "";
    for (let i = 0; i < 8; i++) slits += `<rect x="0" y="${n1(38 + i * 4.1)}" width="100" height="${n1(0.5 + i * 0.36)}" fill="#000"/>`;
    let g = "";
    for (let i = -14; i <= 14; i++) g += `M${50 + i * 1.6} ${H}L${50 + i * 15} 104`;
    for (let i = 0, y = H, s = 1.2; i < 12 && y < 104; i++, s *= 1.36) {
      g += `M-4 ${n1(y)}H104`;
      y += s;
    }
    let mt = `M-4 ${H + 1}`;
    for (let x = -4; x <= 100; x += 8) mt += `L${x + 4} ${n1(H - 3 - r() * 9 - Math.abs(x - 46) * 0.12)}L${x + 8} ${n1(H - 1 - r() * 3)}`;
    return `<defs>${grad(id, [[0, c[1]], [0.46, mix(c[0], c[1], 0.45)], [0.66, c[0]], [1, c[0]]])}${grad(id + "s", [[0, light(c[2], 0.35)], [0.5, mix(c[2], c[0], 0.35)], [1, c[0]]])}<mask id="${id}m"><rect width="100" height="100" fill="#fff"/>${slits}</mask>${blurOf(id + "b", 6)}${blurOf(id + "l", 0.7)}${grad(id + "f", [[0, mix(c[0], c[1], 0.5)], [0.25, c[1]], [1, dark(c[1], 0.5)]])}</defs>${rect(`url(#${id})`)}${stars(r, 40, "#fff", 40)}<circle cx="50" cy="42" r="33" fill="${c[2]}" fill-opacity=".5" filter="url(#${id}b)"/><circle cx="50" cy="42" r="30" fill="url(#${id}s)" mask="url(#${id}m)"/><path d="${mt}V${H + 2}Z" fill="${dark(c[1], 0.25)}"/><rect x="-2" y="${H}" width="104" height="40" fill="url(#${id}f)"/><path d="${g}" stroke="${turn(c[0], 20)}" stroke-width=".9" stroke-opacity=".6" filter="url(#${id}l)"/><path d="${g}" stroke="${light(c[0], 0.45)}" stroke-width=".34"/>`;
  },
  pop(c, r, id) {
    let dots = "";
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const [px, py] = [x * 4.4 + (y % 2 ? 2.2 : 0), y * 4.4];
      const q = Math.min(1.9, Math.max(0, (Math.hypot(px - 50, py - 50) - 24) / 22));
      if (q > 0.12) dots += `<circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(q)}"/>`;
    }
    let boom = "";
    for (let i = 0; i < 36; i++) {
      const [x, y] = P(50, 50, i % 2 ? 31 + r() * 3 : 40 + r() * 6, i * 10);
      boom += `${i ? "L" : "M"}${n1(x)} ${n1(y)}`;
    }
    return `<defs>${grad(id, [[0, light(c[0], 0.3)], [1, c[0]]], { r: 70 })}</defs>${rect(`url(#${id})`)}<g fill="${c[1]}">${dots}</g><path d="${boom}Z" fill="#14101f" transform="translate(1.4 1.6)"/><path d="${boom}Z" fill="${c[2]}" stroke="#14101f" stroke-width="1.3" stroke-linejoin="round"/>`;
  },
  waves(c, r, id) {
    let w = "";
    [[60, 4.2, 26, 0], [70, 4.6, 32, 1], [80, 5, 38, 2], [90, 4.6, 30, 3]].forEach(([y, a, l, i]) => {
      const d = wavy(y, a, l, r() * 0.7);
      const f = mix(c[0], c[1], i / 3.2);
      w += `<path d="${d}" fill="${f}"/><path d="${d}" fill="none" stroke="${c[2]}" stroke-opacity="${n1(0.85 - i * 0.16)}" stroke-width="${n1(1.3 - i * 0.12)}" transform="translate(0 .3)"/>`;
    });
    return `<defs>${grad(id, [[0, light(c[0], 0.62)], [0.7, light(c[0], 0.25)], [1, c[0]]])}${grad(id + "s", [[0, "#fff"], [1, c[2]]], { box: [0.5, 0.4, 0.7] })}</defs>${rect(`url(#${id})`)}${rays(18, 50, 46, 80, "#fff", 0.16)}<circle cx="50" cy="44" r="30" fill="url(#${id}s)" fill-opacity=".75"/>${w}`;
  },
  splash(c, r, id) {
    const blob = (R, n, k, off) => {
      const p = [];
      for (let i = 0; i < n; i++) {
        const spike = i % 2 ? 1 + r() * k : 0.86 - r() * 0.08;
        p.push(P(50, 50, R * spike, off + (360 / n) * i));
      }
      let d = "";
      p.forEach(([x, y], i) => {
        const [nx, ny] = p[(i + 1) % n];
        const [mx, my] = [(x + nx) / 2, (y + ny) / 2];
        d += i ? `Q${n1(x)} ${n1(y)} ${n1(mx)} ${n1(my)}` : `M${n1((p[n - 1][0] + x) / 2)} ${n1((p[n - 1][1] + y) / 2)}Q${n1(x)} ${n1(y)} ${n1(mx)} ${n1(my)}`;
      });
      return d + "Z";
    };
    let drops = "";
    for (let i = 0; i < 16; i++) {
      const [x, y] = P(50, 50, 41 + r() * 9, r() * 360);
      drops += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(0.7 + r() * 2.1)}" fill="${i % 3 ? c[0] : c[2]}"/>`;
    }
    return `<defs>${grad(id, [[0, light(c[1], 0.4)], [1, c[1]]], { r: 70 })}${grad(id + "a", [[0, light(c[0], 0.35)], [0.6, c[0]], [1, dark(c[0], 0.2)]], { r: 48, x: 44, y: 38 })}</defs>${rect(`url(#${id})`)}<path d="${blob(39, 26, 0.42, 8)}" fill="${c[2]}"/><path d="${blob(36, 24, 0.4, 0)}" fill="url(#${id}a)"/>${drops}<ellipse cx="31" cy="30" rx="6" ry="2.6" fill="#fff" fill-opacity=".55" transform="rotate(-42 31 30)"/>`;
  },
  aurora(c, r, id) {
    const s = [c[0], c[2], mix(c[0], c[2], 0.5), turn(c[0], 35), light(c[2], 0.3)];
    let b = "";
    [[24, 24, 26], [80, 30, 24], [66, 80, 28], [20, 78, 24], [50, 48, 18]].forEach(([x, y, q], i) => (b += `<circle cx="${n1(x + r() * 8 - 4)}" cy="${n1(y + r() * 8 - 4)}" r="${q}" fill="${s[i]}" fill-opacity="${i === 4 ? 0.6 : 0.85}"/>`));
    return `<defs>${blurOf(id, 11)}</defs>${rect(c[1])}<g filter="url(#${id})">${b}</g>`;
  },
  mandala(c, r, id) {
    const petal = (R, n, len, w, fill, a, off = 0, stroke = c[2]) => {
      let d = "";
      for (let i = 0; i < n; i++) d += `<path transform="rotate(${n1(off + (360 / n) * i)} 50 50)" d="M50 ${n1(50 - R)}C${n1(50 - w)} ${n1(50 - R - len * 0.35)} ${n1(50 - w * 0.7)} ${n1(50 - R - len * 0.8)} 50 ${n1(50 - R - len)}C${n1(50 + w * 0.7)} ${n1(50 - R - len * 0.8)} ${n1(50 + w)} ${n1(50 - R - len * 0.35)} 50 ${n1(50 - R)}Z" fill="${fill}" fill-opacity="${a}" stroke="${stroke}" stroke-opacity=".9" stroke-width=".45"/>`;
      return d;
    };
    const dots = (R, n, q, off = 0) => Array.from({ length: n }, (_, i) => P(50, 50, R, off + (360 / n) * i)).map(([x, y]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${q}" fill="${c[2]}"/>`).join("");
    return `<defs>${grad(id, [[0, light(c[0], 0.35)], [0.45, c[0]], [1, c[1]]], { r: 62 })}${grad(id + "g", [[0, light(c[0], 0.75), 0.95], [0.75, light(c[0], 0.35), 0.75], [1, c[0], 0]], { r: 33 })}</defs>${rect(`url(#${id})`)}${petal(34, 24, 17, 4.6, c[1], 0.55, 7.5)}${petal(33, 24, 12, 3.7, c[2], 0.35)}${petal(24, 16, 13, 4.4, c[1], 0.45, 11.25)}${petal(24, 16, 9.4, 3.3, c[2], 0.45)}${dots(47.4, 48, 0.55)}${dots(34, 24, 0.75, 7.5)}<circle cx="50" cy="50" r="30" fill="url(#${id}g)"/>${dots(30.6, 40, 0.42)}`;
  },
  city(c, r, id) {
    const row = (base, min, max, fill, win) => {
      let d = "";
      let w = "";
      for (let x = -3; x < 103; ) {
        const bw = 6 + r() * 7;
        const h = min + r() * (max - min) - (Math.abs(x + bw / 2 - 50) < 20 ? min * 0.2 : 0);
        d += `M${n1(x)} 104V${n1(base - h)}h${n1(bw * 0.92)}V104Z`;
        if (r() > 0.6) d += `M${n1(x + bw * 0.4)} ${n1(base - h)}v-4.5h.7v4.5Z`;
        if (win) for (let yy = base - h + 2; yy < 100; yy += 2.6) for (let xx = x + 1.2; xx < x + bw * 0.92 - 1.4; xx += 2.1) if (r() > 0.52) w += `M${n1(xx)} ${n1(yy)}h1.05v1.35h-1.05Z`;
        x += bw;
      }
      return `<path d="${d}" fill="${fill}"/>${w ? `<path d="${w}" fill="${c[2]}" fill-opacity=".85"/>` : ""}`;
    };
    return `<defs>${grad(id, [[0, c[1]], [0.55, mix(c[0], c[1], 0.5)], [1, c[0]]])}${grad(id + "m", [[0, "#fffef2"], [0.7, light(c[2], 0.6)], [1, light(c[2], 0.35)]], { box: [0.4, 0.36, 0.7] })}${blurOf(id + "b", 5)}</defs>${rect(`url(#${id})`)}${stars(r, 50, "#fff", 55)}<circle cx="50" cy="42" r="33" fill="${c[2]}" fill-opacity=".35" filter="url(#${id}b)"/><circle cx="50" cy="42" r="29" fill="url(#${id}m)"/><circle cx="40" cy="34" r="4" fill="${c[2]}" fill-opacity=".22"/><circle cx="60" cy="50" r="5.5" fill="${c[2]}" fill-opacity=".2"/>${row(88, 26, 44, mix(c[0], c[1], 0.45), false)}${row(96, 14, 32, mix(c[0], c[1], 0.86), true)}`;
  },
  chart(c, r, id) {
    let bars = "";
    let y = 82;
    const line = [];
    for (let i = 0; i < 13; i++) {
      const up = r() > 0.24 || i > 10;
      const h = 4 + r() * 8;
      const x = 4 + i * 7.4;
      const top = up ? y - h : y;
      bars += `<g fill="${up ? c[0] : "#ff4d6a"}" stroke="${up ? c[0] : "#ff4d6a"}"><path d="M${n1(x)} ${n1(top - 2 - r() * 3)}V${n1(top + h + 2 + r() * 3)}" stroke-width=".7"/><rect x="${n1(x - 2.2)}" y="${n1(top)}" width="4.4" height="${n1(h)}" rx=".9" stroke="none"/></g>`;
      y = up ? y - h * 0.92 : y + h * 0.7;
      line.push([x, y]);
    }
    const d = line.map(([x, yy], i) => `${i ? "L" : "M"}${n1(x)} ${n1(yy - 6)}`).join("");
    let g = "";
    for (let i = 1; i < 10; i++) g += `M0 ${i * 10}H100M${i * 10} 0V100`;
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.72)], [1, c[1]]], { r: 70 })}${blurOf(id + "b", 1.6)}</defs>${rect(`url(#${id})`)}<path d="${g}" stroke="${c[0]}" stroke-opacity=".13" stroke-width=".4"/><g opacity=".62">${bars}</g><path d="${d}" fill="none" stroke="${c[2]}" stroke-width="2.4" stroke-opacity=".6" filter="url(#${id}b)"/><path d="${d}" fill="none" stroke="${c[2]}" stroke-width=".9" stroke-linejoin="round"/>`;
  },
  flat: (c, r, id) => `<defs>${grad(id, [[0, light(c[0], 0.22)], [0.6, c[0]], [1, mix(c[0], c[1], 0.55)]], { r: 74, x: 42, y: 36 })}</defs>${rect(`url(#${id})`)}`,
  circuit(c, r, id) {
    let d = "";
    let nd = "";
    for (let i = 0; i < 30; i++) {
      const a = Math.round((i * 12 + r() * 6) / 15) * 15;
      const [x0, y0] = P(50, 50, 26 + r() * 8, a);
      const [x1, y1] = P(x0, y0, 6 + r() * 9, a);
      const b = a + (r() > 0.5 ? 45 : -45);
      const [x2, y2] = P(x1, y1, 5 + r() * 12, b);
      const [x3, y3] = P(x2, y2, r() > 0.4 ? 16 : 3, a);
      d += `M${n1(x0)} ${n1(y0)}L${n1(x1)} ${n1(y1)}L${n1(x2)} ${n1(y2)}L${n1(x3)} ${n1(y3)}`;
      nd += `<circle cx="${n1(x0)}" cy="${n1(y0)}" r="1.1"/><circle cx="${n1(x3)}" cy="${n1(y3)}" r="1.1"/>`;
    }
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.55)], [0.6, mix(c[0], c[1], 0.86)], [1, c[1]]], { r: 66 })}${blurOf(id + "b", 1.2)}</defs>${rect(`url(#${id})`)}<path d="${d}" fill="none" stroke="${c[0]}" stroke-width="1.8" stroke-opacity=".45" filter="url(#${id}b)"/><path d="${d}" fill="none" stroke="${c[0]}" stroke-width=".7"/><g fill="${c[1]}" stroke="${c[2]}" stroke-width=".7">${nd}</g>`;
  },
  flames(c, r, id) {
    const fl = (base, lo, hi, n) => {
      let d = `M-4 104V${base}`;
      const w = 108 / n;
      for (let i = 0; i < n; i++) {
        const x = -4 + i * w;
        const h = (lo + r() * (hi - lo)) * (1.25 - 0.55 * Math.sin((Math.PI * (i + 0.5)) / n));
        const tip = x + w * (0.35 + r() * 0.35);
        d += `C${n1(x + w * 0.02)} ${n1(base - h * 0.5)} ${n1(tip - w * 0.34)} ${n1(base - h * 0.62)} ${n1(tip)} ${n1(base - h)}C${n1(tip + w * 0.06)} ${n1(base - h * 0.55)} ${n1(x + w * 1.08)} ${n1(base - h * 0.5)} ${n1(x + w)} ${base}`;
      }
      return d + "V104Z";
    };
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.25)], [0.5, mix(c[0], c[1], 0.7)], [1, c[1]]], { r: 66, y: 60 })}${grad(id + "a", [[0, dark(c[0], 0.35)], [1, dark(c[0], 0.1)]])}${grad(id + "b", [[0, c[0]], [1, c[2]]])}${grad(id + "c", [[0, c[2]], [1, "#fffbe0"]])}${blurOf(id + "s", 0.6)}${grad(id + "h", [[0, c[2], 0.6], [1, c[2], 0]], { r: 40, y: 56 })}</defs>${rect(`url(#${id})`)}${rect(`url(#${id}h)`)}<path d="${fl(96, 34, 66, 7)}" fill="url(#${id}a)" filter="url(#${id}s)"/><path d="${fl(98, 22, 48, 8)}" fill="url(#${id}b)"/><path d="${fl(101, 10, 26, 9)}" fill="url(#${id}c)" fill-opacity=".95"/>`;
  },
  underwater(c, r, id) {
    let b = "";
    for (let i = 0; i < 20; i++) b += `<circle cx="${n1(r() * 100)}" cy="${n1(r() * 86)}" r="${n1(0.6 + r() * 2.4)}" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-opacity=".6" stroke-width=".35"/>`;
    const weed = (x, h, f, s) => `<path d="M${x} 104C${x - 5 * s} ${104 - h * 0.35} ${x + 6 * s} ${104 - h * 0.6} ${x + 1.5 * s} ${104 - h}C${x + 11 * s} ${104 - h * 0.55} ${x + 1 * s} ${104 - h * 0.3} ${x + 6 * s} 104Z" fill="${f}"/>`;
    return `<defs>${grad(id, [[0, light(c[0], 0.42)], [0.45, c[0]], [1, c[1]]])}${grad(id + "r", [[0, "#fff", 0.5], [1, "#fff", 0]])}</defs>${rect(`url(#${id})`)}<path d="M14 -4L-6 84H22L26 -4ZM40 -4L36 92H56L50 -4ZM66 -4L78 86H104L78 -4Z" fill="url(#${id}r)"/>${b}${weed(4, 46, mix("#16b36a", c[1], 0.35), 1)}${weed(12, 32, mix("#16b36a", c[1], 0.12), 1)}${weed(96, 44, mix("#16b36a", c[1], 0.35), -1)}${weed(88, 28, mix("#16b36a", c[1], 0.12), -1)}<path d="M-4 104V93Q20 86 46 92T104 90V104Z" fill="${mix("#f3d9a0", c[1], 0.3)}"/>`;
  },
  spotlight(c, r, id) {
    let dust = "";
    for (let i = 0; i < 34; i++) dust += `<circle cx="${n1(20 + r() * 60)}" cy="${n1(r() * 82)}" r="${n1(0.2 + r() * 0.5)}" fill="#fff" fill-opacity="${n1(0.25 + r() * 0.5)}"/>`;
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.2)], [0.55, mix(c[0], c[1], 0.7)], [1, c[1]]], { r: 66, y: 52 })}${grad(id + "l", [[0, c[2], 0.75], [1, c[2], 0]])}${blurOf(id + "b", 1.3)}${grad(id + "f", [[0, light(c[0], 0.75), 0.95], [0.6, c[0], 0.6], [1, c[0], 0]], { box: [0.5, 0.5, 0.5] })}</defs>${rect(`url(#${id})`)}<g filter="url(#${id}b)" fill="url(#${id}l)"><path d="M4 -6L14 -10L74 92H26Z"/><path d="M96 -6L86 -10L26 92H74Z"/></g><ellipse cx="50" cy="86" rx="42" ry="9" fill="url(#${id}f)"/>${dust}`;
  },
  snow(c, r, id) {
    let f = "";
    for (let i = 0; i < 44; i++) f += `<circle cx="${n1(r() * 100)}" cy="${n1(r() * 100)}" r="${n1(0.4 + r() * 1.1)}" fill="#fff" fill-opacity="${n1(0.6 + r() * 0.4)}"/>`;
    const tree = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -16L6 -7H3.4L8 0H-8L-3.4 -7H-6Z" fill="${dark(c[1], 0.42)}"/><path d="M0 -16L3 -11.4Q0 -9.6 -3 -11.4Z" fill="#fff"/></g>`;
    return `<defs>${grad(id, [[0, c[1]], [0.55, c[0]], [1, light(c[0], 0.6)]])}</defs>${rect(`url(#${id})`)}<circle cx="50" cy="44" r="28" fill="#fff" fill-opacity=".3"/><path d="M-4 104V72Q18 58 44 70T104 64V104Z" fill="${light(c[0], 0.55)}"/>${tree(10, 74, 1.1)}${tree(22, 72, 0.8)}${tree(90, 71, 1.15)}${tree(78, 72, 0.75)}<path d="M-4 104V84Q26 72 54 82T104 78V104Z" fill="#fff"/>${f}`;
  },
  money(c, r, id, ctx) {
    let s = "";
    const bill = ctx.art("dollar-banknote");
    [[12, 22, -24, 0.62], [84, 16, 18, 0.7], [92, 60, -14, 0.6], [6, 66, 20, 0.7], [30, 92, 10, 0.55], [74, 92, -18, 0.6], [50, 6, 4, 0.5]].forEach(([x, y, a, k]) => (s += `<g transform="translate(${n1(x + r() * 4 - 2)} ${n1(y + r() * 4 - 2)}) rotate(${n1(a + r() * 10 - 5)}) scale(${k}) translate(-16 -16)"><use href="#${id}bill"/></g>`));
    return `<defs>${grad(id, [[0, light(c[0], 0.42)], [0.45, c[0]], [1, c[1]]], { r: 66 })}<g id="${id}bill">${bill}</g></defs>${rect(`url(#${id})`)}${rays(18, 50, 50, 80, c[2], 0.2)}<g opacity=".92">${s}</g>`;
  },
  stripes(c, r, id) {
    let s = "";
    for (let i = -10; i < 20; i += 2) s += `M${i * 7} -4h7l-54 112h-7Z`;
    return `<defs>${grad(id, [[0, "#fff", 0.85], [0.7, "#fff", 0.2], [1, "#fff", 0]], { r: 46 })}</defs>${rect(c[0])}<path d="${s}" fill="${c[1]}"/>${rect(`url(#${id})`)}`;
  },
  kawaii(c, r, id) {
    let s = "";
    for (let i = 0; i < 18; i++) {
      const a = (360 / 18) * i + r() * 12;
      const [x, y] = P(50, 50, 38 + r() * 13, a);
      const q = 1.8 + r() * 1.9;
      const f = i % 3 ? "#fff" : c[2];
      s += i % 3 === 0 ? `<path d="${starPath(x, y, q * 1.2, q * 0.56, 5, r() * 60)}" fill="${f}" stroke="${f}" stroke-width=".8" stroke-linejoin="round" fill-opacity=".95"/>` : i % 3 === 1 ? `<path d="${heartPath(x, y, q * 0.85)}" fill="${f}" fill-opacity=".9"/>` : `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(q * 0.5)}" fill="${f}" fill-opacity=".85"/>`;
    }
    return `<defs>${grad(id, [[0, light(c[0], 0.35)], [0.5, c[0]], [1, c[1]]], { x1: 0, y1: 0, x2: 1, y2: 1 })}${grad(id + "g", [[0, "#fff", 0.95], [0.7, "#fff", 0.55], [1, "#fff", 0]], { r: 38 })}</defs>${rect(`url(#${id})`)}<circle cx="50" cy="50" r="38" fill="url(#${id}g)"/>${cloud(6, 84, 1.15, 0.95)}${cloud(76, 88, 1.25, 0.95)}${cloud(72, 14, 0.8, 0.85)}${s}`;
  },
  matrix(c, r, id, ctx) {
    let s = "";
    const [a, b] = [ctx.glyph("pixel", "0"), ctx.glyph("pixel", "1")];
    for (let x = 0; x < 15; x++) {
      const head = 20 + r() * 90;
      for (let y = 0; y < 18; y++) {
        const py = y * 5.9 + 3;
        const o = Math.max(0.07, 1 - (head - py) / 60) * (py > head ? 0.1 : 1);
        const g = r() > 0.5 ? a : b;
        s += `<path d="${g.d}" transform="translate(${n1(x * 6.9)} ${n1(py + 3.6)}) scale(.036)" fill="${Math.abs(head - py) < 5 ? c[2] : c[0]}" fill-opacity="${n1(Math.min(1, o))}"/>`;
      }
    }
    return `<defs>${grad(id, [[0, mix(c[0], c[1], 0.6)], [0.6, mix(c[0], c[1], 0.9)], [1, c[1]]], { r: 62 })}${grad(id + "g", [[0, c[0], 0.5], [1, c[0], 0]], { r: 36 })}</defs>${rect(`url(#${id})`)}<g opacity=".8">${s}</g>${rect(`url(#${id}g)`)}`;
  },
  jungle(c, r, id) {
    const leaf = (x, y, rot, s, f) => `<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(rot)}) scale(${n1(s)})"><path d="M0 0C-9 -9 -8 -24 0 -34C8 -24 9 -9 0 0Z" fill="${f}"/><path d="M0 0V-31M0 -8L-5 -13M0 -8L5 -13M0 -15L-5.4 -20M0 -15L5.4 -20M0 -22L-4 -26M0 -22L4 -26" stroke="${light(f, 0.3)}" stroke-opacity=".7" stroke-width=".7" fill="none"/></g>`;
    let s = "";
    [[0.86, 1.5, 22], [0.45, 1.2, 20], [0.05, 0.95, 18]].forEach(([k, z, n], j) => {
      for (let i = 0; i < n; i++) {
        const a = (360 / n) * i + r() * 14 + j * 9;
        const [x, y] = P(50, 50, 60 - j * 1.5, a);
        s += leaf(x, y, a - 90 + (r() * 40 - 20), z * (0.62 + r() * 0.3), turn(mix(c[0], c[1], k), r() * 16 - 8));
      }
    });
    return `<defs>${grad(id, [[0, light(c[2], 0.35)], [0.4, mix(c[2], c[0], 0.55)], [1, c[1]]], { r: 58 })}</defs>${rect(`url(#${id})`)}${rays(14, 50, 50, 70, "#fff", 0.12)}${s}`;
  },
  royal(c, r, id) {
    let s = "";
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
      const [px, py] = [x * 13 + (y % 2 ? 6.5 : 0) - 2, y * 12.4];
      s += `<path d="M${n1(px)} ${n1(py - 4.6)}Q${n1(px + 0.8)} ${n1(py - 1)} ${n1(px + 3.8)} ${n1(py)}Q${n1(px + 0.8)} ${n1(py + 1)} ${n1(px)} ${n1(py + 4.6)}Q${n1(px - 0.8)} ${n1(py + 1)} ${n1(px - 3.8)} ${n1(py)}Q${n1(px - 0.8)} ${n1(py - 1)} ${n1(px)} ${n1(py - 4.6)}Z"/>`;
    }
    return `<defs>${grad(id, [[0, light(c[0], 0.28)], [0.45, c[0]], [1, c[1]]], { r: 64 })}${grad(id + "o", [[0, light(c[2], 0.6)], [0.5, c[2]], [1, dark(c[2], 0.35)]], { x1: 0, y1: 0, x2: 1, y2: 1 })}</defs>${rect(`url(#${id})`)}<g fill="${c[2]}" fill-opacity=".22">${s}</g><circle cx="50" cy="50" r="42.5" fill="none" stroke="url(#${id}o)" stroke-width="1.3"/><circle cx="50" cy="50" r="40" fill="none" stroke="url(#${id}o)" stroke-width=".5"/>`;
  },
  mountains(c, r, id) {
    const range = (base, lo, hi, n, f, snow) => {
      let d = `M-6 104V${base}`;
      let sn = "";
      const w = 112 / n;
      for (let i = 0; i < n; i++) {
        const [x, h] = [-6 + i * w, lo + r() * (hi - lo)];
        const px = x + w * (0.4 + r() * 0.2);
        d += `L${n1(px)} ${n1(base - h)}L${n1(x + w)} ${n1(base - r() * 5)}`;
        if (snow) sn += `M${n1(px)} ${n1(base - h)}L${n1(px + w * 0.17)} ${n1(base - h * 0.66)}L${n1(px + w * 0.06)} ${n1(base - h * 0.72)}L${n1(px - w * 0.02)} ${n1(base - h * 0.6)}L${n1(px - w * 0.08)} ${n1(base - h * 0.72)}L${n1(px - w * 0.15)} ${n1(base - h * 0.66)}Z`;
      }
      return `<path d="${d}V104Z" fill="${f}"/>${sn ? `<path d="${sn}" fill="#fff" fill-opacity=".95"/>` : ""}`;
    };
    return `<defs>${grad(id, [[0, c[0]], [0.6, light(c[0], 0.55)], [1, c[2]]])}${grad(id + "s", [[0, "#fff"], [0.6, light(c[2], 0.4)], [1, c[2]]], { box: [0.5, 0.5, 0.5] })}</defs>${rect(`url(#${id})`)}<circle cx="50" cy="40" r="27" fill="url(#${id}s)" fill-opacity=".85"/>${cloud(8, 26, 0.95, 0.9)}${cloud(76, 20, 0.85, 0.85)}${range(76, 24, 42, 4, mix(c[1], c[0], 0.42), true)}${range(88, 12, 26, 5, mix(c[1], c[0], 0.14), false)}${range(98, 6, 14, 6, dark(c[1], 0.3), false)}`;
  },
  luxury(c, r, id) {
    let fan = "";
    for (let i = 0; i <= 48; i++) {
      const [x, y] = P(50, 50, 72, i * 7.5);
      const [x0, y0] = P(50, 50, i % 2 ? 40 : 33, i * 7.5);
      fan += `M${n1(x0)} ${n1(y0)}L${n1(x)} ${n1(y)}`;
    }
    return `<defs>${grad(id, [[0, light(c[0], 0.16)], [0.6, c[0]], [1, c[1]]], { r: 66 })}${grad(id + "o", [[0, light(c[2], 0.7)], [0.4, c[2]], [0.6, dark(c[2], 0.35)], [1, light(c[2], 0.3)]], { x1: 0, y1: 0, x2: 1, y2: 1 })}${grad(id + "g", [[0, c[2], 0.5], [1, c[2], 0]], { r: 42 })}</defs>${rect(`url(#${id})`)}<path d="${fan}" stroke="${c[2]}" stroke-width=".4" stroke-opacity=".55"/>${rect(`url(#${id}g)`)}<circle cx="50" cy="50" r="40" fill="none" stroke="url(#${id}o)" stroke-width="1.1"/><circle cx="50" cy="50" r="42" fill="none" stroke="url(#${id}o)" stroke-width=".4"/>`;
  },
};

/** The library pictures a background needs. */
export const backArts = (kind) => (kind === "money" ? ["dollar-banknote"] : []);
/** Is this background dark, light or in between (what a halo or an outline has to do against it). */
export const isDark = (kind, c) => lum(mix(c[0], c[1], ["space", "neon", "sunset", "city", "chart", "circuit", "flames", "spotlight", "matrix", "luxury", "royal", "aurora"].includes(kind) ? 0.75 : 0.25)) < 0.42;
const NO_SHADE = ["flat", "stripes", "kawaii", "pop", "splash", "coin"];

export function drawBack(kind, c, r, id, ctx) {
  const body = (B[kind] || B.burst)(c, r, id, ctx);
  if (NO_SHADE.includes(kind)) return body;
  return `${body}<defs>${grad(id + "v", [[0, "#000", 0], [0.72, "#000", 0], [1, dark(c[1], 0.7), 0.62]], { r: 71 })}</defs>${rect(`url(#${id}v)`)}`;
}
