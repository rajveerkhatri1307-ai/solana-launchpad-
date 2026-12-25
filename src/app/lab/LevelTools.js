"use client";

// Chart Lab, "Levels" tools: support and resistance, zones and gaps, day and week lines, the day's sessions, and the
// average price paid since any candle. Each draws itself on the chart while it is open.
import React, { useMemo } from "react";
import { Bell, MousePointerClick, X } from "lucide-react";
import { keyLevels } from "../analyzerMath";
import { Btn } from "../hub/ui";
import * as E from "./engine";
import { fp, Head, Need, Note, pc, Record, RecordNote, Row, tone, when } from "./parts";

export function chartLevels(c) {
  if (c.length < 10) return null;
  const hi = Math.max(...c.map((b) => b.high));
  const lo = Math.min(...c.map((b) => b.low));
  const p = c.at(-2);
  const P = (p.high + p.low + p.close) / 3;
  return {
    ...keyLevels(c),
    hi,
    lo,
    fib: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].map((f) => ({ f, price: hi - (hi - lo) * f })),
    pivots: [["R2", P + (p.high - p.low)], ["R1", 2 * P - p.low], ["Pivot", P], ["S1", 2 * P - p.high], ["S2", P - (p.high - p.low)]].filter(([, v]) => v > 0),
  };
}
const Away = ({ p, last }) => <span className="text-emerald-200/55 ml-1.5">{pc((p / last - 1) * 100)}</span>;

export function LevelsTool({ levels, last, onAlert }) {
  if (!levels) return <Need n={10} have={0} />;
  const Line = ({ l, name, cls }) => (
    <Row l={<span className={cls}>{name}{l.touches > 1 ? ` · turned here ${l.touches} times` : ""}</span>}>
      {fp(l.price)}
      <Away p={l.price} last={last} />
      {onAlert && (
        <button type="button" onClick={() => onAlert(l.price)} title={`Tell me when it gets to ${fp(l.price)}`} aria-label={`Alert at ${fp(l.price)}`} className="ml-1.5 align-middle text-emerald-200/45 hover:text-white">
          <Bell className="w-3.5 h-3.5 inline" />
        </button>
      )}
    </Row>
  );
  return (
    <div className="space-y-4">
      <div>
        <Head>Where price turned before</Head>
        {[...levels.resistance].reverse().map((l) => <Line key={l.price} l={l} name="Resistance" cls="text-red-300" />)}
        <Row l={<span className="font-black text-white">Price now</span>}><b>{fp(last)}</b></Row>
        {levels.support.map((l) => <Line key={l.price} l={l} name="Support" cls="text-emerald-300" />)}
        {!levels.support.length && !levels.resistance.length && <Note>No clear turning prices on this chart yet.</Note>}
      </div>
      <div>
        <Head right="from the chart's high to its low">Fibonacci</Head>
        {levels.fib.map((f) => (
          <Row key={f.f} l={`${(f.f * 100).toFixed(1)}%`}>
            <span className={Math.abs(f.price / last - 1) < 0.01 ? "font-black text-amber-200" : ""}>{fp(f.price)}</span>
            <Away p={f.price} last={last} />
          </Row>
        ))}
      </div>
      <div>
        <Head right="from the last finished candle">Pivot points</Head>
        {levels.pivots.map(([k, v]) => (
          <Row key={k} l={k}>{fp(v)}</Row>
        ))}
      </div>
    </div>
  );
}

export function ZonesTool({ c, step, last, jump }) {
  const z = useMemo(() => E.zones(c), [c]);
  const g = useMemo(() => E.gaps(c), [c]);
  if (!z) return <Need n={40} have={c.length} />;
  const Z = ({ x }) => (
    <Row l={<span className={x.up ? "text-emerald-300" : "text-red-300"}>{x.up ? "Buyers stepped in" : "Sellers stepped in"}</span>} onClick={() => jump(x.t - 10 * step, c.at(-1).time)}>
      <span className="text-emerald-200/55 mr-2">{x.tests ? `tested ${x.tests}×` : "not tested"}</span>
      {fp(x.lo)} – {fp(x.hi)}
    </Row>
  );
  return (
    <div className="space-y-4">
      <div>
        <Head right="tap one to see it">Zones still standing</Head>
        {[...z.supply].reverse().map((x) => <Z key={x.i} x={x} />)}
        <Row l={<span className="font-black text-white">Price now</span>}><b>{fp(last)}</b></Row>
        {z.demand.map((x) => <Z key={x.i} x={x} />)}
        {!z.demand.length && !z.supply.length && <Note>Every zone on this chart has been broken.</Note>}
        <div className="mt-2">
          <Record name={`The first return to a zone held (${z.seen} zones seen)`} s={z.first} />
        </div>
        <Note>A zone is the last candle before a strong move: where the people who made the move got in.</Note>
      </div>
      {g && (
        <div>
          <Head right={`${g.seen} seen`}>Gaps still open</Head>
          {g.open.map((x) => (
            <Row key={x.i} l={`${x.up ? "Left behind going up" : "Left behind going down"} · ${when(x.t, step)}`} onClick={() => jump(x.t - 10 * step, c.at(-1).time)}>
              {fp(x.lo)} – {fp(x.hi)}
            </Row>
          ))}
          {!g.open.length && <Note>None near the price.</Note>}
          {g.old > 0 && <Row l="Price came back and filled them">{Math.round(g.in20)}% in 20 candles, {Math.round(g.in50)}% in 50</Row>}
          <Note>A gap = three candles in a row where the first and third don&apos;t overlap: prices a fast move jumped over.</Note>
        </div>
      )}
      <RecordNote />
    </div>
  );
}

export function DaysTool({ c, step, last }) {
  const l = useMemo(() => E.periodLevels(c, step), [c, step]);
  if (!l.length) return <Note>{step >= 86400 ? "These lines are for candles shorter than a day." : "This chart doesn't reach back a full day yet. Pick a longer candle size."}</Note>;
  return (
    <div className="space-y-3">
      <div>
        {[...l].sort((a, b) => b.p - a.p).map((x, i, all) => (
          <React.Fragment key={x.name}>
            {last <= (all[i - 1]?.p ?? Infinity) && last > x.p && <Row l={<span className="font-black text-white">Price now</span>}><b>{fp(last)}</b></Row>}
            <Row l={x.name}>
              {fp(x.p)}
              <Away p={x.p} last={last} />
            </Row>
          </React.Fragment>
        ))}
        {last <= Math.min(...l.map((x) => x.p)) && <Row l={<span className="font-black text-white">Price now</span>}><b>{fp(last)}</b></Row>}
      </div>
      <Note>Days, weeks and months start at 00:00 UTC (5:30 in the morning in India), as on every exchange. Many traders watch these prices, so moves often pause or speed up there.</Note>
    </div>
  );
}

const IST = (h) => {
  const m = (h * 60 + 330) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export function SessionsTool({ c, step }) {
  const s = useMemo(() => E.sessions(c, step), [c, step]);
  if (!s) return <Note>{step > 3600 ? "Sessions need candles of 1 hour or less." : "Needs at least two days of candles."}</Note>;
  const max = Math.max(...s.rows.map((r) => r.range));
  return (
    <div className="space-y-3">
      {s.now && <p className="text-[12.5px] text-emerald-100/80">Now: <b className="text-white">{s.now.name}</b></p>}
      {s.rows.map((r) => (
        <div key={r.k} className="rounded-xl bg-[#040a07] px-3 py-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-black text-white">
              <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: r.color }} />
              {r.name}
            </span>
            <span className="text-[11.5px] text-emerald-200/55">{IST(r.from)}–{IST(r.to)} India</span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-emerald-950 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(r.range / max) * 100}%`, background: r.color }} />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-emerald-200/70">
            <span>high to low <b className="text-white">{r.range.toFixed(1)}%</b></span>
            <span>usual move <b className={tone(r.move)}>{pc(r.move, 2)}</b></span>
            <span>up <b className="text-white">{Math.round(r.up)}%</b> of {r.n} days</span>
            {r.vol != null && <span>volume <b className="text-white">{Math.round(r.vol)}%</b></span>}
          </div>
        </div>
      ))}
      <Note>Middle values, so one wild day doesn&apos;t bend them. The chart marks each session&apos;s high and low.</Note>
    </div>
  );
}

/** The average price paid since a chosen candle: are the people who bought since then in profit? */
export function VwapTool({ c, step, last, anchor, setAnchor, picking, setPicking }) {
  const i = anchor > 0 ? Math.max(0, c.findIndex((b) => b.time >= anchor)) : 0;
  const v = useMemo(() => E.vwapFrom(c, i), [c, i]);
  const spots = useMemo(() => {
    let hi = 0;
    let lo = 0;
    let vol = 0;
    c.forEach((b, k) => {
      if (b.high > c[hi].high) hi = k;
      if (b.low < c[lo].low) lo = k;
      if ((b.volume || 0) > (c[vol].volume || 0)) vol = k;
    });
    return [["The highest candle", hi], ["The lowest candle", lo], ["The busiest candle", vol], ["The chart's start", 0]];
  }, [c]);
  const now = v.at(-1);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <Btn strong={picking} onClick={() => setPicking(!picking)}>
          {picking ? <X className="w-3.5 h-3.5" /> : <MousePointerClick className="w-3.5 h-3.5" />} {picking ? "Now tap a candle" : "Tap a candle on the chart"}
        </Btn>
        {spots.map(([name, k]) => (
          <Btn key={name} onClick={() => setAnchor(c[k].time)}>{name}</Btn>
        ))}
      </div>
      {now ? (
        <div>
          <Row l="Since">{when(c[i].time, step)}</Row>
          <Row l="Average price paid"><b>{fp(now.v)}</b></Row>
          <Row l="The price is"><span className={`font-black ${tone(last - now.v)}`}>{pc((last / now.v - 1) * 100)} from it</span></Row>
          <Row l="Most trading was between">{fp(now.lo)} – {fp(now.hi)}</Row>
          <Row l="Candles closed above the average">{Math.round((v.filter((x, k) => c[i + (c.length - i - v.length) + k].close >= x.v).length / v.length) * 100)}%</Row>
        </div>
      ) : (
        <Note>No volume in these candles.</Note>
      )}
    </div>
  );
}
