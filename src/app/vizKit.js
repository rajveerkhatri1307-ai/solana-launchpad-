"use client";

// The site's own small charts (price charts are lightweight-charts, AnalyzerChart.js): lines, bars and heat grids
// drawn as SVG from real figures. One scale per chart, thin marks, a crosshair or tooltip on every chart, the
// figures also as a table ("Show the numbers"), and series colours checked for colour-blind readers on the
// site's dark and light surfaces.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "./theme";
import { useRoom } from "./hub/room";

export const SERIES = { dark: ["#0ea271", "#5b8def", "#c98500", "#d55181", "#8a7be8", "#e76624"], light: ["#0891b2", "#b45309", "#7c3aed", "#be185d", "#1d4ed8", "#15803d"] };
export const UP = { dark: "#16c784", light: "#0f9d58" };
export const DOWN = { dark: "#ea3943", light: "#d92d3a" };
const INK = { dark: { text: "#a7c9b8", faint: "rgba(167,201,184,0.16)", surface: "#040a07", tip: "#0b1a13", line: "rgba(167,201,184,0.55)" }, light: { text: "#42606b", faint: "rgba(21,94,117,0.14)", surface: "#ffffff", tip: "#ffffff", line: "rgba(21,94,117,0.5)" } };
export const useInk = () => {
  const mode = useTheme();
  return { mode, ...INK[mode], series: SERIES[mode], up: UP[mode], down: DOWN[mode] };
};

export function useWidth(min = 260) {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const read = () => setW(Math.max(min, Math.floor(el.clientWidth)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w];
}

// Round axis steps: 0, 50, 100…
export function ticks(lo, hi, n = 4) {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
export const compact = (v) => {
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  return a >= 1e12 ? `${s}${+(a / 1e12).toFixed(1)}T` : a >= 1e9 ? `${s}${+(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `${s}${+(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${s}${+(a / 1e3).toFixed(1)}K` : `${s}${+a.toFixed(a < 1 ? 4 : a < 100 ? 2 : 0)}`;
};
const day = (t) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short", year: "2-digit" });

export function Numbers({ head, rows }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} className="text-[11px] font-bold text-emerald-200/60 hover:text-white underline underline-offset-2">
        {open ? "Hide the numbers" : "Show the numbers"}
      </button>
      {open && (
        <div className="mt-1.5 max-h-60 overflow-auto rounded-xl border border-emerald-900/50">
          <table className="w-full text-[12px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr className="text-emerald-200/60">
                {head.map((h, i) => (
                  <th key={h} className={`px-2.5 py-1.5 font-bold ${i ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-emerald-900/30 text-white">
                  {r.map((c, k) => (
                    <td key={k} className={`px-2.5 py-1 ${k ? "text-right" : "text-left text-emerald-200/70"}`}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const Legend = ({ items }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-emerald-200/75">
    {items.map((s) => (
      <span key={s.name} className="inline-flex items-center gap-1.5">
        <svg width="18" height="8" aria-hidden="true">
          {s.band ? <rect x="0" y="0" width="18" height="8" rx="2" fill={s.color} opacity="0.25" /> : <line x1="1" y1="4" x2="17" y2="4" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeDasharray={s.dash ? "5 3" : undefined} />}
        </svg>
        {s.name}
      </span>
    ))}
  </div>
);

/** Lines over time (or any rising x). series: [{ name, points: [{ t, v }], color?, dash?, area? }] on one scale.
 *  bands: [{ name, points: [{ t, lo, hi }], color?, opacity? }] · refs: [{ v, name }] · fmt: value text · fmtT: x text.
 *  `split`: x where known history ends (a hairline with `splitName`). `log`: log scale. */
export function LineChart({ series, bands = [], refs = [], height: baseH = 220, fmt = compact, fmtT = day, split = null, splitName = "", log = false, table = true, zero = false, label = "" }) {
  const ink = useInk();
  const [ref, w] = useWidth();
  const [at, setAt] = useState(null); // x position under the pointer
  const list = series.map((s, i) => ({ ...s, color: s.color || ink.series[i % ink.series.length] }));
  const all = useMemo(() => {
    const xs = new Set();
    for (const s of [...series, ...bands]) for (const p of s.points) xs.add(p.t);
    return [...xs].sort((a, b) => a - b);
  }, [series, bands]);
  const height = baseH + useRoom(all.length ? Math.round(baseH * 0.9) : 0); // taller when its card has room left beside the other column
  if (!all.length) return null;
  const vals = [...series.flatMap((s) => s.points.map((p) => p.v)), ...bands.flatMap((b) => b.points.flatMap((p) => [p.lo, p.hi])), ...refs.map((r) => r.v)].filter((v) => Number.isFinite(v) && (!log || v > 0));
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (zero) lo = Math.min(0, lo);
  if (hi === lo) hi = lo + Math.abs(lo || 1) * 0.01;
  const f = log ? Math.log : (v) => v;
  const longest = Math.max(...[lo, hi, ...list.map((s) => s.points.at(-1)?.v)].map((v) => (Number.isFinite(v) ? String(fmt(v)).length : 0)));
  const pad = { l: 8, r: Math.max(58, Math.ceil(longest * 6.6) + 14), t: 10, b: 22 }; // room for the widest figure
  const X = (t) => pad.l + ((t - all[0]) / Math.max(1e-9, all.at(-1) - all[0])) * (w - pad.l - pad.r);
  const span = f(hi) - f(lo);
  const Y = (v) => pad.t + (1 - (f(v) - f(lo) + span * 0.04) / (span * 1.08)) * (height - pad.t - pad.b);
  const path = (pts) => pts.filter((p) => Number.isFinite(p.v) && (!log || p.v > 0)).map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`).join("");
  const near = (pts, t) => {
    // the point at (or just before) this moment: a value is never invented between two real ones
    let k = 0;
    let n = pts.length - 1;
    if (!pts.length || pts[0].t > t) return null;
    while (k < n) {
      const m = (k + n + 1) >> 1;
      if (pts[m].t <= t) k = m;
      else n = m - 1;
    }
    return pts[k];
  };
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = all[0] + ((e.clientX - box.left - pad.l) / Math.max(1, w - pad.l - pad.r)) * (all.at(-1) - all[0]);
    let best = all[0];
    let k = 0;
    let n = all.length - 1;
    while (k <= n) {
      const m = (k + n) >> 1;
      if (Math.abs(all[m] - t) < Math.abs(best - t)) best = all[m];
      if (all[m] < t) k = m + 1;
      else n = m - 1;
    }
    setAt(best);
  };
  const key = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const i = at == null ? all.length - 1 : all.indexOf(at);
    setAt(all[Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowLeft" ? -1 : 1)))]);
  };
  const tip = at == null ? null : { rows: list.map((s) => ({ name: s.name, color: s.color, p: near(s.points, at) })).filter((r) => r.p && at - r.p.t <= (all.at(-1) - all[0]) * 0.1), bands: bands.map((b, i) => ({ name: b.name, color: b.color || ink.series[i], p: near(b.points, at) })).filter((r) => r.p) };
  const yt = log ? [lo, Math.exp((f(lo) + f(hi)) / 2), hi] : ticks(lo, hi, height > 180 ? 4 : 3);
  const xt = w > 520 ? 5 : 3;
  const ends = list.map((s) => ({ ...s, p: s.points.at(-1) })).filter((s) => s.p).sort((a, b) => b.p.v - a.p.v);
  const shownEnds = ends.filter((s, i) => !i || Math.abs(Y(s.p.v) - Y(ends[i - 1].p.v)) > 13);
  const step = Math.max(1, Math.ceil(all.length / 60));
  return (
    <div className="space-y-2">
      {(list.length > 1 || bands.length > 0) && <Legend items={[...list, ...bands.map((b, i) => ({ name: b.name, color: b.color || ink.series[i], band: true }))]} />}
      <div ref={ref} className="relative w-full" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={label || list.map((s) => s.name).join(", ")} tabIndex={0} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key} className="block outline-none touch-pan-y">
            {yt.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke={ink.faint} />
                <text x={w - pad.r + 6} y={Y(v) + 3.5} fontSize="10.5" fill={ink.text} opacity={shownEnds.some((s) => Math.abs(Y(s.p.v) - Y(v)) < 12) ? 0 : 0.75} style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(v)}</text>
              </g>
            ))}
            {Array.from({ length: xt }, (_, i) => all[0] + ((all.at(-1) - all[0]) * i) / (xt - 1)).map((t, i) => (
              <text key={i} x={X(t)} y={height - 6} fontSize="10.5" fill={ink.text} opacity="0.75" textAnchor={i === 0 ? "start" : i === xt - 1 ? "end" : "middle"}>{fmtT(t)}</text>
            ))}
            {bands.map((b, i) => {
              const pts = b.points.filter((p) => !log || p.lo > 0);
              if (!pts.length) return null;
              const d = `${pts.map((p, k) => `${k ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p.hi).toFixed(1)}`).join("")}${[...pts].reverse().map((p) => `L${X(p.t).toFixed(1)} ${Y(p.lo).toFixed(1)}`).join("")}Z`;
              return <path key={b.name} d={d} fill={b.color || ink.series[i]} opacity={b.opacity || 0.14} />;
            })}
            {split != null && (
              <g>
                <line x1={X(split)} x2={X(split)} y1={pad.t} y2={height - pad.b} stroke={ink.line} />
                {splitName && <text x={X(split) + 5} y={pad.t + 9} fontSize="10.5" fill={ink.text}>{splitName}</text>}
              </g>
            )}
            {refs.map((r) => (
              <g key={r.name}>
                <line x1={pad.l} x2={w - pad.r} y1={Y(r.v)} y2={Y(r.v)} stroke={ink.line} strokeWidth="1.5" strokeDasharray="6 4" />
                <text x={pad.l + 2} y={Y(r.v) - 4} fontSize="10.5" fill={ink.text}>{r.name}</text>
              </g>
            ))}
            {list.map((s) => (
              <g key={s.name}>
                {s.area && s.points.length > 1 && <path d={`${path(s.points)}L${X(s.points.at(-1).t).toFixed(1)} ${height - pad.b}L${X(s.points[0].t).toFixed(1)} ${height - pad.b}Z`} fill={s.color} opacity="0.1" />}
                <path d={path(s.points)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dash ? "6 4" : undefined} />
              </g>
            ))}
            {shownEnds.map((s) => (
              <g key={s.name}>
                <circle cx={X(s.p.t)} cy={Y(s.p.v)} r="4" fill={s.color} stroke={ink.surface} strokeWidth="2" />
                <text x={w - pad.r + 8} y={Y(s.p.v) + 3.5} fontSize="11" fontWeight="700" fill={ink.mode === "dark" ? "#ffffff" : "#0f2a33"}>{fmt(s.p.v)}</text>
              </g>
            ))}
            {tip && (
              <g pointerEvents="none">
                <line x1={X(at)} x2={X(at)} y1={pad.t} y2={height - pad.b} stroke={ink.line} />
                {tip.rows.map((r) => (
                  <circle key={r.name} cx={X(r.p.t)} cy={Y(r.p.v)} r="4" fill={r.color} stroke={ink.surface} strokeWidth="2" />
                ))}
              </g>
            )}
          </svg>
        )}
        {tip && (
          <div className="absolute z-10 pointer-events-none rounded-lg border border-emerald-700/60 px-2.5 py-1.5 text-[12px] shadow-xl" style={{ background: ink.tip, top: 6, ...(X(at) > w / 2 ? { right: w - X(at) + 10 } : { left: X(at) + 10 }) }}>
            <p className="text-emerald-200/70">{fmtT(at)}</p>
            {tip.rows.map((r) => (
              <p key={r.name} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-3 h-0.5 rounded" style={{ background: r.color }} />
                <b className="text-white">{fmt(r.p.v)}</b> <span className="text-emerald-200/60">{r.name}</span>
              </p>
            ))}
            {tip.bands.map((r) => (
              <p key={r.name} className="whitespace-nowrap">
                <b className="text-white">{fmt(r.p.lo)} – {fmt(r.p.hi)}</b> <span className="text-emerald-200/60">{r.name}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      {table && (
        <Numbers
          head={["When", ...list.map((s) => s.name), ...bands.map((b) => b.name)]}
          rows={all.filter((_, i) => i % step === 0 || i === all.length - 1).map((t) => [fmtT(t), ...list.map((s) => { const p = near(s.points, t); return p && Number.isFinite(p.v) ? fmt(p.v) : "—"; }), ...bands.map((b) => { const p = near(b.points, t); return p ? `${fmt(p.lo)} – ${fmt(p.hi)}` : "—"; })])}
        />
      )}
    </div>
  );
}

/** Horizontal bars from one zero line: items [{ name, v, note?, logo? }]. Positive and negative get the up / down colours
 *  when `signed`, else one colour. The value sits at the bar's end. */
export function BarList({ items, fmt = compact, signed = false, max = null, onPick = null, color = null }) {
  const ink = useInk();
  if (!items.length) return null;
  const lo = signed ? Math.min(0, ...items.map((x) => x.v)) : 0;
  const hi = max || Math.max(0, ...items.map((x) => (signed ? x.v : Math.abs(x.v))));
  const span = hi - lo || 1;
  const zeroAt = (-lo / span) * 100; // where the zero line stands, in %
  // every row has the same three columns, or bars of the same value would have different lengths
  const nameW = Math.min(24, Math.max(5, ...items.map((x) => Math.ceil(x.name.length * 1.15) + (x.logo ? 5 : 0))));
  // a name longer than its column goes on two lines rather than being cut ("Coins above their 50-day average")
  const long = items.some((x) => Math.ceil(x.name.length * 1.15) + (x.logo ? 5 : 0) > nameW);
  const valueW = Math.ceil(Math.max(...items.map((x) => Math.max(String(fmt(x.v)).length * 8.4, (x.note?.length || 0) * 5.7)))) + 2;
  const cols = `minmax(0, min(${nameW}ch, ${long ? 44 : 40}%)) minmax(0, 1fr) ${valueW}px`;
  return (
    <ul className="space-y-1.5">
      {items.map((x) => {
        const len = Math.max(0.6, (Math.abs(x.v) / span) * 100);
        const left = x.v < 0 ? zeroAt - len : zeroAt;
        const fill = signed ? (x.v < 0 ? ink.down : ink.up) : color || ink.series[0];
        const Tag = onPick ? "button" : "div";
        return (
          <li key={x.key || x.name}>
            <Tag type={onPick ? "button" : undefined} onClick={onPick ? () => onPick(x) : undefined} title={`${x.name}: ${fmt(x.v)}${x.note ? ` · ${x.note}` : ""}`} style={{ gridTemplateColumns: cols }} className={`w-full grid items-center gap-2.5 text-[13px] text-left ${onPick ? "rounded-lg hover:bg-white/[0.04]" : ""}`}>
              <span className="flex items-center gap-1.5 min-w-0 text-[13px] text-white font-bold">
                {x.logo}
                <span className={long ? "line-clamp-2 leading-[1.15] break-words" : "truncate"}>{x.name}</span>
              </span>
              <span className="relative h-4">
                <span className="absolute inset-y-0 w-px" style={{ left: `${zeroAt}%`, background: ink.line }} />
                <span className="absolute top-[3px] bottom-[3px] transition-opacity hover:opacity-80" style={{ left: `${left}%`, width: `${len}%`, background: fill, borderRadius: x.v < 0 ? "4px 0 0 4px" : "0 4px 4px 0" }} />
              </span>
              <span className="text-[13px] font-bold text-white text-right whitespace-nowrap" style={{ fontVariantNumeric: "tabular-nums" }}>
                {fmt(x.v)}
                {x.note && <span className="block text-[10.5px] font-normal text-emerald-200/55">{x.note}</span>}
              </span>
            </Tag>
          </li>
        );
      })}
    </ul>
  );
}

const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
/** A grid of figures in one hue, stronger = more: rows × cols, value(r, c) → number or null. Tap or hover a cell for its figure.
 *  `diverge`: figures around zero, in the up and down colours with grey in the middle. */
export function HeatGrid({ rows, cols, value, fmt = compact, say, diverge = false, cellH = 20, labelW = 34, everyCol = 1, figures = false }) {
  const ink = useInk();
  const [on, setOn] = useState(null);
  const [box, W] = useWidth();
  const roomy = figures && (W - labelW) / cols.length >= 36; // the figure is written in the square when it fits
  const vals = [];
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < cols.length; c++) if (Number.isFinite(value(r, c))) vals.push(value(r, c));
  if (!vals.length) return null;
  const lo = diverge ? 0 : Math.min(...vals);
  const hi = diverge ? Math.max(...vals.map(Math.abs)) : Math.max(...vals);
  const base = ink.mode === "dark" ? [16, 34, 27] : [230, 242, 245];
  const full = ink.mode === "dark" ? [46, 214, 154] : [8, 120, 150];
  const up = ink.mode === "dark" ? [22, 199, 132] : [15, 157, 88];
  const down = ink.mode === "dark" ? [234, 57, 67] : [217, 45, 58];
  const paint = (v) => {
    if (!Number.isFinite(v)) return "transparent";
    const t = hi > lo ? (diverge ? Math.min(1, Math.abs(v) / hi) : (v - lo) / (hi - lo)) : 0;
    return `rgb(${mix(base, diverge ? (v >= 0 ? up : down) : full, Math.pow(t, 0.85)).join(",")})`;
  };
  const textOn = (rgb) => {
    const [r, g, b] = (rgb.match(/\d+/g) || [0, 0, 0]).map(Number);
    return 0.299 * r + 0.587 * g + 0.114 * b > 128 ? "#04120c" : "#f2fffa";
  };
  return (
    <div className="space-y-2" ref={box}>
      <div className="overflow-x-auto">
        <div className="min-w-full" style={{ display: "grid", gridTemplateColumns: `${labelW}px repeat(${cols.length}, minmax(9px, 1fr))`, gap: 2 }} onMouseLeave={() => setOn(null)}>
          <span />
          {cols.map((c, i) => (
            <span key={i} className="text-[10px] text-emerald-200/55 text-center overflow-visible whitespace-nowrap">{i % everyCol === 0 ? c : ""}</span>
          ))}
          {rows.map((r, ri) => (
            <React.Fragment key={ri}>
              <span className="text-[11px] text-emerald-200/65 self-center truncate">{r}</span>
              {cols.map((c, ci) => {
                const v = value(ri, ci);
                const me = on && on[0] === ri && on[1] === ci;
                return <button key={ci} type="button" aria-label={`${r} ${c}: ${Number.isFinite(v) ? fmt(v) : "no figure"}`} onMouseEnter={() => setOn([ri, ci])} onFocus={() => setOn([ri, ci])} onClick={() => setOn([ri, ci])} className="rounded-[3px] outline-none text-[11px] font-bold tabular-nums" style={{ height: cellH, background: paint(v), color: Number.isFinite(v) ? textOn(paint(v)) : undefined, boxShadow: me ? `0 0 0 1.5px ${ink.mode === "dark" ? "#fff" : "#0f2a33"}` : Number.isFinite(v) ? "none" : `inset 0 0 0 1px ${ink.faint}` }}>{roomy && Number.isFinite(v) ? fmt(v) : null}</button>;
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-[20px]">
        <p className="text-[12px] text-emerald-200/80">{on ? (say ? say(on[0], on[1]) : `${rows[on[0]]}, ${cols[on[1]]}: ${Number.isFinite(value(on[0], on[1])) ? fmt(value(on[0], on[1])) : "—"}`) : roomy ? "" : "Tap a square for its figure."}</p>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-200/60">
          {fmt(diverge ? -hi : lo)}
          <span className="w-24 h-2 rounded" style={{ background: diverge ? `linear-gradient(90deg, rgb(${down}), rgb(${base}), rgb(${up}))` : `linear-gradient(90deg, rgb(${base}), rgb(${full}))` }} />
          {diverge && !/^\+/.test(fmt(hi)) ? `+${fmt(hi)}` : fmt(hi)}
        </span>
      </div>
    </div>
  );
}
