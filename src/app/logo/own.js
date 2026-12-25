// Pictures drawn for this site: Indian favourites the picture library doesn't have, in the same 3D look (32 x 32 units).
import { clay, dark, grad, light, n1, rnd } from "./paint";
import { coinDisc } from "./wear";

const P = (x, y, r, a) => [x + r * Math.cos((a * Math.PI) / 180), y + r * Math.sin((a * Math.PI) / 180)];

export const OWN = {
  samosa: {
    box: [2.4, 3.6, 29.6, 28.6], c: "#e8a23c",
    draw(id) {
      const body = "M16 4C17.6 4 18.7 5 19.6 6.6L29 23.4C30.2 25.7 29 28 26.4 28H5.6C3 28 1.8 25.7 3 23.4L12.4 6.6C13.3 5 14.4 4 16 4Z";
      let crimp = "";
      for (let i = 0; i < 12; i++) crimp += `<ellipse cx="${n1(5.4 + i * 1.93)}" cy="27.2" rx="1.25" ry="1.15" fill="${i % 2 ? "#d98a2b" : "#eba745"}"/>`;
      const r = rnd(5);
      let spots = "";
      for (let i = 0; i < 16; i++) spots += `<circle cx="${n1(8 + r() * 16)}" cy="${n1(14 + r() * 11)}" r="${n1(0.25 + r() * 0.5)}" fill="#9c5514" fill-opacity=".5"/>`;
      return `<defs>${clay(id, { d: 0.9, blur: 1.2, tone: "#7a2f00" })}${clay(id + "s", { d: 0.3, blur: 0.35, tone: "#7a2f00" })}${grad(id + "g", [[0, "#ffdc8f"], [0.5, "#eda53d"], [1, "#c26f1c"]], { x1: 0.2, y1: 0, x2: 0.8, y2: 1 })}<clipPath id="${id}c"><path d="${body}"/></clipPath></defs><path d="${body}" fill="url(#${id}g)" filter="url(#${id})"/><g clip-path="url(#${id}c)"><path d="M16.8 3C15.6 11 17.6 20 24.5 29H31V20L19 3Z" fill="#b8641a" fill-opacity=".3"/><path d="M16.6 4.4C15.6 12 17.8 20.4 24 28" fill="none" stroke="#8f4a10" stroke-opacity=".65" stroke-width=".55"/>${spots}</g><g filter="url(#${id}s)">${crimp}</g><path d="M11.6 11.6C10 14.6 8.6 17.2 7.6 19.4" stroke="#fff" stroke-opacity=".55" stroke-width="1.1" stroke-linecap="round" fill="none"/>`;
    },
  },
  "kulhad-chai": {
    box: [6, 1.4, 26, 30], c: "#c8693a",
    draw(id) {
      return `<defs>${clay(id, { d: 0.9, blur: 1.2, tone: "#4a1500" })}${clay(id + "s", { d: 0.35, blur: 0.4, tone: "#4a1500" })}${grad(id + "g", [[0, "#a84d22"], [0.3, "#e08a55"], [0.65, "#c8693a"], [1, "#8c3d18"]], { x1: 0, x2: 1, y2: 0 })}${grad(id + "t", [[0, "#e6ad6c"], [0.7, "#bf7834"], [1, "#8a4a18"]], { box: [0.45, 0.4, 0.6] })}</defs><path d="M6.4 11.5C6.8 17 8.4 24.5 9.7 28C10.1 29.2 11 30 12.4 30H19.6C21 30 21.9 29.2 22.3 28C23.6 24.5 25.2 17 25.6 11.5Z" fill="url(#${id}g)" filter="url(#${id})"/><path d="M7.5 17.4Q16 20.2 24.5 17.4M8 19.6Q16 22.4 24 19.6" stroke="#7d3210" stroke-opacity=".6" stroke-width=".7" fill="none"/><path d="M9 25Q16 27.4 23 25" stroke="#7d3210" stroke-opacity=".45" stroke-width=".6" fill="none"/><ellipse cx="16" cy="11.5" rx="10" ry="3.5" fill="#e39561" filter="url(#${id}s)"/><ellipse cx="16" cy="11.8" rx="8.5" ry="2.6" fill="url(#${id}t)"/><path d="M10 11.4Q13 13 16.4 11.2T22.4 11.6" stroke="#f7d9ab" stroke-opacity=".8" stroke-width=".5" fill="none" stroke-linecap="round"/><g fill="none" stroke="#fff" stroke-linecap="round" stroke-width="1.15" stroke-opacity=".82"><path d="M12 8.4C10.4 6.8 13.4 5.2 11.8 3.2"/><path d="M16.2 7.6C14.4 5.8 17.8 4 16 1.8"/><path d="M20.4 8.4C18.8 6.8 21.8 5.2 20.2 3.2"/></g>`;
    },
  },
  laddu: {
    box: [3, 3, 29, 29], c: "#f59e1b",
    draw(id) {
      const r = rnd(11);
      let g = "";
      for (let i = 0; i < 150; i++) {
        const a = r() * 360;
        const q = Math.sqrt(r()) * 11.9;
        const [x, y] = P(16, 16, q, a);
        g += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(0.75 + r() * 0.65)}" fill="${["#ffb73a", "#f39a17", "#ffc65a", "#e58209"][Math.floor(r() * 4)]}"/>`;
      }
      const nut = (x, y, a, c) => `<ellipse cx="${x}" cy="${y}" rx="1.5" ry=".75" fill="${c}" transform="rotate(${a} ${x} ${y})" filter="url(#${id}s)"/>`;
      return `<defs>${clay(id + "s", { d: 0.2, blur: 0.25, tone: "#6b2a00" })}${clay(id, { d: 1.4, blur: 2.2, tone: "#7a2600", lo: 0.55, hi: 0.5 })}</defs><g filter="url(#${id})"><circle cx="16" cy="16" r="12.6" fill="#ee9312"/><g filter="url(#${id}s)">${g}</g></g>${nut(12, 11, 30, "#8bc34a")}${nut(19.5, 9.6, -20, "#fff1c9")}${nut(21.6, 17, 60, "#8bc34a")}${nut(13.4, 20.4, -40, "#fff1c9")}${nut(16.6, 14.4, 10, "#a5572a")}`;
    },
  },
  jalebi: {
    box: [2.4, 2.4, 29.6, 29.6], c: "#ff8a00",
    draw(id) {
      let d = "";
      for (let i = 0; i <= 150; i++) {
        const [x, y] = P(16, 16, 1.6 + i * 0.066 + Math.sin(i / 5.2) * 0.35, i * 7.6);
        d += `${i ? "L" : "M"}${n1(x)} ${n1(y)}`;
      }
      const loop = "M4.6 16C4.6 7 12 3.6 18 4.8S28.6 13 27 19S17 28.6 10.6 26";
      return `<defs>${grad(id + "g", [[0, "#ffc04a"], [0.5, "#ff9412"], [1, "#e36a00"]], { x1: 0.1, y1: 0, x2: 0.9, y2: 1 })}${clay(id, { d: 0.45, blur: 0.5, tone: "#8a2d00" })}</defs><g fill="none" stroke-linecap="round" stroke-linejoin="round"><g filter="url(#${id})"><path d="${loop}" stroke="#ff8a00" stroke-width="3.1"/><path d="${d}" stroke="#ff9a1a" stroke-width="2.9"/></g><path d="${loop}" stroke="#ffe0a0" stroke-opacity=".8" stroke-width=".55" transform="translate(-.3 -.55)"/><path d="${d}" stroke="#ffe0a0" stroke-opacity=".75" stroke-width=".5" transform="translate(-.3 -.5)"/></g>`;
    },
  },
  "vada-pav": {
    box: [2.6, 4, 29.4, 28], c: "#e79a45",
    draw(id) {
      const r = rnd(7);
      let crumbs = "";
      for (let i = 0; i < 26; i++) crumbs += `<circle cx="${n1(6 + r() * 20)}" cy="${n1(14.6 + r() * 5.4)}" r="${n1(0.3 + r() * 0.5)}" fill="#a85a12" fill-opacity=".55"/>`;
      return `<defs>${clay(id, { d: 0.9, blur: 1.2, tone: "#7a2f00" })}${grad(id + "g", [[0, "#ffd590"], [0.5, "#e79a45"], [1, "#b9661f"]])}${grad(id + "b", [[0, "#ffe6b8"], [1, "#e0a052"]])}</defs><path d="M3.4 22.6Q3 28 8.6 28H23.4Q29 28 28.6 22.6Z" fill="url(#${id}b)" filter="url(#${id})"/><path d="M3.6 21.4Q7 24.6 10.4 21.8T17 22T23.6 21.8T28.6 21.4V19H3.6Z" fill="#3fae49" filter="url(#${id})"/><ellipse cx="16" cy="17.4" rx="12.2" ry="4.6" fill="#d98a22" filter="url(#${id})"/>${crumbs}<path d="M4 15Q9 17.6 13 15.4T22 15.6T28 15V13.4H4Z" fill="#d8321e"/><path d="M3 14.4C3 8 8.6 4 16 4S29 8 29 14.4Q16 17.2 3 14.4Z" fill="url(#${id}g)" filter="url(#${id})"/><path d="M7.4 9.6Q10.4 6.6 15 6.2" stroke="#fff" stroke-opacity=".7" stroke-width="1.3" stroke-linecap="round" fill="none"/><path d="M23.6 18.6C26.8 17.4 29.4 19 30.6 21.6C27.8 21.8 25.2 21 23.6 18.6Z" fill="#46b53c" filter="url(#${id})"/>`;
    },
  },
  "pani-puri": {
    box: [3, 3.4, 29, 29], c: "#eeb04c",
    draw(id) {
      return `<defs>${clay(id, { d: 1.1, blur: 1.6, tone: "#7a3300" })}${grad(id + "g", [[0, "#ffe0a0"], [0.55, "#eeb04c"], [1, "#c67a22"]], { box: [0.36, 0.3, 0.8] })}${grad(id + "w", [[0, "#8ed04a"], [1, "#4b8f1f"]])}</defs><circle cx="16" cy="16.4" r="12.6" fill="url(#${id}g)" filter="url(#${id})"/><path d="M8.6 10.2L11.4 8L14 9.6L17.4 7.4L20 9.4L23.4 8.6L24.4 11.6L22.4 14L19 15.4L15.4 14.6L11.6 15.6L8.4 13.4Z" fill="#8a4a12"/><path d="M9.8 11.2Q16 8 23 10.8Q22 14.2 16.4 14.2T9.8 11.2Z" fill="url(#${id}w)"/><circle cx="13" cy="11.6" r="1.1" fill="#f5e6c0"/><circle cx="17.6" cy="11" r="1.2" fill="#d8321e"/><circle cx="20.4" cy="12" r=".9" fill="#f5e6c0"/><path d="M6.6 20.6Q8 24.6 12 26.4" stroke="#fff" stroke-opacity=".5" stroke-width="1.1" stroke-linecap="round" fill="none"/>`;
    },
  },
  chappal: {
    box: [6, 2, 26, 30], c: "#2f7de1",
    draw(id) {
      const sole = "M16 2C21.6 2 25 6 25 11.4C25 15.4 22.8 17.6 22.6 21C22.4 25.6 20.6 30 16 30S9.6 25.6 9.4 21C9.2 17.6 7 15.4 7 11.4C7 6 10.4 2 16 2Z";
      return `<defs>${clay(id, { d: 0.9, blur: 1.1, tone: "#03184a" })}</defs><path d="${sole}" fill="#1b4fa3" transform="translate(1 .8)"/><path d="${sole}" fill="#fdfdfd" filter="url(#${id})"/><path d="${sole}" fill="#3b8cf0" transform="translate(16 16) scale(.8) translate(-16 -16)" fill-opacity=".28"/><g fill="none" stroke="#2f7de1" stroke-width="2.7" stroke-linecap="round" filter="url(#${id})"><path d="M16 7.4C14.4 11.4 11 13.6 8.2 15.4"/><path d="M16 7.4C17.6 11.4 21 13.6 23.8 15.4"/></g><circle cx="16" cy="7.4" r="1.7" fill="#2f7de1" filter="url(#${id})"/>`;
    },
  },
  "rupee-coin": {
    box: [2.4, 2.4, 29.6, 29.6], c: "#ffc21f",
    draw(id, ctx) {
      const d = "M10.6 9.4H21.4M10.6 13.6H21.4M10.6 9.4H14.6C20 9.4 20 17.8 14.6 17.8H11.4L18.6 24";
      return `${coinDisc({ ...ctx, glyph: ctx.glyph }, id, 16, 16, 13.4, "")}<circle cx="16" cy="16" r="10" fill="#f7b21a"/><circle cx="16" cy="16" r="10" fill="none" stroke="#a86a06" stroke-opacity=".5" stroke-width=".6"/><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.1"><path d="${d}" stroke="#8a4f03" transform="translate(.5 .7)"/><path d="${d}" stroke="#fff3c4"/></g><path d="M6.4 12.4A10.6 10.6 0 0 1 13 6.2" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.2" stroke-linecap="round"/>`;
    },
  },
};
export const ownArt = (name, id, ctx) => (OWN[name] ? OWN[name].draw(id, ctx) : "");
export const toneOf = (c) => [light(c, 0.4), dark(c, 0.4)];
