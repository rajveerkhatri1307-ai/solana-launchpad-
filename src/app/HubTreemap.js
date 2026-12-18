"use client";

import React, { useMemo, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { solanaDexCoins, num, fmtPct, fmtUsd, moveColor } from "./hubPick";

// Money map: the most-traded Solana coins as tiles sized by their real 24h volume and
// coloured by their real move on the chosen timeframe. Click a tile to open its chart.
const TFS = [
  { id: "m5", label: "5m" },
  { id: "h1", label: "1h" },
  { id: "h6", label: "6h" },
  { id: "h24", label: "24h" },
];

// Squarified treemap layout (Bruls et al.) in a w×h box
function squarify(items, x, y, w, h) {
  const out = [];
  const total = items.reduce((s, i) => s + i.value, 0);
  if (total <= 0) return out;
  const scale = (w * h) / total;
  let rest = items.map((i) => ({ ...i, area: i.value * scale }));
  let box = { x, y, w, h };
  const worst = (row, side) => {
    const s = row.reduce((a, r) => a + r.area, 0);
    let max = 0;
    for (const r of row) max = Math.max(max, (side * side * r.area) / (s * s), (s * s) / (side * side * r.area));
    return max;
  };
  while (rest.length) {
    const side = Math.min(box.w, box.h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const s = row.reduce((a, r) => a + r.area, 0);
    if (box.w >= box.h) {
      const cw = s / box.h;
      let cy = box.y;
      for (const r of row) {
        const ch = r.area / cw;
        out.push({ ...r, x: box.x, y: cy, w: cw, h: ch });
        cy += ch;
      }
      box = { x: box.x + cw, y: box.y, w: box.w - cw, h: box.h };
    } else {
      const ch = s / box.w;
      let cx = box.x;
      for (const r of row) {
        const cw = r.area / ch;
        out.push({ ...r, x: cx, y: box.y, w: cw, h: ch });
        cx += cw;
      }
      box = { x: box.x, y: box.y + ch, w: box.w, h: box.h - ch };
    }
  }
  return out;
}

export default function HubTreemap({ coins = [], onChart }) {
  const [tf, setTf] = useState("h1");

  const tiles = useMemo(() => {
    const top = solanaDexCoins(coins)
      .filter((c) => num(c.volume?.h24) > 0)
      .sort((a, b) => num(b.volume.h24) - num(a.volume.h24))
      .slice(0, 30)
      .map((c) => ({ c, value: num(c.volume.h24) }));
    return squarify(top, 0, 0, 100, 100);
  }, [coins]);

  if (tiles.length < 4) return null;
  const total = tiles.reduce((s, t) => s + t.value, 0);
  const upMoney = tiles.reduce((s, t) => s + ((num(t.c.priceChange?.[tf]) ?? 0) > 0 ? t.value : 0), 0);

  return (
    <div className="bg-[#08130e] border border-emerald-900/70 rounded-2xl p-3 sm:p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-black text-white">Money Map</h3>
          <span className="text-[11px] text-emerald-200/50">tile size = 24h volume · colour = move</span>
        </div>
        <div className="flex gap-1">
          {TFS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTf(t.id)} className={`px-2 py-0.5 rounded-md text-[11px] font-black ${tf === t.id ? "bg-emerald-500 text-black" : "bg-[#040a07] border border-emerald-900/70 text-emerald-200/70 hover:text-white"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative w-full h-[320px] sm:h-[380px] rounded-xl overflow-hidden bg-[#040a07]">
        {tiles.map(({ c, x, y, w, h, value }) => {
          const v = num(c.priceChange?.[tf]);
          // label by the tile's real size (box is ~1000×360px): never overlapping text
          const wpx = w * 10, hpx = h * 3.6;
          const big = wpx >= 90 && hpx >= 56, mid = wpx >= 46 && hpx >= 30, tiny = !mid && wpx >= 30 && hpx >= 15;
          return (
            <button
              key={c.baseToken.address}
              type="button"
              onClick={() => onChart?.(c)}
              title={`$${c.baseToken.symbol} · ${fmtPct(v)} (${TFS.find((t) => t.id === tf).label}) · ${fmtUsd(value)} traded 24h`}
              className="absolute border border-[#040a07] hover:brightness-125 transition flex flex-col items-center justify-center text-center overflow-hidden px-0.5"
              style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`, background: moveColor(v) }}
            >
              {(mid || tiny) && <span className={`font-black text-white truncate max-w-full leading-tight ${big ? "text-sm" : tiny ? "text-[8px]" : "text-[10px]"}`}>${c.baseToken.symbol}</span>}
              {mid && <span className={`font-black text-white/90 leading-tight ${big ? "text-xs" : "text-[9px]"}`}>{fmtPct(v)}</span>}
              {big && <span className="text-[10px] text-white/70">{fmtUsd(value)}</span>}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] text-emerald-200/60">
        <span>
          Money in rising coins ({TFS.find((t) => t.id === tf).label}): <b className="text-emerald-300">{total > 0 ? Math.round((upMoney / total) * 100) : 0}%</b>
        </span>
        <span>{fmtUsd(total)} traded in these pools today</span>
      </div>
    </div>
  );
}
