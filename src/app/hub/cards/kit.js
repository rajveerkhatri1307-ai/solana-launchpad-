"use client";

// Pieces shared by the Market pages' cards: their data (one request per address, however many cards use it), three
// more kinds of chart (columns, dots, ranges) in the look of vizKit.js, and small ways of writing figures.
import React, { useMemo, useState } from "react";
import { useInk, useWidth, ticks, compact, Numbers } from "../../vizKit";
import { useShared, boardCoin, useBoard } from "../useHub";
import { BigCoinPicker, signed } from "../../analyst/common";
import { Coin, Table, Td, Tr, Wait, Nothing, Seg, price, usd, has } from "../ui";
import TokenLogo from "../../TokenLogo";
import { useRoom } from "../room";

export { signed, price, usd, has, Seg, Wait, Nothing, compact, Coin, Table, Td, Tr, boardCoin };
export const DAY = 86400000;
export const today = () => Math.floor(Date.now() / DAY);
export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const p0 = (v) => signed(v, 0);
export const p1 = (v) => signed(v, 1);
export const pct = (v, d = 0) => (has(v) ? `${Number(v).toFixed(d)}%` : "—");
export const n0 = (v) => (has(v) ? Math.round(v).toLocaleString("en-US") : "—");
export const pc = (a, b) => (b > 0 && a > 0 ? (a / b - 1) * 100 : null);
export const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
export const median = (a) => {
  const s = a.filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
  const m = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** A UTC day number as text: 12 Mar 2026. */
export const dayText = (d, y = true) => new Date(d * DAY).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", ...(y ? { year: "numeric" } : {}) });
export const dayT = (t) => new Date(t).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" });
export const monthT = (t) => new Date(t).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", year: "numeric" });
export const spanText = (days) => (days >= 730 ? `${(days / 365).toFixed(1)} years` : days >= 60 ? `${Math.round(days / 30.4)} months` : `${days} days`);
/** Day numbers and values as a line's points. */
export const line = (days, f = (x) => x[1]) => days.map((x) => ({ t: x[0] * DAY, v: f(x) })).filter((p) => Number.isFinite(p.v));

/* ---------- data ---------- */
const EVERY = { funding: 120000, liq: 60000, markets: 120000, options: 300000, chain: 300000, bets: 600000, solnet: 60000, coins: 90000, eth: 300000 };
const STATS = new Set(["health", "coins", "months", "season", "pairs", "btc"]);
/** One kind of figures: from years of candles (api/marketStats.js) or from the market desk robot (api/hubData.js). */
export function useKind(kind) {
  const url = !kind ? null : `${STATS.has(kind) ? "/api/hub-stats" : "/api/hub-data"}?k=${kind}`;
  const { data, err } = useShared(url, EVERY[kind] || 900000, (d) => d[kind]?.error);
  const d = data?.[kind];
  return { d: d && !d.error ? d : null, err: err || d?.error || null };
}
/** Shows a card's body once its figures are there. */
export function Need({ q, h = 200, children }) {
  if (q.d) return children(q.d);
  return <Wait h={h} text={q.err && !/loading|working/i.test(q.err) ? "This source isn't answering right now. It is asked again on its own." : undefined} />;
}
/** Bitcoin's daily price since August 2010, today's live price last: { from, c: [price per day] }. */
export function useBtc() {
  const q = useKind("btc");
  const d = useMemo(() => {
    if (!q.d) return null;
    const c = q.d.c.slice();
    for (let i = 1; i < c.length; i++) if (!(c[i] > 0)) c[i] = null;
    while (q.d.from + c.length < today()) c.push(null);
    if (q.d.from + c.length === today() && q.d.p > 0) c.push(q.d.p);
    return { ...q.d, c };
  }, [q.d]);
  return { d, err: q.err };
}
/** A coin's daily closes as { from, c } without holes (a missing day keeps null). */
export function useCloses(id) {
  const btc = useBtc();
  const { data, err } = useShared(id && id !== "bitcoin" ? `/api/market-brain?closes=${encodeURIComponent(id)}&days=5000` : null, 1800000);
  const { rows } = useBoard();
  const live = rows?.find((r) => r.id === id)?.p;
  const own = useMemo(() => {
    const l = data?.closes?.[id];
    if (!l?.length) return null;
    const from = Math.round(l[0][0] / 86400);
    const c = [];
    for (const [t, v] of l) c[Math.round(t / 86400) - from] = v;
    for (let i = 0; i < c.length; i++) c[i] ??= null;
    if (live > 0 && from + c.length === today()) c.push(live);
    return { from, c };
  }, [data, id, live]);
  return id === "bitcoin" ? btc : { d: own, err: err || (data && !data.closes?.[id] ? "No long price history for this coin." : null) };
}

/* ---------- choosing a coin ---------- */
let lastPick = null; // the coin picked on one card is offered on the next one
export function useCoinPick(first = { id: "bitcoin", sym: "BTC", name: "Bitcoin" }) {
  const [coin, set] = useState(() => lastPick || first);
  return [coin, (r) => set((lastPick = { id: r.id, sym: r.sym, name: r.name, img: r.img }))];
}
export function CoinBar({ coin, onPick, children }) {
  const { rows } = useBoard();
  const r = rows?.find((x) => x.id === coin.id);
  return (
    <div className="flex flex-wrap items-center gap-2 mb-3">
      <span className="inline-flex items-center gap-2 font-black text-white text-[14px]">
        <TokenLogo src={coin.img || r?.img} mint={coin.id} symbol={coin.sym} sizeClass="w-6 h-6" />
        {coin.sym}
      </span>
      <div className="flex min-w-[11rem] max-w-xs flex-1">
        <BigCoinPicker onPick={onPick} placeholder="Another coin…" label="Choose a coin" />
      </div>
      {children}
    </div>
  );
}

/* ---------- small pieces ---------- */
export const Hero = ({ value, sub, tone = "text-white" }) => (
  <div className="mb-2">
    <div className={`text-[28px] leading-none font-black tabular-nums ${tone}`}>{value}</div>
    {sub && <div className="text-[12.5px] text-emerald-200/70 mt-1.5 leading-snug">{sub}</div>}
  </div>
);
export const Say = ({ children }) => <p className="text-[13px] leading-relaxed text-emerald-100/85 mb-2.5">{children}</p>;
export const B = ({ children }) => <b className="text-white font-black tabular-nums">{children}</b>;
export const Foot = ({ children }) => <p className="mt-2.5 text-[11px] text-emerald-200/45 leading-snug">{children}</p>;
/** Small figures side by side: [[name, value, sub?]…] */
export const Facts = ({ items, cols = 3 }) => (
  <dl className={`grid gap-x-4 gap-y-2.5 mb-3 ${cols === 2 ? "grid-cols-2" : cols === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3"}`}>
    {items.filter(Boolean).map(([k, v, s]) => (
      <div key={k} className="min-w-0">
        <dt className="text-[11.5px] font-bold text-emerald-200/60 leading-tight">{k}</dt>
        <dd className="text-[17px] font-black text-white tabular-nums leading-tight mt-0.5">{v}</dd>
        {s && <dd className="text-[11px] text-emerald-200/55 leading-snug">{s}</dd>}
      </div>
    ))}
  </dl>
);
/** Coins in a list with figures at the right: cols [[label, (row) => shown, title?]…]; tap a coin for its page. */
export function CoinRows({ rows, cols, onChart, min = 0, empty = "No coin fits this right now." }) {
  if (!rows.length) return <Nothing>{empty}</Nothing>;
  return (
    <Table min={min} head={[["Coin"], ...cols.map(([k, , t]) => [k, "r", t])]}>
      {rows.map((r) => (
        <Tr key={r.id}>
          <Td>
            <Coin c={boardCoin(r)} onOpen={onChart} sub={null} size="w-5 h-5" />
          </Td>
          {cols.map(([k, f]) => (
            <Td key={k} r className="whitespace-nowrap text-emerald-50/90">
              {f(r)}
            </Td>
          ))}
        </Tr>
      ))}
    </Table>
  );
}
export const Up = ({ v, d = 1 }) => <span className={`font-bold ${!has(v) || Math.abs(v) < 0.05 ? "text-emerald-100/70" : v > 0 ? "text-emerald-400" : "text-red-400"}`}>{signed(v, d)}</span>;

/** Where a value stands between a low and a high: a track with a mark (and thinner marks for other values). */
export function Track({ lo, hi, v, marks = [], w = "100%" }) {
  const ink = useInk();
  const at = (x) => `${Math.max(0, Math.min(100, ((x - lo) / Math.max(1e-12, hi - lo)) * 100))}%`;
  return (
    <span className="relative inline-block h-3 align-middle" style={{ width: w }}>
      <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ background: ink.faint }} />
      <span className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ width: at(v), background: ink.series[0], opacity: 0.55 }} />
      {marks.map((m, i) => (
        <span key={i} title={m.name} className="absolute top-0.5 bottom-0.5 w-0.5 -translate-x-1/2 rounded" style={{ left: at(m.v), background: ink.line }} />
      ))}
      <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ left: at(v), background: ink.series[0], borderColor: ink.surface }} />
    </span>
  );
}

/* ---------- charts ---------- */
/** Upright columns: items [{ name, v, note?, strong? }]. `signed` colours up and down; `every` writes each n-th name. */
export function Columns({ items, fmt = compact, signed: sg = false, height: baseH = 170, every = 0, refs = [], color = null, stack = null, label = "", table = true, nameHead = "When" }) {
  const ink = useInk();
  const height = baseH + useRoom(items.length ? Math.round(baseH * 0.9) : 0);
  const [ref, w] = useWidth(220);
  const [on, setOn] = useState(null);
  if (!items.length) return null;
  // `stack`: two parts of one column, [name of v, name of v2]
  const tot = (x) => (stack ? (x.v || 0) + (x.v2 || 0) : x.v);
  const vals = [...items.map(tot).filter(Number.isFinite), ...refs.map((r) => r.v)];
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const span = hi - lo || 1;
  const longest = Math.max(...[lo, hi].map((v) => String(fmt(v)).length));
  const pad = { l: 4, r: Math.max(34, longest * 6.6 + 10), t: 10, b: 20 };
  const iw = Math.max(1, w - pad.l - pad.r);
  const slot = iw / items.length;
  const bw = Math.max(1, Math.min(26, slot - (slot > 5 ? 2 : slot > 2.5 ? 1 : 0)));
  const Y = (v) => pad.t + (1 - (v - lo) / span) * (height - pad.t - pad.b);
  const X = (i) => pad.l + slot * i + (slot - bw) / 2;
  const n = every || Math.max(1, Math.ceil((items.length * 40) / iw));
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - box.left - pad.l) / slot);
    setOn(i >= 0 && i < items.length ? i : null);
  };
  const key = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    setOn((i) => Math.max(0, Math.min(items.length - 1, (i ?? items.length) + (e.key === "ArrowLeft" ? -1 : 1))));
  };
  const bar = (x, i, a, b, fill, k) => {
    const y0 = Y(Math.max(a, b));
    const y1 = Y(Math.min(a, b));
    const h = Math.max(1, y1 - y0);
    const r = Math.min(3, bw / 2, h);
    const up = b >= a;
    const d = up ? `M${X(i)} ${y1}V${y0 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y1}Z` : `M${X(i)} ${y0}V${y1 - r}q0 ${r} ${r} ${r}h${bw - 2 * r}q${r} 0 ${r} ${-r}V${y0}Z`;
    return <path key={k} d={d} fill={fill} opacity={on == null || on === i ? (x.weak ? 0.45 : 1) : 0.5} />;
  };
  const cur = on != null ? items[on] : null;
  const c2 = ink.series[1];
  return (
    <div className="space-y-1.5">
      {stack && (
        <div className="flex gap-4 text-[12px] text-emerald-200/75">
          {stack.map((s, i) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: i ? c2 : color || ink.series[0] }} />
              {s}
            </span>
          ))}
        </div>
      )}
      <div ref={ref} className="relative w-full" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={label} tabIndex={0} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setOn(null)} onBlur={() => setOn(null)} onKeyDown={key} className="block outline-none touch-pan-y">
            {ticks(lo, hi, height > 150 ? 4 : 3).map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? ink.line : ink.faint} />
                <text x={w - pad.r + 6} y={Y(v) + 3.5} fontSize="10.5" fill={ink.text} opacity="0.75">{fmt(v)}</text>
              </g>
            ))}
            {items.map((x, i) =>
              !Number.isFinite(x.v) ? null : stack ? [bar(x, i, 0, x.v, color || ink.series[0], `a${i}`), x.v2 > 0 && bar(x, i, x.v + (span * 2) / height, x.v + x.v2, c2, `b${i}`)] : bar(x, i, 0, x.v, sg ? (x.v < 0 ? ink.down : ink.up) : x.color || color || ink.series[0], i)
            )}
            {refs.map((r) => (
              <g key={r.name}>
                <line x1={pad.l} x2={w - pad.r} y1={Y(r.v)} y2={Y(r.v)} stroke={ink.line} strokeDasharray="6 4" />
                <text x={pad.l + 2} y={Y(r.v) - 4} fontSize="10.5" fill={ink.text}>{r.name}</text>
              </g>
            ))}
            {items.map((x, i) => (i % n === 0 || x.strong) && !(x.strong && i % n && items.length > 12) ? <text key={i} x={X(i) + bw / 2} y={height - 6} fontSize="10.5" fill={ink.text} fontWeight={x.strong ? 800 : 400} opacity={x.strong ? 1 : 0.75} textAnchor="middle">{x.name}</text> : null)}
          </svg>
        )}
        {cur && (
          <div className="absolute z-10 pointer-events-none rounded-lg border border-emerald-700/60 px-2.5 py-1.5 text-[12px] shadow-xl whitespace-nowrap" style={{ background: ink.tip, top: 2, ...(X(on) > w / 2 ? { right: w - X(on) + 6 } : { left: X(on) + bw + 6 }) }}>
            <p className="text-emerald-200/70">{cur.full || cur.name}</p>
            {stack ? (
              stack.map((s, i) => (
                <p key={s}>
                  <b className="text-white">{fmt(i ? cur.v2 : cur.v)}</b> <span className="text-emerald-200/60">{s}</span>
                </p>
              ))
            ) : (
              <b className="text-white">{Number.isFinite(cur.v) ? fmt(cur.v) : "—"}</b>
            )}
            {cur.note && <p className="text-emerald-200/70">{cur.note}</p>}
          </div>
        )}
      </div>
      {table && <Numbers head={[nameHead, ...(stack || ["Figure"])]} rows={items.map((x) => [x.full || x.name, Number.isFinite(x.v) ? fmt(x.v) : "—", ...(stack ? [fmt(x.v2)] : [])])} />}
    </div>
  );
}

/** Dots on two scales: items [{ key, name, x, y, row? }]; names are written where they fit, the rest on hover. */
export function Dots({ items, fmtX = compact, fmtY = compact, xName, yName, midX = null, midY = null, corners = null, height: baseH = 320, onPick = null, trail = false }) {
  const ink = useInk();
  const height = baseH + useRoom(items.length >= 3 ? Math.round(baseH * 0.6) : 0);
  const [ref, w] = useWidth(240);
  const [on, setOn] = useState(null);
  const ok = items.filter((i) => Number.isFinite(i.x) && Number.isFinite(i.y));
  if (ok.length < 3) return <Nothing>Not enough coins with these figures yet.</Nothing>;
  const lim = (k, mid) => {
    const s = ok.flatMap((i) => [i[k], ...(trail && i[`${k}0`] != null ? [i[`${k}0`]] : [])]).sort((a, b) => a - b);
    let lo = s[0];
    let hi = s.at(-1);
    if (mid != null) ((lo = Math.min(lo, mid)), (hi = Math.max(hi, mid)));
    const m = (hi - lo) * 0.06 || 1;
    return [lo - m, hi + m];
  };
  const [x0, x1] = lim("x", midX);
  const [y0, y1] = lim("y", midY);
  const pad = { l: 8, r: 46, t: 12, b: 34 };
  const X = (v) => pad.l + ((v - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - y0) / (y1 - y0)) * (height - pad.t - pad.b);
  // names that don't run into each other
  const boxes = [];
  const named = new Set();
  if (w)
    for (const i of ok) {
      const bw = String(i.name).length * 6.6 + 4;
      const flip = X(i.x) + 8 + bw > w - pad.r;
      const b = [flip ? X(i.x) - 8 - bw : X(i.x) + 8, Y(i.y) - 6, bw, 12];
      if (b[0] < 0 || boxes.some((q) => b[0] < q[0] + q[2] && q[0] < b[0] + b[2] && b[1] < q[1] + q[3] && q[1] < b[1] + b[3])) continue;
      boxes.push(b, [X(i.x) - 5, Y(i.y) - 5, 10, 10]);
      named.add(i.key);
      i.lx = flip ? X(i.x) - 8 : X(i.x) + 8;
      i.la = flip ? "end" : "start";
    }
  const near = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    let best = null;
    let d = 26 ** 2;
    for (const i of ok) {
      const q = (X(i.x) - px) ** 2 + (Y(i.y) - py) ** 2;
      if (q < d) ((d = q), (best = i));
    }
    return best;
  };
  return (
    <div className="space-y-1.5">
      <div ref={ref} className="relative w-full" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={`${yName} against ${xName}`} onPointerMove={(e) => setOn(near(e))} onPointerDown={(e) => setOn(near(e))} onPointerLeave={() => setOn(null)} onClick={(e) => { const i = near(e); if (i && onPick) onPick(i); }} className={`block touch-pan-y ${on && onPick ? "cursor-pointer" : ""}`}>
            {ticks(y0, y1, 4).map((v) => (
              <g key={`y${v}`}>
                <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke={ink.faint} />
                <text x={w - pad.r + 5} y={Y(v) + 3.5} fontSize="10.5" fill={ink.text} opacity="0.75">{fmtY(v)}</text>
              </g>
            ))}
            {ticks(x0, x1, w > 460 ? 5 : 3).map((v) => (
              <text key={`x${v}`} x={X(v)} y={height - 20} fontSize="10.5" fill={ink.text} opacity="0.75" textAnchor="middle">{fmtX(v)}</text>
            ))}
            {midX != null && <line x1={X(midX)} x2={X(midX)} y1={pad.t} y2={height - pad.b} stroke={ink.line} />}
            {midY != null && <line x1={pad.l} x2={w - pad.r} y1={Y(midY)} y2={Y(midY)} stroke={ink.line} />}
            {corners &&
              [[pad.l + 4, pad.t + 10, "start"], [w - pad.r - 4, pad.t + 10, "end"], [pad.l + 4, height - pad.b - 6, "start"], [w - pad.r - 4, height - pad.b - 6, "end"]].map(([x, y, a], i) => (
                <text key={i} x={x} y={y} fontSize="11" fontWeight="700" fill={ink.text} opacity="0.7" textAnchor={a}>{corners[i]}</text>
              ))}
            <text x={(w - pad.r) / 2} y={height - 5} fontSize="11" fill={ink.text} textAnchor="middle">{xName}</text>
            {trail && ok.map((i) => i.x0 != null && <line key={`t${i.key}`} x1={X(i.x0)} y1={Y(i.y0)} x2={X(i.x)} y2={Y(i.y)} stroke={ink.series[0]} strokeWidth="1.5" opacity={on?.key === i.key ? 0.9 : 0.25} />)}
            {ok.map((i) => (
              <circle key={i.key} cx={X(i.x)} cy={Y(i.y)} r={on?.key === i.key ? 6.5 : 4.5} fill={ink.series[0]} stroke={ink.surface} strokeWidth="2" />
            ))}
            {ok.map((i) => named.has(i.key) && <text key={`n${i.key}`} x={i.lx} y={Y(i.y) + 4} fontSize="11" fontWeight="700" fill={ink.mode === "dark" ? "#e8fff5" : "#0f2a33"} textAnchor={i.la}>{i.name}</text>)}
          </svg>
        )}
        {on && (
          <div className="absolute z-10 pointer-events-none rounded-lg border border-emerald-700/60 px-2.5 py-1.5 text-[12px] shadow-xl whitespace-nowrap" style={{ background: ink.tip, top: Math.max(0, Math.min(height - 64, Y(on.y) - 26)), ...(X(on.x) > w / 2 ? { right: w - X(on.x) + 12 } : { left: X(on.x) + 12 }) }}>
            <b className="text-white">{on.full || on.name}</b>
            <p className="text-emerald-200/75">{yName}: <b className="text-white">{fmtY(on.y)}</b></p>
            <p className="text-emerald-200/75">{xName}: <b className="text-white">{fmtX(on.x)}</b></p>
          </div>
        )}
      </div>
      <p className="text-[11.5px] text-emerald-200/60">Up = {yName.toLowerCase()} · right = {xName.toLowerCase()}</p>
      <Numbers head={["Coin", yName, xName]} rows={ok.map((i) => [i.full || i.name, fmtY(i.y), fmtX(i.x)])} />
    </div>
  );
}
export const topCoins = (rows, n = 40, vol = 3e6) => (rows || []).filter((r) => (r.vol || 0) >= vol).slice(0, n);
